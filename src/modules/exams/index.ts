import { eq, inArray } from "drizzle-orm"
import { defineModule } from "@/server/core/module"
import { db } from "@/server/db"
import {
  AWARD_SOURCE,
  analyzeExam,
  awardProgress,
  createExam,
  deleteExam,
  examBrief,
  examProfile,
  getExam,
  listExams,
  recordScores,
  studentExamTrends,
  updateExam,
} from "./ops"
import { examAwards, examScores, exams } from "./schema"

// 「考试成绩」模块：单元检测、月考、期中期末的成绩录入和考后分析。

export const examsModule = defineModule({
  id: "exams",
  title: "考试成绩",
  description: "考试成绩录入（多科、不同满分）、考后分析（统计、进退步、临界生、同卷对比）、进步奖励加分。",
  ops: [
    listExams,
    studentExamTrends,
    getExam,
    createExam,
    updateExam,
    recordScores,
    deleteExam,
    analyzeExam,
    awardProgress,
  ],
  tables: [exams, examScores, examAwards],
  brief: examBrief,

  pointSources: [
    {
      sourceType: AWARD_SOURCE,
      triggers: { "exams.top_progress": "考试进步前列（在考试分析里点「进步奖励」后入账）" },
      describe: async (sourceIds) => {
        const rows = await db
          .select({ sourceId: examAwards.id, examId: exams.id, title: exams.title })
          .from(examAwards)
          .innerJoin(exams, eq(exams.id, examAwards.examId))
          .where(inArray(examAwards.id, sourceIds))
        return new Map(
          rows.map((row) => [row.sourceId, { label: row.title, href: `/exams/${row.examId}?tab=analysis` }]),
        )
      },
      awards: async (ctx, trigger, sourceIds) => {
        if (trigger !== "exams.top_progress") return []
        const rows = await ctx.db
          .select()
          .from(examAwards)
          .where(sourceIds ? inArray(examAwards.id, sourceIds) : undefined)
        return rows.map((r) => ({ sourceId: r.id, studentId: r.studentId }))
      },
    },
  ],
  autoRules: [{ name: "考试进步前列", delta: 2, autoTrigger: "exams.top_progress" }],

  profile: examProfile,
})
