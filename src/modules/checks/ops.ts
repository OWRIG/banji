import { and, asc, desc, eq, inArray, isNull, lt, or } from "drizzle-orm"
import { z } from "zod"
import { activeStudents, withHistoricalStudents } from "@/modules/roster/ops"
import { type Ctx, classRef, confirmField, defineOp, OpError, studentRef } from "@/server/core/define"
import { syncAutoPoints } from "@/server/core/points-engine"
import { resolveClass, resolveOptionalClass, resolveStudentRefs, resolveStudents } from "@/server/core/resolve"
import { DEFAULT_SUBJECT, normalizeSubject, subjectRef } from "@/server/core/subjects"
import { db } from "@/server/db"
import { classes, pointEvents, pointRules, students } from "@/server/db/schema"
import { today } from "@/shared/format"
import { MISSING_SOURCE, MISSING_TRIGGER, syncMissingPoints } from "./missing"
import { checkExpectations, checkResults, checks } from "./schema"
import {
  type CheckKind,
  type CheckMode,
  checkDay,
  checkKinds,
  checkModes,
  checkStats,
  defaultMode,
  marks,
  modeMarks,
  parseResultValue,
  resultStatus,
  resultText,
} from "./shared"

// 检查项（默写、背书、作业订正…）与待过关池

/** 自动积分的来源类型：每条登记结果是一条来源记录 */
export const SOURCE = "check_result"

/** 重新结算一场检查的自动积分；removed 是刚删除的结果编号（它们的自动积分要撤销） */
async function syncCheckPoints(ctx: Ctx, checkId: number, removed: number[] = [], removedExpectations: number[] = []) {
  const rows = await db.select({ id: checkResults.id }).from(checkResults).where(eq(checkResults.checkId, checkId))
  await syncAutoPoints(ctx, SOURCE, [...rows.map((r) => r.id), ...removed])
  await syncMissingPoints(ctx, checkId, removedExpectations)
}

export async function resolveCheck(ref: string | number, classId?: number) {
  const rows = await db
    .select()
    .from(checks)
    .where(
      typeof ref === "number"
        ? eq(checks.id, ref)
        : classId
          ? and(eq(checks.title, ref.trim()), eq(checks.classId, classId))
          : eq(checks.title, ref.trim()),
    )
  if (rows.length === 0) throw new OpError(404, `找不到检查「${ref}」，可以先用 checks.list 查看`)
  if (rows.length > 1) throw new OpError(409, `有多场名为「${ref}」的检查，请指定班级或改用编号`)
  const row = rows[0]
  if (classId !== undefined && row.classId !== classId) {
    const actual = await resolveClass(row.classId)
    throw new OpError(409, `检查「${row.title}」实际属于「${actual.name}」（${actual.code}），与指定班级不一致`)
  }
  return row
}

const kindEnum = z.enum(Object.keys(checkKinds) as [CheckKind, ...CheckKind[]])
const checkRef = z
  .union([z.number().int().positive(), z.string().trim().min(1)])
  .describe("检查：编号或标题。同名请指定班级或编号；若同时给编号和班级，必须与实际班级一致。")
const dateField = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式是 YYYY-MM-DD")
  .nullable()
  .optional()
  .describe("日期 YYYY-MM-DD，可以为空")

const checkParams = {
  subject: subjectRef.default(DEFAULT_SUBJECT).describe(`${subjectRef.description} 省略时为英语。`),
  kind: kindEnum.default("dictation"),
  title: z.string().trim().min(1, "请填写标题").max(100),
  date: dateField,
  mode: z
    .enum(["score", "mark", "level"])
    .optional()
    .describe(`${JSON.stringify(checkModes)}；背书默认 mark（快速标记），其余默认 score`),
  requirePass: z.boolean().default(false).describe("是否判定过关（未过关的进入待过关名单），默认不判定"),
  passLine: z.number().min(0).default(80).describe("过关线（分数登记且判定过关时才用）"),
  fullScore: z.number().positive().default(100),
  deductIfMissing: z
    .boolean()
    .optional()
    .describe(
      "建表当天（北京时间）结束后未登记扣分，补填或清空登记会退回；默认默写/背书开启，其他类型关闭。只针对建表时在班学生，请假/免测不扣。",
    ),
}

