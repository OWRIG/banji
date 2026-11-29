import { beforeAll, expect, it } from "vitest"
import { runOp } from "@/server/core/define"
import { initModules, ops } from "@/server/registry"
import { today } from "@/shared/format"

const actor = { actor: "名册测试" }

beforeAll(async () => {
  await initModules()
  const input = {
    classes: [
      { code: "705", name: "测试甲班", students: [{ name: "样例甲", studentNo: "0501", group: "第三组" }] },
      { code: "706", name: "测试乙班", students: [{ name: "样例乙", studentNo: "0601", group: "第一组" }] },
    ],
  }
  const preview = await runOp(ops["roster.import"], input, actor)
  await runOp(ops["roster.import"], { ...input, confirm: preview.confirm }, actor)
})

it("建班和新增、改名、改学号、调组、离班都可撤销，并拒绝冲突", async () => {
  const createdClass = await runOp(ops["classes.create"], { code: "707", name: "测试丙班" }, actor)
  await expect(runOp(ops["classes.create"], { code: "707", name: "同代号" }, actor)).rejects.toThrow(/已用于/)
  await expect(runOp(ops["classes.create"], { code: "", name: "空代号" }, actor)).rejects.toMatchObject({ status: 400 })
  await runOp(ops.undo, { changesetId: createdClass.changesetId }, actor)
  await expect(
    runOp(ops["students.create"], { class: "707", name: "样例丙", studentNo: "0701" }, actor),
  ).rejects.toThrow(/找不到班级/)
  const input = { class: "705", name: "样例丙", studentNo: "0502", group: "第三组" }
  const created = await runOp(ops["students.create"], input, actor)
  expect(created.summary).toContain("第三组")
  await expect(runOp(ops["students.create"], input, actor)).rejects.toThrow(/学号 0502 已用于/)
  await expect(runOp(ops["students.create"], { ...input, studentNo: "0503", group: "未知组" }, actor)).rejects.toThrow(
    /第三组/,
  )
  await expect(runOp(ops["students.create"], { ...input, name: " * " }, actor)).rejects.toMatchObject({ status: 400 })
  await expect(runOp(ops["students.update"], { student: "未找到", name: "样例丁" }, actor)).rejects.toThrow(/找不到/)
  await expect(runOp(ops["students.update"], { student: "0502", studentNo: "0601" }, actor)).rejects.toThrow(/已用于/)
  const updated = await runOp(ops["students.update"], { student: "样例丙", name: "样例丁", studentNo: "0503" }, actor)
  expect(updated.data).toMatchObject({
    id: created.data.id,
    name: "样例丁",
    studentNo: "0503",
    groupId: created.data.groupId,
  })
  await runOp(ops["students.setGroup"], { class: "705", students: ["样例丁"], group: "第三组" }, actor)
  const left = await runOp(ops["students.update"], { student: "0503", active: false, group: null }, actor)
  expect(left.data).toMatchObject({ active: false, groupId: null })
  await runOp(ops.undo, { changesetId: left.changesetId }, actor)
  await runOp(ops.undo, { changesetId: updated.changesetId }, actor)
  expect((await runOp(ops["students.list"], { class: "705", q: "0502" }, actor)).data.rows[0].name).toBe("样例丙")
  await runOp(ops.undo, { changesetId: created.changesetId }, actor)
})

it("转班后考试及检查成绩仍归原班，原班和新班都不能以错误班级或成员写入", async () => {
  const exam = (
    await runOp(
      ops["exams.create"],
      {
        class: "705",
        title: "数学小测",
        subjects: [{ name: "数学", full: 100 }],
        results: [{ student: "0501", value: 90 }],
      },
      actor,
    )
  ).data[0]
  const date = today()
  const check = (
    await runOp(
      ops["checks.create"],
      {
        class: "705",
        title: "单词检查",
        date,
        requirePass: true,
        results: [{ student: "0501", value: 60 }],
      },
      actor,
    )
  ).data
  const moved = await runOp(
    ops["students.update"],
    { class: "705", student: "样例甲", toClass: "706", group: "第一组" },
    actor,
  )
  expect(moved.summary).toContain("转入「测试乙班」")
  const before = await runOp(ops["exams.get"], { class: "705", exam: exam.id }, actor)
  expect(before.data.rows[0]).toMatchObject({ current: false, student: { name: "样例甲" } })
  expect(before.data.stats[0]).toMatchObject({ count: 1, avg: 90 })
  expect((await runOp(ops["exams.list"], { class: "705" }, actor)).data[0].entered).toBe(1)
  expect((await runOp(ops["checks.get"], { check: check.id }, actor)).data.rows[0]).toMatchObject({
    current: false,
    result: { score: 60 },
  })
  expect((await runOp(ops["checks.sheet"], { class: "705" }, actor)).data.rows[0].values).toEqual(["60"])
  expect((await runOp(ops["checks.list"], { class: "705" }, actor)).data[0]).toMatchObject({
    stats: { failed: 1 },
    pending: 1,
  })
  expect((await runOp(ops["pending.list"], { class: "706" }, actor)).data).toEqual([])
  expect((await runOp(ops["pending.list"], { class: "705" }, actor)).data).toHaveLength(1)
  await expect(
    runOp(ops["checks.record"], { class: "706", check: check.id, results: [{ student: "样例甲", value: 100 }] }, actor),
  ).rejects.toThrow(/实际属于「测试甲班」/)
  await expect(
    runOp(ops["exams.record"], { class: "706", exam: exam.id, results: [{ student: "样例甲", value: 100 }] }, actor),
  ).rejects.toThrow(/实际属于「测试甲班」/)
  await expect(
    runOp(ops["checks.record"], { check: check.id, results: [{ student: "样例甲", value: 100 }] }, actor),
  ).rejects.toThrow(/找不到学生/)
  await expect(
    runOp(ops["exams.record"], { exam: exam.id, results: [{ student: "样例乙", value: 100 }] }, actor),
  ).rejects.toThrow(/找不到学生/)
  await runOp(ops.undo, { changesetId: moved.changesetId }, actor)
  expect((await runOp(ops["checks.get"], { check: check.id }, actor)).data.rows[0].current).toBe(true)
})

