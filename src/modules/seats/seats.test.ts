import { beforeAll, expect, it } from "vitest"
import { type OpOutcome, runOp } from "@/server/core/define"
import { db } from "@/server/db"
import { initModules, type OpInput, ops } from "@/server/registry"
import { seatLayouts } from "./schema"

const actor = { actor: "座位测试" }
const cls = "705"
const a = { row: 1, col: 1 }
const b = { row: 1, col: 2 }
const c = { row: 2, col: 1 }

async function importRoster(roster: OpInput<"roster.import">) {
  const { confirm } = await runOp(ops["roster.import"], roster, actor)
  return runOp(ops["roster.import"], { ...roster, confirm }, actor)
}

async function studentIds() {
  const { data } = await runOp(ops["students.list"], { class: cls }, actor)
  return data.rows.map((s) => s.id)
}

async function undo(result: OpOutcome<unknown>) {
  expect(result.changesetId).not.toBeNull()
  await runOp(ops.undo, { changesetId: result.changesetId ?? undefined }, actor)
}

beforeAll(async () => {
  await initModules()
  await importRoster({
    classes: [
      {
        code: cls,
        name: "七5班",
        students: [
          { studentNo: "70503", name: "三号", group: "1" },
          { studentNo: "70501", name: "一号", group: "2" },
          { studentNo: "70502", name: "二号", group: "1" },
          { studentNo: "70504", name: "四号" },
        ],
      },
      { code: "707", name: "七7班", students: [{ studentNo: "70701", name: "另班学生" }] },
      { code: "708", name: "七8班", students: [] },
    ],
  })
})

it("仅预览自动座位，先按小组再按学号，未分组在最后", async () => {
  const [first, second, third, fourth] = await studentIds()
  const { data } = await runOp(ops["seats.get"], { class: "七5班" }, actor)
  expect(data).toMatchObject({
    automatic: true,
    layout: { rows: 1, cols: 4, view: "students" },
    unseated: [],
  })
  expect(data.layout.cells.map((x) => x.studentId)).toEqual([second, third, first, fourth])
  expect(await db.select().from(seatLayouts)).toHaveLength(0)
  const empty = await runOp(ops["seats.get"], { class: "708" }, actor)
  expect(empty.data.layout).toEqual({ rows: 1, cols: 1, view: "students", aisles: [], extras: [], cells: [] })
  await expect(runOp(ops["seats.get"], { class: "不在名册" }, actor)).rejects.toMatchObject({ status: 404 })
})

it("整体保存及修改可撤销，检查座位范围、重复人和重复格", async () => {
  const [first, second] = await studentIds()
  const input = {
    class: cls,
    rows: 2,
    cols: 2,
    podium: "back" as const,
    cells: [
      { ...a, studentId: first },
      { ...b, studentId: second },
    ],
  }
  const initial = await runOp(ops["seats.set"], input, actor)
  const { data } = await runOp(ops["seats.get"], { class: cls }, actor)
  expect(data.automatic).toBe(false)
  expect(initial.data).toMatchObject(data.layout)
  expect(data.unseated.map((s) => s.studentNo)).toEqual(["70503", "70504"])
  const updated = await runOp(ops["seats.set"], { ...input, rows: 3 }, actor)
  expect(updated.data.rows).toBe(3)
  await undo(updated)
  expect((await runOp(ops["seats.get"], { class: cls }, actor)).data.layout.rows).toBe(2)
  await expect(runOp(ops["seats.set"], { ...input, rows: 0 }, actor)).rejects.toMatchObject({ status: 400 })
  await expect(runOp(ops["seats.set"], { ...input, cols: 1 }, actor)).rejects.toThrow(/超出座位范围/)
  await expect(
    runOp(ops["seats.set"], { ...input, cells: [...input.cells, { ...a, studentId: second }] }, actor),
  ).rejects.toThrow(/安排了多位学生/)
  await expect(
    runOp(ops["seats.set"], { ...input, cells: [...input.cells, { ...c, studentId: second }] }, actor),
  ).rejects.toThrow(/多个座位/)
  await expect(runOp(ops["seats.set"], { ...input, cells: [{ ...a, studentId: 999 }] }, actor)).rejects.toMatchObject({
    status: 404,
  })
  await undo(initial)
  expect((await runOp(ops["seats.get"], { class: cls }, actor)).data.automatic).toBe(true)
})