async function insertCheckForClass(
  ctx: Ctx,
  classId: number,
  input: {
    kind: CheckKind
    subject: string
    title: string
    date?: string | null
    mode?: CheckMode
    requirePass: boolean
    passLine: number
    fullScore: number
    deductIfMissing?: boolean
  },
) {
  const deductIfMissing = input.deductIfMissing ?? (input.kind === "dictation" || input.kind === "recite")
  const check = await ctx.insert(checks, {
    classId,
    kind: input.kind,
    subject: normalizeSubject(input.subject),
    title: input.title,
    date: input.date ?? null,
    mode: input.mode ?? defaultMode(input.kind),
    requirePass: input.requirePass,
    passLine: input.passLine,
    fullScore: input.fullScore,
    missingDeadline: deductIfMissing ? checkDay() : null,
  })
  if (deductIfMissing) {
    for (const s of await activeStudents(classId)) {
      await ctx.insert(checkExpectations, { checkId: check.id, studentId: s.id })
    }
  }
  return check
}

const checkEntries = z
  .array(
    z.object({
      student: studentRef,
      value: z
        .union([z.number(), z.string(), z.null()])
        .describe("分数、过/二次过/未过/抄书/读书/背部分/全背/请假/免；null 清空并免除本场未登记扣分"),
    }),
  )
  .min(1)
  .describe("本班学生的登记结果，student 可填姓名或学号；对不上或有歧义会一次报齐")
const restField = z
  .literal("full")
  .optional()
  .describe("分数式默写中，把 results 未列出且尚无成绩的本班在册学生登记为满分。只有老师明确说其余都满分时才传。")

export const createCheck = defineOp({
  name: "checks.create",
  title: "新建检查",
  description:
    `按班级、学科新建一场检查（${Object.values(checkKinds).join("/")}）。登记方式 mode：score 登记分数；mark 快速标记（过/二次过/未过/请假/免，背书默认用这个）；` +
    "level 分等级（抄书/读书/背部分/全背）。" +
    "requirePass 是否判定过关：默认不判定，只记录；判定时分数低于过关线、标记为未过、等级不到全背的学生进入待过关名单。" +
    "默写/背书默认开启当天未登记扣分（北京时间，次日结算；补填退回），deductIfMissing=false 可关闭。" +
    "可同时传 results 登记本班学生（姓名或学号），分数式默写可传 rest=full 把其余同学记满分。对不上的名字会一次报齐，整场不保存。",
  kind: "write",
  input: z.object({
    class: classRef,
    ...checkParams,
    results: checkEntries.optional(),
    rest: restField,
  }),
  run: async (ctx, input) => {
    const cls = await resolveClass(input.class)
    const check = await insertCheckForClass(ctx, cls.id, input)
    const recorded = input.results || input.rest ? await recordCheckEntries(ctx, check, input) : undefined
    ctx.summary = `新建${checkKinds[input.kind]}「${check.title}」（${cls.name}）${recorded ? `，登记 ${recorded.written} 人` : ""}`
    return { ...check, ...(recorded ?? {}) }
  },
})

export const createCheckBatch = defineOp({
  name: "checks.createBatch",
  title: "批量新建检查",
  description:
    `一次给一个或多个班级新建同学科、同标题检查（${Object.values(checkKinds).join("/")}），为每个选中班级创建一场独立检查，支持一次全部撤销。` +
    "登记方式 mode：背书默认 mark（快速标记），其余默认 score；也可显式指定 level（分等级）。默写/背书默认开启当天未登记扣分，补填退回，可用 deductIfMissing=false 关闭。",
  kind: "write",
  input: z.object({
    classes: z.array(classRef).min(1, "请至少选择一个班级").describe("一个或多个班级（代号、名称或编号）"),
    ...checkParams,
  }),
  run: async (ctx, input) => {
    const seen = new Set<number>()
    const targetClasses = []
    for (const ref of input.classes) {
      const cls = await resolveClass(ref)
      if (!seen.has(cls.id)) {
        seen.add(cls.id)
        targetClasses.push(cls)
      }
    }
    const created = []
    for (const cls of targetClasses) {
      const check = await insertCheckForClass(ctx, cls.id, input)
      created.push({ ...check, classCode: cls.code, className: cls.name })
    }
    const classNames = targetClasses.map((c) => c.name).join("、")
    ctx.summary =
      targetClasses.length > 1
        ? `新建${checkKinds[input.kind]}「${input.title}」（${classNames} 共 ${targetClasses.length} 个班）`
        : `新建${checkKinds[input.kind]}「${input.title}」（${classNames}）`
    return created
  },
})

