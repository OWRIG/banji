import { and, eq } from "drizzle-orm"
import { db } from "@/server/db"
import { classes, students } from "@/server/db/schema"
import { matchStudent } from "@/shared/student-ref"
import { OpError } from "./define"

export { cleanName } from "@/shared/student-ref"

// 把"人话"指代解析成数据库记录（班级、学生是所有模块共用的）。agent 和 CLI 习惯用姓名、班级代号，网页用内部编号。
// 原则：对不上或有歧义时直接报错并列出候选，绝不猜。

export type ClassRow = typeof classes.$inferSelect
export type StudentRow = typeof students.$inferSelect

export async function resolveClass(ref: string | number): Promise<ClassRow> {
  const all = await db.select().from(classes)
  let found: ClassRow | undefined
  if (typeof ref === "number") found = all.find((c) => c.id === ref)
  else {
    const key = ref.trim()
    found = all.find((c) => c.code === key || c.name === key)
    const near = all.filter((c) => c.name.includes(key))
    if (!found && near.length === 1) found = near[0]
  }
  if (!found) {
    const list = all.map((c) => `${c.code}（${c.name}）`).join("、") || "还没有班级"
    throw new OpError(404, `找不到班级「${ref}」。现有班级：${list}`)
  }
  return found
}

export async function resolveOptionalClass(ref: string | number | undefined) {
  return ref == null ? undefined : resolveClass(ref)
}

/**
 * 解析一批学生。所有对不上的一次性报出来，方便 agent 一次改正。
 * 字符串先按学号精确匹配，再按姓名（去掉 * 号和空格）精确匹配；限定了班级就只在该班找。
 */
export async function resolveStudentRefs(
  refs: (string | number)[],
  classId?: number,
  options: { includeInactive?: boolean; missingStatus?: 404 | 409 } = {},
): Promise<StudentRow[]> {
  const pool = await db
    .select()
    .from(students)
    .where(
      and(
        classId === undefined ? undefined : eq(students.classId, classId),
        options.includeInactive ? undefined : eq(students.active, true),
      ),
    )
  const problems: string[] = []
  const out: StudentRow[] = []
  for (const ref of refs) {
    const match = matchStudent(pool, ref)
    if (match.student) out.push(match.student)
    else problems.push(match.problem)
  }
  if (problems.length) {
    const scope = classId === undefined ? "" : `在「${(await resolveClass(classId)).name}」的名册中：\n`
    throw new OpError(options.missingStatus ?? 409, scope + problems.join("\n"), { problems })
  }
  return out
}

export async function resolveStudents(refs: (string | number)[], classId?: number) {
  const out = await resolveStudentRefs(refs, classId)
  // 去重，保持顺序
  return out.filter((s, i) => out.findIndex((x) => x.id === s.id) === i)
}

export async function resolveStudent(ref: string | number, classId?: number) {
  const [s] = await resolveStudents([ref], classId)
  return s
}
