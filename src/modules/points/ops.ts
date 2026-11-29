import { and, asc, desc, eq, gte, inArray, isNull } from "drizzle-orm"
import { z } from "zod"
import { classRef, confirmField, defineOp, OpError, studentRef } from "@/server/core/define"
import { allTriggers, syncAllAutoPoints } from "@/server/core/points-engine"
import { resolveOptionalClass, resolveStudentRefs, resolveStudents } from "@/server/core/resolve"
import { db } from "@/server/db"
import { classes, groups, pointEvents, pointRules, students } from "@/server/db/schema"

// 加分、扣分、规则、排行榜

const pointDelta = z
  .number()
  .int()
  .min(-100)
  .max(100)
  .refine((n) => n !== 0, "分值不能为 0")
// 修改时可保留旧记录的规则名（30 字）、分隔符（3 字）和原备注（200 字）。
const pointReason = z.string().trim().min(1, "请写原因").max(233)

export const listRules = defineOp({
  name: "rules.list",
  title: "积分规则",
  description: "列出积分规则。autoTrigger 为空的是可手动使用的常用原因，其余由系统自动结算。",
  kind: "read",
  input: z.object({ includeDisabled: z.boolean().default(true) }),
  run: async (_ctx, input) => {
    const rows = await db.select().from(pointRules).orderBy(asc(pointRules.sort), asc(pointRules.id))
    return rows
      .filter((r) => input.includeDisabled || r.enabled)
      .map((r) => ({ ...r, autoLabel: r.autoTrigger ? (allTriggers()[r.autoTrigger] ?? "（来源模块已停用）") : null }))
  },
})

export const saveRule = defineOp({
  name: "rules.save",
  title: "新增或修改积分规则",
  description:
    "不传 id 时新增常用原因；传 id 时修改名称、分值或启用状态。正数加分，负数扣分。停用或改动自动规则会立即重新结算。",
  kind: "write",
  input: z.object({
    id: z.number().int().positive().optional(),
    name: z.string().trim().min(1).max(30).optional(),
    delta: pointDelta.optional(),
    enabled: z.boolean().optional(),
  }),
  run: async (ctx, input) => {
    const { id, ...set } = input
    if (set.name) {
      const [dup] = await db.select().from(pointRules).where(eq(pointRules.name, set.name))
      if (dup && dup.id !== id) throw new OpError(409, `已经有一条叫「${set.name}」的规则`)
    }
    if (id == null) {
      if (!set.name || set.delta == null) throw new OpError(400, "新增规则需要名称和分值")
      const [maxSort] = await db
        .select({ sort: pointRules.sort })
        .from(pointRules)
        .orderBy(desc(pointRules.sort))
        .limit(1)
      const rule = await ctx.insert(pointRules, {
        name: set.name,
        delta: set.delta,
        enabled: set.enabled ?? true,
        sort: (maxSort?.sort ?? 0) + 1,
      })
      ctx.summary = `新增规则「${rule.name}」${rule.delta > 0 ? "+" : ""}${rule.delta}`
      return rule
    }
    if (Object.values(set).every((value) => value === undefined)) throw new OpError(400, "请填写要修改的内容")
    const rule = await ctx.update(pointRules, id, set)
    if (!rule) throw new OpError(404, "规则不存在")
    if (rule.autoTrigger) await syncAllAutoPoints(ctx)
    ctx.summary = `修改规则「${rule.name}」`
    return rule
  },
})

export const deleteRule = defineOp({
  name: "rules.delete",
  title: "删除常用原因",
  description: "删除一个手动加分或扣分的常用原因，已登记的积分保留当时的原因和分值。先预览再确认。",
  kind: "danger",
  input: z.object({ id: z.number().int().positive(), confirm: confirmField }),
  run: async (ctx, { id }) => {
    const [rule] = await db.select().from(pointRules).where(eq(pointRules.id, id))
    if (!rule) throw new OpError(404, "规则不存在")
    if (rule.autoTrigger) throw new OpError(409, "自动规则可以在设置里停用")
    const events = await db.select({ id: pointEvents.id }).from(pointEvents).where(eq(pointEvents.ruleId, id))
    for (const event of events) await ctx.update(pointEvents, event.id, { ruleId: null })
    await ctx.remove(pointRules, id)
    ctx.summary = `删除常用原因「${rule.name}」`
    return { name: rule.name }
  },
})