export const updateCheck = defineOp({
  name: "checks.update",
  title: "修改检查",
  description: "修改一场检查的标题、学科、日期、是否判定过关、过关线、满分。达标情况和待过关名单会自动重算。",
  kind: "write",
  input: z.object({
    check: checkRef,
    class: classRef.optional(),
    title: z.string().trim().min(1).max(100).optional(),
    subject: subjectRef.optional(),
    date: dateField,
    requirePass: z.boolean().optional().describe("是否判定过关"),
    passLine: z.number().min(0).optional(),
    fullScore: z.number().positive().optional(),
  }),
  run: async (ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const check = await resolveCheck(input.check, cls?.id)
    const { check: _c, class: _cl, subject, ...set } = input
    const updated = await ctx.update(checks, check.id, {
      ...set,
      ...(subject === undefined ? {} : { subject: normalizeSubject(subject) }),
    })
    await syncCheckPoints(ctx, check.id)
    ctx.summary = `修改检查「${updated?.title}」`
    return updated
  },
})

export const deleteCheck = defineOp({
  name: "checks.delete",
  title: "删除检查",
  description: "删除一场检查和它的全部登记结果，由它产生的自动积分会一起撤销（危险操作，先预览再确认）。",
  kind: "danger",
  input: z.object({ check: checkRef, class: classRef.optional(), confirm: confirmField }),
  run: async (ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const check = await resolveCheck(input.check, cls?.id)
    const results = await db.select().from(checkResults).where(eq(checkResults.checkId, check.id))
    for (const r of results) await ctx.remove(checkResults, r.id)
    await syncAutoPoints(
      ctx,
      SOURCE,
      results.map((r) => r.id),
    )
    const expected = await db.select().from(checkExpectations).where(eq(checkExpectations.checkId, check.id))
    for (const s of expected) await ctx.remove(checkExpectations, s.id)
    await syncAutoPoints(
      ctx,
      MISSING_SOURCE,
      expected.map((s) => s.id),
    )
    await ctx.remove(checks, check.id)
    ctx.summary = `删除检查「${check.title}」（含 ${results.length} 条登记）`
    return { title: check.title, removedResults: results.length }
  },
})

export const settleMissingResults = defineOp({
  name: "checks.settleMissing",
  title: "结算未登记扣分",
  description:
    "结算已过建表当天（北京时间）仍未登记的扣分；每人每表只扣一次，补填或标记请假/免测会退回。默认结算全部，也可指定一场。服务每分钟自动执行，重启会补结算。",
  kind: "write",
  hideFromMcp: true,
  input: z.object({ check: checkRef.optional(), class: classRef.optional() }),
  run: async (ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const check = input.check === undefined ? undefined : await resolveCheck(input.check, cls?.id)
    if (check) await syncMissingPoints(ctx, check.id)
    else if (cls) {
      for (const c of await db.select().from(checks).where(eq(checks.classId, cls.id)))
        await syncMissingPoints(ctx, c.id)
    } else await syncMissingPoints(ctx)
    ctx.summary = `结算${check ? `「${check.title}」` : cls ? cls.name : "检查表"}未登记扣分`
    return { changes: ctx.changes.length }
  },
})

export const listChecks = defineOp({
  name: "checks.list",
  title: "检查列表",
  description:
    "按班级、学科、类型列出检查场次（最新的在前），附带学科、已录人数、达标率、未达标人数。省略学科时查全部。",
  kind: "read",
  input: z.object({
    class: classRef.optional(),
    kind: kindEnum.optional(),
    subject: subjectRef.optional(),
    limit: z.number().int().positive().max(500).default(100),
  }),
  run: async (_ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const rows = await db
      .select({ c: checks, classCode: classes.code, className: classes.name })
      .from(checks)
      .innerJoin(classes, eq(classes.id, checks.classId))
      .where(
        and(
          cls ? eq(checks.classId, cls.id) : undefined,
          input.kind ? eq(checks.kind, input.kind) : undefined,
          input.subject ? eq(checks.subject, normalizeSubject(input.subject)) : undefined,
        ),
      )
      .orderBy(desc(checks.date), desc(checks.id))
      .limit(input.limit)
    const ids = rows.map((r) => r.c.id)
    const results = ids.length ? await db.select().from(checkResults).where(inArray(checkResults.checkId, ids)) : []
    return rows.map(({ c, classCode, className }) => {
      const rs = results.filter((r) => r.checkId === c.id)
      const stats = checkStats(c, rs)
      const pending = rs.filter((r) => resultStatus(c, r) === "failed" && !r.clearedAt).length
      return { ...c, classCode, className, stats, pending }
    })
  },
})

