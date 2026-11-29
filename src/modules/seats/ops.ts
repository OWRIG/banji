import { asc, eq } from "drizzle-orm"
import { z } from "zod"
import { activeStudents } from "@/modules/roster/ops"
import { type Ctx, classRef, defineOp, OpError, studentRef } from "@/server/core/define"
import { resolveClass, resolveStudentRefs, type StudentRow } from "@/server/core/resolve"
import { db } from "@/server/db"
import { groups } from "@/server/db/schema"
import { seatLayouts } from "./schema"
import { inLayout, legacyView, MAX_SEAT_AXIS, type Position, type SeatLayout, seatKey, seatPosition } from "./shared"

const axis = z.number().int().min(1).max(MAX_SEAT_AXIS)
const position = z.object({
  row: axis.describe("排号从讲台往后数，最近是第 1 排"),
  col: axis.describe("列号按学生面向讲台时从左到右，从 1 开始"),
})
const viewField = z.enum(["teacher", "students"]).describe("teacher 讲台在上、左右镜像；students 讲台在下（新班默认）")
const labelField = z.string().trim().min(1).max(60).describe("特殊座位名称，例如「讲台旁」，同一布局中唯一")
const seatOccupant = { student: studentRef }
const seatOccupantId = { studentId: z.number().int().positive().describe("学生内部编号（数字）") }
const cellEntry = z.union([position.extend(seatOccupant), position.extend(seatOccupantId)])
const extraEntry = z.union([
  z.object({ label: labelField, student: studentRef.nullable() }),
  z.object({ label: labelField, studentId: seatOccupantId.studentId.nullable() }),
])

export function storedSeatLayout(stored: typeof seatLayouts.$inferSelect): SeatLayout {
  const { rows, cols, view, podium, aisles, extras } = stored
  const geometry = { rows, cols, view: view ?? legacyView(podium) }
  const cells = view
    ? stored.cells
    : stored.cells.map(({ studentId, ...pos }) => ({ ...seatPosition(pos, geometry), studentId }))
  return { ...geometry, cells, aisles, extras }
}

async function currentSeats(classId: number) {
  const [stored] = await db.select().from(seatLayouts).where(eq(seatLayouts.classId, classId))
  const students = await activeStudents(classId)
  const current = new Set(students.map((s) => s.id))
  if (stored) {
    const layout = storedSeatLayout(stored)
    layout.cells = layout.cells.filter((cell) => current.has(cell.studentId))
    layout.extras = layout.extras.map((extra) =>
      extra.studentId !== null && !current.has(extra.studentId) ? { ...extra, studentId: null } : extra,
    )
    return { stored, students, layout }
  }

  const groupOrder = await db
    .select({ id: groups.id })
    .from(groups)
    .where(eq(groups.classId, classId))
    .orderBy(asc(groups.sort), asc(groups.id))
  const positions = new Map(groupOrder.map((group, i) => [group.id, i]))
  const groupIndex = (id: number | null) => positions.get(id ?? 0) ?? groupOrder.length
  students.sort((a, b) => groupIndex(a.groupId) - groupIndex(b.groupId))
  const cols = Math.min(8, Math.max(1, students.length))
  const rows = Math.min(MAX_SEAT_AXIS, Math.max(1, Math.ceil(students.length / cols)))
  const layout: SeatLayout = {
    rows,
    cols,
    view: "students",
    aisles: [],
    extras: [],
    cells: students.slice(0, rows * cols).map((s, i) => ({
      row: Math.floor(i / cols) + 1,
      col: (i % cols) + 1,
      studentId: s.id,
    })),
  }
  return { stored, students, layout }
}

async function saveLayout(ctx: Ctx, classId: number, layout: SeatLayout, storedId?: number) {
  const normalized = { ...layout, cells: [...layout.cells].sort((a, b) => a.row - b.row || a.col - b.col) }
  const values = { ...normalized, podium: layout.view === "teacher" ? ("front" as const) : ("back" as const) }
  if (storedId === undefined) await ctx.insert(seatLayouts, { classId, ...values })
  else await ctx.update(seatLayouts, storedId, values)
  return normalized
}