export const addPoints = defineOp({
  name: "points.add",
  title: "加分/扣分",
  description:
    "给本班或全校的学生手动加减分，可用姓名或学号，对不上的一次报齐。相同分值及原因用 students；不同分值或原因用 entries，每项填 student、delta、reason。可一次撤销全部。",
  kind: "write",
  input: z.object({
    students: z.array(studentRef).min(1).optional().describe("同一分值、原因的学生（姓名、学号或内部编号）"),
    class: classRef.optional(),
    entries: z
      .array(
        z.object({
          student: studentRef,
          delta: pointDelta.describe("正数加分，负数扣分"),
          reason: z.string().trim().min(1, "请写原因").max(200).describe("这名学生加减分的原因"),
        }),
      )
      .min(1)
      .optional()
      .describe("按人给不同分值或原因；不要与 students、rule、delta 或 note 一起传"),
    rule: z
      .union([z.number().int().positive(), z.string().trim().min(1)])
      .optional()
      .describe("规则名或规则编号"),
    delta: pointDelta.optional().describe("分值；填了规则时可省略，默认用规则的分值"),
    note: z.string().trim().max(200).default("").describe("手动加减分原因；使用规则时可附加说明"),
  }),
  run: async (ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    if (input.entries) {
      if (input.students || input.rule !== undefined || input.delta !== undefined || input.note) {
        throw new OpError(400, "按人加扣分时只填写 entries 和可选的班级")
      }
      const entries = input.entries
      const ss = await resolveStudentRefs(
        entries.map((entry) => entry.student),
        cls?.id,
      )
      const eventIds: number[] = []
      for (const [i, { delta, reason }] of entries.entries()) {
        const event = await ctx.insert(pointEvents, {
          studentId: ss[i].id,
          delta,
          ruleId: null,
          ruleName: delta > 0 ? "加分" : "扣分",
          note: reason,
          actor: ctx.actor,
        })
        eventIds.push(event.id)
      }
      const names = [...new Set(ss.map((s) => s.name))]
      const studentCount = new Set(ss.map((s) => s.id)).size
      const bonus = entries.reduce((sum, entry) => sum + Math.max(entry.delta, 0), 0)
      const deducted = entries.reduce((sum, entry) => sum + Math.max(-entry.delta, 0), 0)
      ctx.summary = `给 ${studentCount} 位学生记积分（加 ${bonus} 分，扣 ${deducted} 分）`
      return { eventIds, students: names, studentCount, bonus, deducted, net: bonus - deducted }
    }
    if (!input.students) throw new OpError(400, "请填写 students 或逐人的 entries")
    const ss = await resolveStudents(input.students, cls?.id)
    let rule: typeof pointRules.$inferSelect | undefined
    if (input.rule != null) {
      const all = await db.select().from(pointRules)
      rule = all.find((r) => r.id === input.rule || r.name === input.rule)
      if (!rule) {
        const names = all.filter((r) => r.enabled && !r.autoTrigger).map((r) => r.name)
        throw new OpError(404, `找不到规则「${input.rule}」。可用的规则：${names.join("、")}`)
      }
      if (rule.autoTrigger) throw new OpError(409, `「${rule.name}」是自动规则，由系统自动结算，不能手动加`)
      if (!rule.enabled) throw new OpError(409, `规则「${rule.name}」已停用`)
    }
    const delta = input.delta ?? rule?.delta
    if (delta == null || delta === 0) throw new OpError(400, "请选择规则，或填写分值")
    if (!rule && !input.note) throw new OpError(400, "不按规则加减分时，请在 note 里写原因")
    const ids: number[] = []
    for (const s of ss) {
      const e = await ctx.insert(pointEvents, {
        studentId: s.id,
        delta,
        ruleId: rule?.id ?? null,
        ruleName: rule?.name ?? (delta > 0 ? "加分" : "扣分"),
        note: input.note,
        actor: ctx.actor,
      })
      ids.push(e.id)
    }
    const names = ss.slice(0, 3).map((s) => s.name)
    ctx.summary = `${names.join("、")}${ss.length > 3 ? ` 等 ${ss.length} 人` : ""} ${delta > 0 ? "+" : ""}${delta}（${rule?.name ?? input.note ?? ""}）`
    return { eventIds: ids, delta, students: ss.map((s) => s.name) }
  },
})