export const checkSheet = defineOp({
  name: "checks.sheet",
  title: "检查总表",
  description:
    "一个班的检查总表：每行一个学生，每列一场检查（按时间先后），格子里是分数或 过/未过/请假/免，" +
    "补过的未达标成绩后面带「(补)」。可按学科筛选，用来导出 Excel 或整体查看。",
  kind: "read",
  input: z.object({ class: classRef, kind: kindEnum.optional(), subject: subjectRef.optional() }),
  run: async (_ctx, input) => {
    const cls = await resolveClass(input.class)
    const list = await db
      .select()
      .from(checks)
      .where(
        and(
          eq(checks.classId, cls.id),
          input.kind ? eq(checks.kind, input.kind) : undefined,
          input.subject ? eq(checks.subject, normalizeSubject(input.subject)) : undefined,
        ),
      )
      .orderBy(asc(checks.date), asc(checks.id))
    const results = list.length
      ? await db
          .select()
          .from(checkResults)
          .where(
            inArray(
              checkResults.checkId,
              list.map((c) => c.id),
            ),
          )
      : []
    const roster = await withHistoricalStudents(
      await activeStudents(cls.id),
      results.map((r) => r.studentId),
    )
    const byKey = new Map(results.map((r) => [`${r.checkId}:${r.studentId}`, r]))
    return {
      className: cls.name,
      checks: list.map((c) => ({ id: c.id, title: c.title, date: c.date, kind: c.kind, subject: c.subject })),
      rows: roster.map((s) => ({
        student: { id: s.id, name: s.name, studentNo: s.studentNo },
        values: list.map((c) => {
          const r = byKey.get(`${c.id}:${s.id}`)
          if (!r) return ""
          const text = resultText(r)
          return resultStatus(c, r) === "failed" && r.clearedAt ? `${text}(补)` : text
        }),
      })),
    }
  },
})

export const getCheck = defineOp({
  name: "checks.get",
  title: "查看检查",
  description: "一场检查的详情：学科、全班每个学生的结果、状态、上一场同科同类检查的成绩，以及统计。",
  kind: "read",
  input: z.object({ check: checkRef, class: classRef.optional() }),
  run: async (_ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const check = await resolveCheck(input.check, cls?.id)
    const [klass] = await db.select().from(classes).where(eq(classes.id, check.classId))
    const current = await activeStudents(check.classId)
    const results = await db.select().from(checkResults).where(eq(checkResults.checkId, check.id))

    const expectations = await db
      .select({ studentId: checkExpectations.studentId })
      .from(checkExpectations)
      .where(eq(checkExpectations.checkId, check.id))
    const expectedStudents = new Set(expectations.map((r) => r.studentId))
    const roster = await withHistoricalStudents(
      current,
      results.map((r) => r.studentId),
    )
    const currentIds = new Set(current.map((student) => student.id))
    const missingEvents = await db
      .select({ studentId: checkExpectations.studentId, delta: pointEvents.delta })
      .from(checkExpectations)
      .innerJoin(
        pointEvents,
        and(
          eq(pointEvents.sourceId, checkExpectations.id),
          eq(pointEvents.sourceType, MISSING_SOURCE),
          isNull(pointEvents.revokedAt),
        ),
      )
      .where(eq(checkExpectations.checkId, check.id))
    const [missingRule] = await db.select().from(pointRules).where(eq(pointRules.autoTrigger, MISSING_TRIGGER))

    // 上一场同班同科同类检查：按日期（没有日期按创建顺序）排在这场之前的最近一场
    const [prev] = await db
      .select()
      .from(checks)
      .where(
        and(
          eq(checks.classId, check.classId),
          eq(checks.subject, check.subject),
          eq(checks.kind, check.kind),
          check.date
            ? or(lt(checks.date, check.date), and(eq(checks.date, check.date), lt(checks.id, check.id)))
            : lt(checks.id, check.id),
        ),
      )
      .orderBy(desc(checks.date), desc(checks.id))
      .limit(1)
    const prevResults = prev ? await db.select().from(checkResults).where(eq(checkResults.checkId, prev.id)) : []

    const rows = roster.map((s) => {
      const r = results.find((x) => x.studentId === s.id) ?? null
      const p = prevResults.find((x) => x.studentId === s.id)
      const current = currentIds.has(s.id)
      return {
        student: { id: s.id, name: s.name, studentNo: s.studentNo, groupId: current ? s.groupId : null },
        result: r,
        current,
        expected: expectedStudents.has(s.id),
        missingPoints: missingEvents.filter((e) => e.studentId === s.id).reduce((sum, e) => sum + e.delta, 0),
        status: resultStatus(check, r),
        previous: p && prev ? { score: p.score, mark: p.mark, status: resultStatus(prev, p) } : null,
      }
    })
    return {
      check: { ...check, classCode: klass.code, className: klass.name },
      missingRule: missingRule ? { enabled: missingRule.enabled, delta: missingRule.delta } : null,
      previousCheck: prev ? { id: prev.id, title: prev.title } : null,
      rows,
      stats: checkStats(check, results),
    }
  },
})