function unseatedStudents(students: StudentRow[], layout: SeatLayout) {
  const seated = new Set([...layout.cells, ...layout.extras].map((seat) => seat.studentId))
  return students.filter((s) => !seated.has(s.id)).map(({ id, name, studentNo }) => ({ id, name, studentNo }))
}

export const getSeats = defineOp({
  name: "seats.get",
  title: "查看班级座位",
  description:
    "grid 按当前视角从上到下、从左到右返回姓名或 null。layout.cells 的第 1 排最靠讲台，第 1 列是学生面向讲台时的最左列。另返回带姓名的特殊座位、过道和未排座学生。没有保存过时按小组、学号临时排列（automatic）。",
  kind: "read",
  input: z.object({ class: classRef }),
  run: async (_ctx, input) => {
    const cls = await resolveClass(input.class)
    const { stored, students, layout } = await currentSeats(cls.id)
    const names = new Map(students.map((s) => [s.id, s.name]))
    const grid: (string | null)[][] = Array.from({ length: layout.rows }, () => Array(layout.cols).fill(null))
    for (const cell of layout.cells) {
      const { row, col } = seatPosition(cell, layout)
      grid[row - 1][col - 1] = names.get(cell.studentId) ?? null
    }
    return {
      layout,
      className: cls.name,
      grid,
      view: layout.view,
      aisles: layout.aisles,
      extras: layout.extras.map((s) => ({ ...s, name: names.get(s.studentId ?? 0) ?? null })),
      automatic: !stored,
      unseated: unseatedStudents(students, layout),
    }
  },
})

function seatLabel({ row, col }: Position) {
  return `第 ${row} 排第 ${col} 列`
}

