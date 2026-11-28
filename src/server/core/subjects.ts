import { z } from "zod"

export { DEFAULT_SUBJECT, normalizeSubject, schoolSubjects } from "@/shared/subjects"

export const subjectRef = z
  .string()
  .trim()
  .min(1, "请填写学科")
  .describe("学科名，例如语文、数学、英语。支持常见简称（英、English 都指英语）和自定义学科。")
