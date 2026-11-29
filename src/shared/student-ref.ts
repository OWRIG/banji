// 学号优先，其次按姓名精确匹配。网页预览和操作层共用同一口径。
export function cleanName(name: string) {
  return name.replace(/[\s*＊]/g, "")
}

export function matchStudent<T extends { id: number; name: string; studentNo: string }>(
  pool: T[],
  ref: string | number,
) {
  if (typeof ref === "number") {
    const student = pool.find((candidate) => candidate.id === ref)
    return student ? { student } : { problem: `找不到编号为 ${ref} 的学生` }
  }
  const key = cleanName(ref)
  const byNo = pool.filter((p) => p.studentNo === key)
  const matches = byNo.length ? byNo : pool.filter((p) => cleanName(p.name) === key)
  if (matches.length === 1) return { student: matches[0] }
  if (matches.length > 1) {
    return {
      problem: `「${ref}」有重名：${matches.map((m) => `${m.name}（学号 ${m.studentNo}）`).join("、")}，请改用学号或内部编号`,
    }
  }
  const candidates = pool.filter((p) => cleanName(p.name).includes(key) || key.includes(cleanName(p.name)))
  return {
    problem: candidates.length
      ? `找不到「${ref}」，是不是：${candidates
          .slice(0, 5)
          .map((m) => `${m.name}（${m.studentNo}）`)
          .join("、")}？`
      : `找不到学生「${ref}」`,
  }
}