export const setSeats = defineOp({
  name: "seats.set",
  title: "保存班级座位",
  description:
    "整体保存本班座位表，可撤销。传 grid（复制来的姓名或学号二维表）和 view，或传 rows、cols、cells（排、列、学生）。所有学生都必须在本班，一个学生只占一处；找不到或有歧义时一次报齐且不保存。返回未排座学生。",
  kind: "write",
  input: z.object({
    class: classRef,
    rows: axis.optional().describe("座位排数，传 grid 时可从网格推断"),
    cols: axis.optional().describe("座位列数，传 grid 时可从网格推断"),
    view: viewField.optional().describe(`${viewField.description} 导入 grid 时指明原表视角。`),
    podium: z
      .enum(["front", "back"])
      .optional()
      .describe("兼容旧 cells 画面坐标：front 讲台在上，back 在下。新调用使用 view。"),
    cells: z
      .array(cellEntry)
      .max(MAX_SEAT_AXIS ** 2)
      .optional()
      .describe("只填有人格子，student 可用姓名或学号，也可用 studentId。坐标以讲台为准。"),
    grid: z
      .array(z.array(z.string().trim().nullable()).min(1).max(MAX_SEAT_AXIS))
      .min(1)
      .max(MAX_SEAT_AXIS)
      .optional()
      .describe("按表上从上到下、从左到右的姓名或学号；null 或空字符串表示空位。所有行等宽。"),
    aisles: z.array(axis).optional().describe("在学生视角下第几列之后留过道，例如 [2,4]；省略表示无"),
    extras: z
      .array(extraEntry)
      .max(MAX_SEAT_AXIS)
      .optional()
      .describe("特殊座位数组，每项为 {label, student}，姓名或学号均可，null 表示空位；省略表示无"),
  }),
  run: async (ctx, input) => {
    const cls = await resolveClass(input.class)
    const { students, stored, layout: previous } = await currentSeats(cls.id)
    const { grid, cells, podium } = input
    if ((grid === undefined) === (cells === undefined)) throw new OpError(400, "请在 grid 和 cells 中选择一种输入")
    if (grid && !input.view) throw new OpError(400, "导入姓名网格时请指定 view（讲台在上或在下）")
    if (podium && (grid || input.view)) throw new OpError(400, "旧讲台参数 podium 只适用于未指定 view 的 cells")
    const rows = input.rows ?? grid?.length
    const cols = input.cols ?? grid?.[0].length
    if (!rows || !cols) throw new OpError(400, "请填写座位的排数和列数")
    if (grid && (grid.length !== rows || grid.some((r) => r.length !== cols))) {
      throw new OpError(400, `网格需要 ${rows} 排，每排 ${cols} 列，空位也要保留`)
    }
    const view = podium ? legacyView(podium) : (input.view ?? previous.view)
    const aisles = [...new Set(input.aisles ?? [])].sort((a, b) => a - b)
    if (aisles.some((col) => col >= cols)) throw new OpError(400, "过道必须在两列之间")
    const layout: SeatLayout = { rows, cols, view, aisles, extras: [], cells: [] }
    const placed = grid
      ? grid.flatMap((row, i) =>
          row.flatMap((ref, j) => (ref ? [{ ...seatPosition({ row: i + 1, col: j + 1 }, layout), ref }] : [])),
        )
      : (cells ?? []).map((cell) => ({
          ...(podium ? seatPosition(cell, layout) : { row: cell.row, col: cell.col }),
          ref: "student" in cell ? cell.student : cell.studentId,
        }))
    const extras = (input.extras ?? []).map((extra) => ({
      label: extra.label,
      ref: "student" in extra ? extra.student : extra.studentId,
    }))
    if (new Set(extras.map((s) => s.label)).size !== extras.length) throw new OpError(400, "特殊座位名称不能重复")
    const refs = [...placed, ...extras].flatMap(({ ref }) => (ref === null ? [] : [ref]))
    const matched = await resolveStudentRefs(refs, cls.id, { missingStatus: 404 })
    const byRef = new Map(refs.map((ref, index) => [ref, matched[index]]))
    const usedStudents = new Set<number>()
    const usedSeats = new Set<string>()
    const assign = (ref: string | number) => {
      const student = byRef.get(ref)
      if (!student) throw new OpError(404, `找不到学生「${ref}」`)
      if (usedStudents.has(student.id)) throw new OpError(400, `${student.name} 被安排了多个座位`)
      usedStudents.add(student.id)
      return student.id
    }
    for (const { ref, ...pos } of placed) {
      if (!inLayout(pos, layout)) throw new OpError(400, `${seatLabel(pos)}超出座位范围`)
      const key = seatKey(pos)
      if (usedSeats.has(key)) throw new OpError(400, `${seatLabel(pos)}安排了多位学生`)
      usedSeats.add(key)
      layout.cells.push({ ...pos, studentId: assign(ref) })
    }
    layout.extras = extras.map(({ label, ref }) => ({ label, studentId: ref === null ? null : assign(ref) }))
    const saved = await saveLayout(ctx, cls.id, layout, stored?.id)
    ctx.summary = `保存「${cls.name}」座位表（${usedStudents.size} 人）`
    return { ...saved, unseated: unseatedStudents(students, saved) }
  },
})

const seatReference = z.union([position, z.object({ extra: labelField }), studentRef])

