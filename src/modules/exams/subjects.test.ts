import { eq } from "drizzle-orm"
import { beforeAll, expect, it } from "vitest"
import { runOp } from "@/server/core/define"
import { db } from "@/server/db"
import { initModules, ops } from "@/server/registry"
import { examScores, exams } from "./schema"

const as = { actor: "test" }

beforeAll(async () => {
  await initModules()
  const roster = {
    classes: [
      { code: "705", name: "七5班", students: [{ studentNo: "70501", name: "李明" }] },
      { code: "706", name: "七6班", students: [{ studentNo: "70601", name: "王芳" }] },
    ],
  }
  const { confirm } = await runOp(ops["roster.import"], roster, as)
  await runOp(ops["roster.import"], { ...roster, confirm }, as)
})

it("考试的新科目规整名称，成绩和班级摘要都可按别名查找", async () => {
  const created = await runOp(
    ops["exams.create"],
    {
      class: ["705", "706"],
      title: "同卷考试",
      subjects: [
        { name: "English", full: 100 },
        { name: "数", full: 120 },
        { name: "STEM 设计", full: 20, inTotal: false },
      ],
    },
    as,
  )
  const [first] = created.data
  expect(first.subjects.map((s) => s.name)).toEqual(["英语", "数学", "STEM 设计"])
  expect(created.data.every((e) => e.paperGroup === "同卷考试")).toBe(true)
  await expect(
    runOp(
      ops["exams.create"],
      {
        class: "705",
        title: "重复",
        subjects: [{ name: "英语" }, { name: "English" }],
      },
      as,
    ),
  ).rejects.toThrow(/科目名称重复/)
  const updated = await runOp(
    ops["exams.update"],
    {
      exam: first.id,
      subjects: [...first.subjects, { name: "道法", full: 80 }],
    },
    as,
  )
  expect(updated.data?.subjects.at(-1)?.name).toBe("道德与法治")
  await runOp(ops.undo, { changesetId: updated.changesetId ?? undefined }, as)
  await runOp(ops["exams.record"], { exam: first.id, results: [{ student: "70501", subject: "Math", value: 84 }] }, as)
  const summary = await runOp(ops["brief.today"], { subject: "数" }, as)
  expect(summary.data.byClass[0].sections.exams?.latestBySubject).toMatchObject([
    { id: first.id, subject: "数学", full: 120, avg: 84, passRate: 1 },
  ])
  expect(summary.data.byClass[1].sections.exams?.latestBySubject[0].avg).toBeNull()
  expect(summary.data.byClass[0].sections.exams?.recent[0].subjects).toEqual(["数学"])
})

it("有旧科目名的考试可以继续录入和改满分，原成绩关联保持", async () => {
  const created = await runOp(ops["exams.create"], { class: "705", title: "旧考试" }, as)
  const [exam] = created.data
  expect(exam.subjects).toEqual([{ name: "英语", full: 100, inTotal: true }])
  // 模拟升级前保存的科目名和成绩键。
  await db
    .update(exams)
    .set({ subjects: [{ name: "English", full: 100, inTotal: true }] })
    .where(eq(exams.id, exam.id))
  await runOp(
    ops["exams.record"],
    { exam: exam.id, results: [{ student: "70501", subject: "English", value: 90 }] },
    as,
  )
  const updated = await runOp(ops["exams.update"], { exam: exam.id, subjects: [{ name: "英语", full: 110 }] }, as)
  expect(updated.data?.subjects).toEqual([{ name: "English", full: 110, inTotal: true }])
  await runOp(ops["exams.record"], { exam: exam.id, results: [{ student: "70501", subject: "英", value: 95 }] }, as)
  const scores = await db.select().from(examScores).where(eq(examScores.examId, exam.id))
  expect(scores).toMatchObject([{ subject: "English", score: 95 }])
})