export const recordResults = defineOp({
  name: "checks.record",
  title: "登记检查结果",
  description:
    "给一场检查批量登记结果。student 可填本班姓名或学号，对不上或有歧义会一次报齐。分数式默写 rest=full 可把其余尚未登记的本班学生填满分。value 按登记方式填：分数登记填数字（也可以填 请假/免）；快速标记填 过/二次过/未过/请假/免；" +
    "分等级填 抄书/读书/背部分/全背/请假/免。传 null 或空字符串会清空该生的登记，退回该次检查的未登记扣分，以后本场也不会因未登记扣分。" +
    "默写满分、背书全背（或一次过）会自动加分（只加一次）。判定过关的检查里，未达标的学生会自动进入待过关名单。",
  kind: "write",
  input: z.object({
    check: checkRef,
    class: classRef.optional(),
    results: checkEntries.optional(),
    rest: restField,
  }),
  run: async (ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const check = await resolveCheck(input.check, cls?.id)
    return recordCheckEntries(ctx, check, input)
  },
})

async function recordCheckEntries(
  ctx: Ctx,
  check: typeof checks.$inferSelect,
  input: { results?: z.output<typeof checkEntries>; rest?: "full" },
) {
  if (!input.results && !input.rest) throw new OpError(400, "请填写登记结果或指定其余满分")
  if (input.rest && (check.mode !== "score" || check.kind !== "dictation")) {
    throw new OpError(400, "其余满分只适用于按分数登记的默写")
  }
  const entries = input.results ?? []
  const ss = await resolveStudentRefs(
    entries.map((r) => r.student),
    check.classId,
  )
  if (new Set(ss.map((s) => s.id)).size !== ss.length) throw new OpError(400, "每位学生只能登记一条检查结果")
  const bad = entries.filter((r) => parseResultValue(r.value) === null).map((r) => `${r.student}=${r.value}`)
  const allowed = modeMarks[check.mode as CheckMode] ?? modeMarks.score
  const hint = `${check.mode === "score" ? "分数，或 " : ""}${allowed.map((m) => marks[m]).join("/")}`
  if (bad.length) throw new OpError(400, `看不懂这些结果：${bad.join("、")}。「${check.title}」可以填${hint}`)

  const existing = await db.select().from(checkResults).where(eq(checkResults.checkId, check.id))
  const expected = await db.select().from(checkExpectations).where(eq(checkExpectations.checkId, check.id))
  const records = entries.map((item, i) => ({ student: ss[i], value: item.value }))
  if (input.rest) {
    const excluded = new Set([...ss.map((s) => s.id), ...existing.map((r) => r.studentId)])
    for (const student of await activeStudents(check.classId)) {
      if (!excluded.has(student.id)) records.push({ student, value: check.fullScore })
    }
  }
  const now = new Date().toISOString()
  const removed: number[] = []
  const removedExpectations: number[] = []
  let written = 0
  for (const { student, value } of records) {
    const parsed = parseResultValue(value)
    const old = existing.find((r) => r.studentId === student.id)
    if (parsed === "clear" || parsed === null) {
      if (old) removed.push(old.id)
      const expectation = expected.find((r) => r.studentId === student.id)
      if (expectation) removedExpectations.push(expectation.id)
      continue
    }
    if ((check.mode !== "score" && parsed.score != null) || (parsed.mark && !allowed.includes(parsed.mark))) {
      throw new OpError(
        400,
        `「${check.title}」是${checkModes[check.mode as CheckMode] ?? check.mode}，${student.name} 请填${hint}`,
      )
    }
    written++
    if (old) {
      if (old.score === parsed.score && old.mark === parsed.mark) continue
      // 结果改了，之前的销账就不再适用：达标了不需要销账，仍未达标则重新追踪
      await ctx.update(checkResults, old.id, { ...parsed, clearedAt: null, clearedNote: "", updatedAt: now })
    } else {
      await ctx.insert(checkResults, { checkId: check.id, studentId: student.id, ...parsed, updatedAt: now })
    }
  }
  for (const id of removed) await ctx.remove(checkResults, id)
  for (const id of removedExpectations) await ctx.remove(checkExpectations, id)
  await syncCheckPoints(ctx, check.id, removed, removedExpectations)

  const after = await db.select().from(checkResults).where(eq(checkResults.checkId, check.id))
  ctx.summary = `登记「${check.title}」：${records.length} 人`
  return { written, cleared: removed.length, stats: checkStats(check, after) }
}

