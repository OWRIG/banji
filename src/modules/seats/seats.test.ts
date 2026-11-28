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
    layout: { rows: 1, cols: 4, podium: "front" },
    unseated: [],
  })
  expect(data.layout.cells.map((x) => x.studentId)).toEqual([second, third, first, fourth])
  expect(await db.select().from(seatLayouts)).toHaveLength(0)
  const empty = await runOp(ops["seats.get"], { class: "708" }, actor)
  expect(empty.data.layout).toEqual({ rows: 1, cols: 1, podium: "front", cells: [] })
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
  expect(data.layout).toEqual(initial.data)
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
  expect((await runOp(ops["seats.get"], { class: cls }, actor)).data.layout).toEqual(initial.data)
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
