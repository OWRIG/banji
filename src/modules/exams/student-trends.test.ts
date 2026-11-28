import { expect, it } from "vitest"
import { runOp } from "@/server/core/define"
import { initModules, ops } from "@/server/registry"
import { latestExamTrends } from "./shared"

it("按班批量读取各科最近成绩和百分点变化，与档案共用计算", async () => {
  const actor = { actor: "成绩走势测试" }
  await initModules()
  const roster = {
    classes: [
      {
        code: "705",
        name: "七5班",
        students: [
          { studentNo: "70501", name: "李明" },
          { studentNo: "70502", name: "王芳" },
        ],
      },
      { code: "706", name: "七6班", students: [{ studentNo: "70601", name: "赵丽" }] },
    ],
  }
  const { confirm } = await runOp(ops["roster.import"], roster, actor)
  await runOp(ops["roster.import"], { ...roster, confirm }, actor)
  const examInput = {
    class: "705",
    subjects: [
      { name: "英语", full: 100 },
      { name: "数学", full: 100 },
    ],
  }
  const {
    data: [first],
  } = await runOp(ops["exams.create"], { ...examInput, title: "第一次", date: "2026-11-10" }, actor)
  const {
    data: [second],
  } = await runOp(
    ops["exams.create"],
    {
      ...examInput,
      title: "第二次",
      date: "2026-11-17",
      subjects: [
        { name: "英", full: 100 },
        { name: "数", full: 120 },
      ],
    },
    actor,
  )
  const {
    data: [missed],
  } = await runOp(ops["exams.create"], { ...examInput, title: "缺考", date: "2026-11-24" }, actor)
  for (const [exam, english, math] of [
    [first.id, 90, 60],
    [second.id, 80, 96],
  ] as const) {
    await runOp(
      ops["exams.record"],
      {
        exam,
        results: [
          { student: "70501", subject: "英语", value: english },
          { student: "70501", subject: "数学", value: math },
        ],
      },
      actor,
    )
  }
  await runOp(
    ops["exams.record"],
    { exam: missed.id, results: [{ student: "70501", subject: "数学", value: "缺考" }] },
    actor,
  )
  const { data } = await runOp(ops["exams.studentTrends"], { class: "705" }, actor)
  const profile = await runOp(ops["students.profile"], { student: "70501" }, actor)
  expect(data[0]).toEqual({
    studentId: profile.data.student.id,
    ...latestExamTrends(profile.data.sections.exams?.history ?? []),
  })
  expect(data[0].latest).toMatchObject({ subject: "总分", score: 176, full: 220 })
  expect(data[0].latest?.change).toBeCloseTo(5)
  expect(data[0].subjects.find((s) => s.subject === "数学")?.change).toBeCloseTo(20)
  expect(data[0].subjects.find((s) => s.subject === "英语")?.change).toBeCloseTo(-10)
  expect(data[1]).toMatchObject({ latest: null, subjects: [] })
  expect(data).toHaveLength(2)
  await expect(runOp(ops["exams.studentTrends"], { class: "" }, actor)).rejects.toMatchObject({ status: 400 })
  await expect(runOp(ops["exams.studentTrends"], { class: "不存在" }, actor)).rejects.toMatchObject({ status: 404 })
})