it("交换两个座位、移动到空位、撤销，也能直接在自动座位上交换", async () => {
  const automatic = await runOp(ops["seats.swap"], { class: cls, from: a, to: b }, actor)
  expect((await runOp(ops["seats.get"], { class: cls }, actor)).data.automatic).toBe(false)
  await undo(automatic)
  const [first, second] = await studentIds()
  const initial = await runOp(
    ops["seats.set"],
    {
      class: cls,
      rows: 2,
      cols: 2,
      cells: [
        { ...a, studentId: first },
        { ...b, studentId: second },
      ],
    },
    actor,
  )
  const swap = await runOp(ops["seats.swap"], { class: cls, from: a, to: b }, actor)
  expect(swap.data.cells).toEqual([
    { ...a, studentId: second },
    { ...b, studentId: first },
  ])
  const move = await runOp(ops["seats.swap"], { class: cls, from: b, to: c }, actor)
  expect(move.data.cells).toEqual([
    { ...a, studentId: second },
    { ...c, studentId: first },
  ])
  await expect(runOp(ops["seats.swap"], { class: cls, from: b, to: c }, actor)).rejects.toMatchObject({ status: 404 })
  await expect(runOp(ops["seats.swap"], { class: cls, from: a, to: { row: 3, col: 1 } }, actor)).rejects.toMatchObject({
    status: 400,
  })
  await expect(runOp(ops["seats.swap"], { class: cls, from: a, to: a }, actor)).rejects.toMatchObject({ status: 400 })
  await undo(move)
  await undo(swap)
  expect(initial.data).toMatchObject((await runOp(ops["seats.get"], { class: cls }, actor)).data.layout)
  await undo(initial)
})

it("学生转出后旧座位为空，交换不恢复旧占位，新班可安排该学生", async () => {
  const [first, second] = await studentIds()
  const initial = await runOp(
    ops["seats.set"],
    {
      class: cls,
      rows: 2,
      cols: 2,
      cells: [
        { ...a, studentId: first },
        { ...b, studentId: second },
      ],
    },
    actor,
  )
  const transfer = await importRoster({
    classes: [{ code: "707", name: "七7班", students: [{ studentNo: "70501", name: "一号" }] }],
  })
  const after = await runOp(ops["seats.get"], { class: cls }, actor)
  expect(after.data.layout.cells).toEqual([{ ...b, studentId: second }])
  expect(after.data.unseated.map((s) => s.studentNo)).toEqual(["70503", "70504"])
  expect(
    (await runOp(ops["seats.get"], { class: "707" }, actor)).data.layout.cells.some((cell) => cell.studentId === first),
  ).toBe(true)
  await expect(runOp(ops["seats.set"], { class: cls, ...initial.data }, actor)).rejects.toMatchObject({ status: 404 })
  const moved = await runOp(ops["seats.swap"], { class: cls, from: b, to: a }, actor)
  expect(moved.data.cells).toEqual([{ ...a, studentId: second }])
  expect((await db.select().from(seatLayouts))[0].cells).toEqual(moved.data.cells)
  await undo(moved)
  await undo(transfer)
  await undo(initial)
})

it("按学生视角导入姓名和学号，保留空排、过道和特殊座位，错名则整表回滚", async () => {
  const grid = Array.from({ length: 8 }, () => Array<string | null>(6).fill(null))
  grid[6][0] = "70501"
  grid[7][4] = "二号"
  const input = { class: cls, grid, view: "students", aisles: [2], extras: [{ label: "讲台旁", student: "三号" }] }
  const saved = await runOp(ops["seats.set"], input, actor)
  let { data } = await runOp(ops["seats.get"], { class: cls }, actor)
  expect(data.grid).toEqual(grid.map((row) => row.map((cell) => (cell === "70501" ? "一号" : cell))))
  expect(data.layout.cells).toContainEqual(expect.objectContaining({ row: 1, col: 5 }))
  expect(data.aisles).toEqual([2])
  expect(data.extras).toMatchObject([{ label: "讲台旁", name: "三号" }])
  expect(saved.data.unseated.map((s) => s.name)).toEqual(["四号"])

  const bad = grid.map((row) => [...row])
  bad[0][0] = "一"
  bad[1][1] = "另班学生"
  await expect(runOp(ops["seats.set"], { ...input, grid: bad }, actor)).rejects.toThrow(/是不是：一号[\s\S]*另班学生/)
  await expect(runOp(ops["seats.set"], { ...input, grid: [["一号"], [null, null]] }, actor)).rejects.toThrow(/每排/)
  await expect(
    runOp(ops["seats.set"], { ...input, extras: [{ label: "讲台旁", student: "二号" }] }, actor),
  ).rejects.toThrow(/多个座位/)
  expect((await runOp(ops["seats.get"], { class: cls }, actor)).data).toEqual(data)

  const swapped = await runOp(ops["seats.swap"], { class: cls, from: "70503", to: "二号" }, actor)
  expect(swapped.data.extras[0].studentId).toBe(saved.data.cells[0].studentId)
  await undo(swapped)
  const moved = await runOp(ops["seats.shift"], { class: cls, cols: 2, rows: -1 }, actor)
  expect(moved.data.moved).toBe(2)
  data = (await runOp(ops["seats.get"], { class: cls }, actor)).data
  expect(data.grid.at(0)?.[0]).toBe("二号")
  expect(data.grid.at(7)?.[2]).toBe("一号")
  expect(data.extras[0].name).toBe("三号")
  await expect(runOp(ops["seats.shift"], { class: cls }, actor)).rejects.toMatchObject({ status: 400 })
  await expect(runOp(ops["seats.shift"], { class: "无此班", cols: 2 }, actor)).rejects.toMatchObject({ status: 404 })
  await undo(moved)
  expect((await runOp(ops["seats.get"], { class: cls }, actor)).data.grid[7][4]).toBe("二号")
  await undo(saved)
})