// ---- 待过关池 ----

export async function pendingItems(filter: { classId?: number; studentId?: number; subject?: string }) {
  const rows = await db
    .select({ r: checkResults, c: checks, s: students, classCode: classes.code, className: classes.name })
    .from(checkResults)
    .innerJoin(checks, eq(checks.id, checkResults.checkId))
    .innerJoin(students, eq(students.id, checkResults.studentId))
    .innerJoin(classes, eq(classes.id, checks.classId))
    .where(
      and(
        isNull(checkResults.clearedAt),
        eq(students.active, true),
        filter.classId ? eq(checks.classId, filter.classId) : undefined,
        filter.studentId ? eq(checkResults.studentId, filter.studentId) : undefined,
        filter.subject ? eq(checks.subject, filter.subject) : undefined,
      ),
    )
    .orderBy(asc(classes.code), asc(students.studentNo), asc(checks.date), asc(checks.id))
  return rows
    .filter(({ r, c }) => resultStatus(c, r) === "failed")
    .map(({ r, c, s, classCode, className }) => ({
      resultId: r.id,
      classCode,
      className,
      student: { id: s.id, name: s.name, studentNo: s.studentNo },
      check: { id: c.id, title: c.title, date: c.date, kind: c.kind, subject: c.subject, passLine: c.passLine },
      score: r.score,
      mark: r.mark,
      since: c.date ?? c.createdAt.slice(0, 10),
    }))
}

export async function checksBrief({ date, classId, subject }: { date: string; classId?: number; subject?: string }) {
  const forClass = classId ? eq(checks.classId, classId) : undefined
  const forSubject = subject ? eq(checks.subject, subject) : undefined
  const scope = and(forClass, forSubject)
  const pending = await pendingItems({ classId, subject })
  const todays = await db
    .select()
    .from(checks)
    .where(and(scope, eq(checks.date, date)))
  const [dictation] = await db
    .select({ id: checks.id })
    .from(checks)
    .where(and(scope, eq(checks.kind, "dictation")))
    .orderBy(desc(checks.id))
    .limit(1)
  const [dictationResult] = await db
    .select({ id: checkResults.id })
    .from(checkResults)
    .innerJoin(checks, eq(checks.id, checkResults.checkId))
    .where(and(scope, eq(checks.kind, "dictation")))
    .limit(1)
  const results = todays.length
    ? await db
        .select()
        .from(checkResults)
        .where(
          inArray(
            checkResults.checkId,
            todays.map((c) => c.id),
          ),
        )
    : []
  const subjects = await db
    .selectDistinct({ name: checks.subject })
    .from(checks)
    .where(scope)
    .orderBy(asc(checks.subject))
  const pendingStudents = new Map<string, Set<number>>()
  for (const item of pending) {
    const name = item.check.subject
    if (!pendingStudents.has(name)) pendingStudents.set(name, new Set())
    pendingStudents.get(name)?.add(item.student.id)
  }
  const roster = classId ? await activeStudents(classId) : []
  const rosterIds = new Set(roster.map((s) => s.id))
  return {
    bySubject: subjects.map(({ name }) => ({ subject: name, pendingStudents: pendingStudents.get(name)?.size ?? 0 })),
    firstSteps: { checkId: dictation?.id ?? null, recorded: !!dictationResult },
    pending,
    todayChecks: todays.map((check) => {
      const rows = results.filter((r) => r.checkId === check.id)
      return {
        ...check,
        unrecorded:
          classId === undefined ? undefined : roster.length - rows.filter((r) => rosterIds.has(r.studentId)).length,
        stats: checkStats(check, rows),
      }
    }),
  }
}

