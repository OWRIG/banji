import { asc, eq } from "drizzle-orm"
import { z } from "zod"
import { activeStudents } from "@/modules/roster/ops"
import { type Ctx, classRef, defineOp, OpError } from "@/server/core/define"
import { resolveClass } from "@/server/core/resolve"
import { db } from "@/server/db"
import { groups } from "@/server/db/schema"
import { seatLayouts } from "./schema"
import { inLayout, MAX_SEAT_AXIS, type Position, type SeatLayout, seatKey, swapSeats } from "./shared"

const axis = z.number().int().min(1).max(MAX_SEAT_AXIS)
const position = z.object({
  row: axis.describe("排号，从 1 开始"),
  col: axis.describe("列号，从 1 开始"),
})

async function currentSeats(classId: number) {
  const [stored] = await db.select().from(seatLayouts).where(eq(seatLayouts.classId, classId))
  const students = await activeStudents(classId)
  const current = new Set(students.map((s) => s.id))
  if (stored) {
    const { rows, cols, podium, cells } = stored
    const layout: SeatLayout = { rows, cols, podium, cells: cells.filter((c) => current.has(c.studentId)) }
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
    podium: "front",
    cells: students.slice(0, rows * cols).map((s, i) => ({
      row: Math.floor(i / cols) + 1,
      col: (i % cols) + 1,
      studentId: s.id,
    })),
  }
  return { stored, students, layout }
}

async function saveLayout(ctx: Ctx, classId: number, layout: SeatLayout, storedId?: number) {
  const values = { ...layout, cells: [...layout.cells].sort((a, b) => a.row - b.row || a.col - b.col) }
  if (storedId === undefined) await ctx.insert(seatLayouts, { classId, ...values })
  else await ctx.update(seatLayouts, storedId, values)
  return values
}

export const getSeats = defineOp({
  name: "seats.get",
  title: "查看班级座位",
  description: "返回班级座位布局和未排座学生。排、列从 1 开始；没有保存过时按小组、学号临时排列，automatic 为 true。",
  kind: "read",
  input: z.object({ class: classRef }),
  run: async (_ctx, input) => {
    const cls = await resolveClass(input.class)
    const { stored, students, layout } = await currentSeats(cls.id)
    const seated = new Set(layout.cells.map((cell) => cell.studentId))
    return {
      layout,
      automatic: !stored,
      unseated: students.filter((s) => !seated.has(s.id)).map(({ id, name, studentNo }) => ({ id, name, studentNo })),
    }
  },
})

export const setSeats = defineOp({
  name: "seats.set",
  title: "保存班级座位",
  description:
    "整体保存班级座位布局，可撤销。cells 只填已排座的格子，未列出的在班学生保持未排座。一个学生只可占一个座位。",
  kind: "write",
  input: z.object({
    class: classRef,
    rows: axis.describe("座位排数"),
    cols: axis.describe("座位列数"),
    podium: z.enum(["front", "back"]).default("front").describe("讲台位置：front 在首排前，back 在末排后"),
    cells: z
      .array(
        position.extend({
          studentId: z.number().int().positive().describe("本班在册学生的内部编号，可用 students.list 查询"),
        }),
      )
      .max(MAX_SEAT_AXIS ** 2)
      .describe("已有学生的格子，每项含排号、列号、学生编号；空位省略"),
  }),
  run: async (ctx, input) => {
    const cls = await resolveClass(input.class)
    const { students, stored } = await currentSeats(cls.id)
    const { class: _class, ...layout } = input
    const roster = new Set(students.map((s) => s.id))
    const usedStudents = new Set<number>()
    const usedSeats = new Set<string>()
    for (const cell of layout.cells) {
      const key = seatKey(cell)
      if (!inLayout(cell, layout)) throw new OpError(400, `第 ${cell.row} 排第 ${cell.col} 列超出座位范围`)
      if (!roster.has(cell.studentId))
        throw new OpError(404, `在「${cls.name}」找不到编号为 ${cell.studentId} 的在册学生`)
      if (usedSeats.has(key)) throw new OpError(400, `第 ${cell.row} 排第 ${cell.col} 列安排了多位学生`)
      if (usedStudents.has(cell.studentId)) throw new OpError(400, `编号 ${cell.studentId} 的学生被安排了多个座位`)
      usedSeats.add(key)
      usedStudents.add(cell.studentId)
    }
    const saved = await saveLayout(ctx, cls.id, layout, stored?.id)
    ctx.summary = `保存「${cls.name}」座位表（${layout.cells.length} 人）`
    return saved
  },
})

function seatLabel({ row, col }: Position) {
  return `第 ${row} 排第 ${col} 列`
}

export const swapClassSeats = defineOp({
  name: "seats.swap",
  title: "交换座位",
  description: "把起点座位的学生移到目标座位；目标有人时两人交换。起点和目标都传从 1 开始的排号、列号。支持撤销。",
  kind: "write",
  input: z.object({
    class: classRef,
    from: position.describe("起点座位，必须有学生"),
    to: position.describe("目标座位，可以是空位"),
  }),
  run: async (ctx, { class: ref, from, to }) => {
    const cls = await resolveClass(ref)
    const { stored, layout } = await currentSeats(cls.id)
    if (!inLayout(from, layout) || !inLayout(to, layout)) throw new OpError(400, "起点或目标超出座位范围")
    if (seatKey(from) === seatKey(to)) throw new OpError(400, "请选择两个不同的座位")
    if (!layout.cells.some((c) => seatKey(c) === seatKey(from))) {
      throw new OpError(404, `${seatLabel(from)}没有本班在册学生`)
    }

    const updated = await saveLayout(ctx, cls.id, { ...layout, cells: swapSeats(layout.cells, from, to) }, stored?.id)
    ctx.summary = `调整「${cls.name}」座位（${seatLabel(from)} → ${seatLabel(to)}）`
    return updated
  },
})