export const deductPoints = defineOp({
  name: "points.deduct",
  title: "扣分",
  description:
    "给一个或多个学生扣分，必须写原因（例如「未交作业」「上课讲话」）。手动加分或按常用原因记分用 points.add。",
  kind: "write",
  input: z.object({
    students: z.array(studentRef).min(1),
    class: classRef.optional(),
    points: z.number().int().min(1).max(20).default(1).describe("扣几分（正数），默认 1"),
    reason: z.string().trim().min(1, "请写扣分原因").max(200).describe("扣分原因"),
  }),
  run: async (ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const ss = await resolveStudents(input.students, cls?.id)
    const ids: number[] = []
    for (const s of ss) {
      const e = await ctx.insert(pointEvents, {
        studentId: s.id,
        delta: -input.points,
        ruleId: null,
        ruleName: "扣分",
        note: input.reason,
        actor: ctx.actor,
      })
      ids.push(e.id)
    }
    const names = ss.slice(0, 3).map((s) => s.name)
    ctx.summary = `${names.join("、")}${ss.length > 3 ? ` 等 ${ss.length} 人` : ""} -${input.points}（${input.reason}）`
    return { eventIds: ids, delta: -input.points, students: ss.map((s) => s.name) }
  },
})

export const updatePoints = defineOp({
  name: "points.update",
  title: "修改积分记录",
  description: "按积分明细中的记录编号修改一条手动积分的分值和原因。正数加分，负数扣分。自动积分请改来源记录。",
  kind: "write",
  input: z.object({
    eventId: z.number().int().positive(),
    delta: pointDelta,
    reason: pointReason,
  }),
  run: async (ctx, { eventId, delta, reason }) => {
    const [event] = await db.select().from(pointEvents).where(eq(pointEvents.id, eventId))
    if (!event || event.revokedAt) throw new OpError(404, "积分记录不存在")
    if (event.sourceType) throw new OpError(409, "请到来源记录修改登记，系统会重新结算自动积分")
    const [student] = await db.select({ name: students.name }).from(students).where(eq(students.id, event.studentId))
    ctx.summary = `修改 ${student.name} 的积分记录（${reason}）`
    return ctx.update(pointEvents, eventId, {
      delta,
      ruleId: null,
      ruleName: delta > 0 ? "加分" : "扣分",
      note: reason,
    })
  },
})

export const revokePoints = defineOp({
  name: "points.revoke",
  title: "删除积分记录",
  description: "撤销一条或多条积分流水（积分随之回滚）。自动积分不能这样删，要改它的来源记录。",
  kind: "write",
  input: z.object({ eventIds: z.array(z.number().int().positive()).min(1) }),
  run: async (ctx, input) => {
    const rows = await db.select().from(pointEvents).where(inArray(pointEvents.id, input.eventIds))
    if (rows.length !== input.eventIds.length) throw new OpError(404, "有积分记录不存在")
    const auto = rows.filter((r) => r.sourceType)
    if (auto.length) throw new OpError(409, "自动积分由来源记录决定（例如默写满分），请修改或删除那条登记")
    const revokedAt = new Date().toISOString()
    for (const r of rows) if (!r.revokedAt) await ctx.update(pointEvents, r.id, { revokedAt })
    ctx.summary = `删除积分记录 ${rows.length} 条`
    return { revoked: rows.length }
  },
})