export const listPending = defineOp({
  name: "pending.list",
  title: "待过关名单",
  description: "未达标且还没销账的记录（谁还欠着哪场没过）。可以按班级、学科、学生筛选。省略学科时查全部。",
  kind: "read",
  input: z.object({ class: classRef.optional(), student: studentRef.optional(), subject: subjectRef.optional() }),
  run: async (_ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const student = input.student != null ? (await resolveStudents([input.student], cls?.id))[0] : undefined
    return pendingItems({
      classId: cls?.id,
      studentId: student?.id,
      subject: input.subject && normalizeSubject(input.subject),
    })
  },
})

export const clearPending = defineOp({
  name: "pending.clear",
  title: "销账（已补过）",
  description:
    "把待过关记录标记为已补过。可以传 resultIds（来自 pending.list），也可以传 student + check。不会改动原始成绩。",
  kind: "write",
  input: z.object({
    resultIds: z.array(z.number().int().positive()).optional(),
    items: z.array(z.object({ student: studentRef, check: checkRef })).optional(),
    class: classRef.optional(),
    date: dateField.describe("补过日期，默认今天"),
    note: z.string().trim().max(200).default(""),
  }),
  run: async (ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const ids = new Set(input.resultIds ?? [])
    for (const item of input.items ?? []) {
      const check = await resolveCheck(item.check, cls?.id)
      const [s] = await resolveStudents([item.student], check.classId)
      const [r] = await db
        .select()
        .from(checkResults)
        .where(and(eq(checkResults.checkId, check.id), eq(checkResults.studentId, s.id)))
      if (!r) throw new OpError(404, `${s.name} 在「${check.title}」没有登记记录`)
      ids.add(r.id)
    }
    if (ids.size === 0) throw new OpError(400, "请指定要销账的记录")
    const rows = await db
      .select({ r: checkResults, c: checks, s: students })
      .from(checkResults)
      .innerJoin(checks, eq(checks.id, checkResults.checkId))
      .innerJoin(students, eq(students.id, checkResults.studentId))
      .where(inArray(checkResults.id, [...ids]))
    if (rows.length !== ids.size) throw new OpError(404, "有记录不存在，请重新查询待过关名单")
    const wrongClass = cls && rows.find(({ c }) => c.classId !== cls.id)
    if (wrongClass) await resolveCheck(wrongClass.c.id, cls.id)
    const cleared: string[] = []
    const skipped: string[] = []
    for (const { r, c, s } of rows) {
      if (resultStatus(c, r) !== "failed" || r.clearedAt) {
        skipped.push(`${s.name}「${c.title}」`)
        continue
      }
      await ctx.update(checkResults, r.id, { clearedAt: input.date ?? today(), clearedNote: input.note })
      cleared.push(`${s.name}「${c.title}」`)
    }
    ctx.summary = `销账：${cleared.slice(0, 3).join("、")}${cleared.length > 3 ? ` 等 ${cleared.length} 条` : ""}`
    return { cleared, skipped }
  },
})

export const unclearPending = defineOp({
  name: "pending.unclear",
  title: "取消销账",
  description: "把已经销账的记录放回待过关池。",
  kind: "write",
  input: z.object({ resultIds: z.array(z.number().int().positive()).min(1) }),
  run: async (ctx, input) => {
    let n = 0
    for (const id of input.resultIds) {
      const row = await ctx.update(checkResults, id, { clearedAt: null, clearedNote: "" })
      if (!row) throw new OpError(404, `记录 ${id} 不存在`)
      n++
    }
    ctx.summary = `取消销账 ${n} 条`
    return { restored: n }
  },
})