export const swapClassSeats = defineOp({
  name: "seats.swap",
  title: "交换座位",
  description:
    "将起点学生移到目标座位，目标有人时两人互换。可用姓名、学号、内部编号、{row,col}，或 {extra:特殊座位名称}。第 1 排最靠讲台；第 1 列是学生看讲台时最左列。找不到、同名或未排座会报错。可撤销。",
  kind: "write",
  input: z.object({
    class: classRef,
    from: seatReference.describe("起点：本班姓名、学号、内部编号或座位，必须有人"),
    to: seatReference.describe("目标：本班姓名、学号、内部编号或座位，按座位指定时可以为空"),
  }),
  run: async (ctx, { class: ref, from, to }) => {
    const cls = await resolveClass(ref)
    const { stored, layout } = await currentSeats(cls.id)
    type SeatRef = z.output<typeof seatReference>
    const gridSeats = new Map(layout.cells.map(({ row, col, studentId }) => [seatKey({ row, col }), studentId]))
    const extras = new Map(layout.extras.map(({ label, studentId }) => [label, studentId]))
    async function locate(value: SeatRef): Promise<Position | { extra: string }> {
      if (typeof value === "object") {
        if ("extra" in value) {
          if (!extras.has(value.extra)) throw new OpError(404, `找不到特殊座位「${value.extra}」`)
        } else if (!inLayout(value, layout)) throw new OpError(400, "起点或目标超出座位范围")
        return value
      }
      const [student] = await resolveStudentRefs([value], cls.id, { missingStatus: 404 })
      const cell = layout.cells.find((s) => s.studentId === student.id)
      if (cell) return cell
      const extra = layout.extras.find((s) => s.studentId === student.id)
      if (extra) return { extra: extra.label }
      throw new OpError(404, `${student.name} 还没有排座`)
    }
    const first = await locate(from)
    const second = await locate(to)
    const label = (seat: Position | { extra: string }) => ("extra" in seat ? seat.extra : seatLabel(seat))
    const read = (seat: Position | { extra: string }) =>
      "extra" in seat ? extras.get(seat.extra) : gridSeats.get(seatKey(seat))
    const write = (seat: Position | { extra: string }, id: number | null) => {
      if ("extra" in seat) extras.set(seat.extra, id)
      else if (id === null) gridSeats.delete(seatKey(seat))
      else gridSeats.set(seatKey(seat), id)
    }
    if (
      ("extra" in first && "extra" in second && first.extra === second.extra) ||
      ("row" in first && "row" in second && seatKey(first) === seatKey(second))
    ) {
      throw new OpError(400, "请选择两个不同的座位")
    }
    const moving = read(first)
    if (moving == null) throw new OpError(404, `${label(first)}没有本班在册学生`)
    write(first, read(second) ?? null)
    write(second, moving)
    layout.cells = Array.from(gridSeats, ([key, studentId]) => {
      const [row, col] = key.split(":").map(Number)
      return { row, col, studentId }
    })
    layout.extras = Array.from(extras, ([label, studentId]) => ({ label, studentId }))
    const updated = await saveLayout(ctx, cls.id, layout, stored?.id)
    ctx.summary = `调整「${cls.name}」座位（${label(first)} → ${label(second)}）`
    return updated
  },
})

export const shiftSeats = defineOp({
  name: "seats.shift",
  title: "平移班级座位",
  description:
    "循环平移普通座位，超出边缘从另一侧接上。按学生面向讲台的方向，正 cols 向右，正 rows 向后（远离讲台）。可同时移动两轴；特殊座位和过道保持原位。可撤销。",
  kind: "write",
  input: z.object({
    class: classRef,
    cols: z.number().int().default(0).describe("平移列数，正数向学生右侧，负数向左"),
    rows: z.number().int().default(0).describe("平移排数，正数远离讲台，负数靠近讲台"),
  }),
  run: async (ctx, input) => {
    const cls = await resolveClass(input.class)
    const { stored, layout } = await currentSeats(cls.id)
    if (!input.cols && !input.rows) throw new OpError(400, "请填写平移几排或几列")
    const cols = input.cols % layout.cols
    const rows = input.rows % layout.rows
    const wrap = (pos: number, offset: number, size: number) => ((pos - 1 + offset + size) % size) + 1
    const moved = rows || cols ? layout.cells.length : 0
    if (moved) {
      layout.cells = layout.cells.map(({ row, col, studentId }) => ({
        row: wrap(row, rows, layout.rows),
        col: wrap(col, cols, layout.cols),
        studentId,
      }))
      await saveLayout(ctx, cls.id, layout, stored?.id)
    }
    ctx.summary = `平移「${cls.name}」普通座位（${moved} 人）`
    return { moved }
  },
})