function periodStart(period: "all" | "week" | "month") {
  if (period === "all") return undefined
  const d = new Date()
  if (period === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  else d.setDate(1)
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

export const pointsLog = defineOp({
  name: "points.log",
  title: "积分明细",
  description: "积分流水（最新在前），可以按班级、学生筛选。",
  kind: "read",
  input: z.object({
    class: classRef.optional(),
    student: studentRef.optional(),
    limit: z.number().int().positive().max(1000).default(100),
  }),
  run: async (_ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const student = input.student != null ? (await resolveStudents([input.student], cls?.id))[0] : undefined
    return db
      .select({
        id: pointEvents.id,
        delta: pointEvents.delta,
        ruleName: pointEvents.ruleName,
        note: pointEvents.note,
        auto: pointEvents.sourceType,
        actor: pointEvents.actor,
        createdAt: pointEvents.createdAt,
        studentId: students.id,
        studentName: students.name,
        classCode: classes.code,
      })
      .from(pointEvents)
      .innerJoin(students, eq(students.id, pointEvents.studentId))
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(
        and(
          isNull(pointEvents.revokedAt),
          cls ? eq(students.classId, cls.id) : undefined,
          student ? eq(students.id, student.id) : undefined,
        ),
      )
      .orderBy(desc(pointEvents.id))
      .limit(input.limit)
  },
})

export const leaderboard = defineOp({
  name: "points.leaderboard",
  title: "积分榜",
  description:
    "按学生和按小组汇总积分（加分、扣分、净分），小组积分 = 组员净分之和。period：all 全部 / week 本周 / month 本月。仅供老师查看，不要对外公布。",
  kind: "read",
  input: z.object({
    class: classRef.optional(),
    period: z.enum(["all", "week", "month"]).default("all"),
  }),
  run: async (_ctx, input) => {
    const cls = await resolveOptionalClass(input.class)
    const since = periodStart(input.period)
    const ss = await db
      .select({ s: students, classCode: classes.code, groupName: groups.name })
      .from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .leftJoin(groups, eq(groups.id, students.groupId))
      .where(and(eq(students.active, true), cls ? eq(students.classId, cls.id) : undefined))
    const events = await db
      .select({ studentId: pointEvents.studentId, delta: pointEvents.delta })
      .from(pointEvents)
      .where(and(isNull(pointEvents.revokedAt), since ? gte(pointEvents.createdAt, since) : undefined))
    const per = new Map<number, { bonus: number; minus: number }>()
    for (const e of events) {
      const p = per.get(e.studentId) ?? { bonus: 0, minus: 0 }
      if (e.delta > 0) p.bonus += e.delta
      else p.minus += e.delta
      per.set(e.studentId, p)
    }
    const rows = ss.map(({ s, classCode, groupName }) => {
      const p = per.get(s.id) ?? { bonus: 0, minus: 0 }
      return {
        studentId: s.id,
        name: s.name,
        studentNo: s.studentNo,
        classCode,
        groupId: s.groupId,
        groupName,
        ...p,
        net: p.bonus + p.minus,
      }
    })
    const byGroup = new Map<
      string,
      { name: string; classCode: string; members: number; bonus: number; minus: number; net: number }
    >()
    for (const r of rows) {
      const key = `${r.classCode}:${r.groupId ?? "none"}`
      const g = byGroup.get(key) ?? {
        name: r.groupName ?? "未分组",
        classCode: r.classCode,
        members: 0,
        bonus: 0,
        minus: 0,
        net: 0,
      }
      g.members++
      g.bonus += r.bonus
      g.minus += r.minus
      g.net += r.net
      byGroup.set(key, g)
    }
    return {
      period: input.period,
      since: since ?? null,
      rows: rows.sort((a, b) => b.net - a.net || a.studentNo.localeCompare(b.studentNo)),
      groups: [...byGroup.values()].sort((a, b) => b.net - a.net),
    }
  },
})