it("建检查补齐其余满分，错误名单不留场次，整场和自动积分一起撤销", async () => {
  const created = await runOp(ops["students.create"], { class: "705", name: "满分同学", studentNo: "0510" }, actor)
  const input = {
    class: "705",
    title: "默写一",
    requirePass: true,
    rest: "full",
    results: [{ student: "样例甲", value: "未过" }],
  }
  await expect(
    runOp(ops["checks.create"], { ...input, results: [{ student: "另班错名", value: 100 }] }, actor),
  ).rejects.toThrow(/另班错名/)
  expect((await runOp(ops["checks.list"], { class: "705" }, actor)).data.map((row) => row.title)).not.toContain(
    input.title,
  )
  await expect(runOp(ops["checks.create"], { ...input, kind: "recite" }, actor)).rejects.toThrow(/只适用于/)
  const check = await runOp(ops["checks.create"], input, actor)
  expect(check.data).toMatchObject({ written: 2, stats: { full: 1, failed: 1 } })
  expect((await runOp(ops["points.log"], { student: "满分同学", class: "705" }, actor)).data).toHaveLength(1)
  await runOp(ops.undo, { changesetId: check.changesetId }, actor)
  expect((await runOp(ops["points.log"], { student: "满分同学", class: "705" }, actor)).data).toHaveLength(0)
  await runOp(ops.undo, { changesetId: created.changesetId }, actor)
})

it("考试一次报齐错名与超分条目，批量积分逐人填写并一次撤销", async () => {
  const created = await runOp(ops["students.create"], { class: "705", name: "样例己", studentNo: "0511" }, actor)
  const args = { class: "705", title: "期中样例", subjects: [{ name: "数学", full: 120 }] }
  const over = [
    { student: "样例甲", value: 121 },
    { student: "样例己", value: 122 },
  ]
  await expect(runOp(ops["exams.create"], { ...args, results: over }, actor)).rejects.toThrow(
    /样例甲.*121.*\n.*样例己.*122/,
  )
  const saved = await runOp(
    ops["exams.create"],
    {
      ...args,
      results: [
        { student: "样例甲", value: 104 },
        { student: "0511", value: 95 },
      ],
    },
    actor,
  )
  expect(saved.data[0]).toMatchObject({ written: 2, stats: [{ count: 2, avg: 99.5 }] })
  await expect(
    runOp(
      ops["exams.record"],
      {
        class: "705",
        exam: saved.data[0].id,
        results: [
          { student: "样例甲某", value: 100 },
          { student: "样例己某", value: 100 },
        ],
      },
      actor,
    ),
  ).rejects.toThrow(/样例甲某.*样例甲.*\n.*样例己某.*样例己/)
  await expect(runOp(ops["exams.record"], { exam: saved.data[0].id, results: over }, actor)).rejects.toThrow(
    /121.*\n.*122/,
  )
  const entries = [
    { student: "样例甲", delta: -1, reason: "课堂讲话" },
    { student: "0511", delta: 2, reason: "帮助同学" },
  ]
  await expect(
    runOp(
      ops["points.add"],
      { class: "705", entries: [...entries, { student: "样例乙", delta: 1, reason: "值日" }] },
      actor,
    ),
  ).rejects.toThrow(/样例乙/)
  await expect(
    runOp(ops["points.add"], { class: "705", entries: [{ ...entries[0], delta: 0 }] }, actor),
  ).rejects.toMatchObject({ status: 400 })
  const points = await runOp(ops["points.add"], { class: "705", entries }, actor)
  expect(points.data).toMatchObject({ studentCount: 2, bonus: 2, deducted: 1, net: 1 })
  const log = await runOp(ops["points.log"], { class: "705" }, actor)
  expect(log.data).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ studentName: "样例甲", delta: -1, note: "课堂讲话" }),
      expect.objectContaining({ studentName: "样例己", delta: 2, note: "帮助同学" }),
    ]),
  )
  await runOp(ops.undo, { changesetId: points.changesetId }, actor)
  expect((await runOp(ops["points.log"], { class: "705" }, actor)).data).toHaveLength(0)
  await runOp(ops.undo, { changesetId: saved.changesetId }, actor)
  await runOp(ops.undo, { changesetId: created.changesetId }, actor)
})
