import { normalizeSubject } from "./subjects"

// 「需关注」学生判断口径（docs/homeroom-redesign.md 第 8 节），名单与档案共用。
// 满足以下任一条件即标为需关注：
// 1. 单科连续 2 次下降（该科至少 3 次有分数的考试，最近两次得分率连续下降）
// 2. 待过关积压 3 条及以上
// 3. 7 天内累计扣分 3 分及以上

export const ATTENTION_DECLINE_STREAK = 2
export const ATTENTION_PENDING_MIN = 3
export const ATTENTION_MINUS_DAYS = 7
export const ATTENTION_MINUS_MIN = 3

const TOTAL_SUBJECT = "总分"
const DAY_MS = 24 * 60 * 60 * 1000
const RATE_EPS = 1e-9

export type SubjectScorePoint = {
  score: number
  full: number
}

export type PointEventLike = {
  delta: number
  createdAt: string
}

export type AttentionReason =
  | { kind: "exam_decline"; subjects: string[]; label: string }
  | { kind: "pending_backlog"; count: number; label: string }
  | { kind: "recent_deductions"; deducted: number; label: string }

export type StudentAttention = {
  needsAttention: boolean
  reasons: AttentionReason[]
  decliningSubjects: string[]
  pendingCount: number
  recentDeducted: number
}

/** 判断某科按时间正序排列的得分序列末尾是否连续下降 streak 次（按得分率比较） */
export function hasConsecutiveDecline(
  points: readonly SubjectScorePoint[],
  streak = ATTENTION_DECLINE_STREAK,
): boolean {
  const valid = points.filter((p) => p.full > 0 && Number.isFinite(p.score))
  if (valid.length < streak + 1) return false
  const tail = valid.slice(-(streak + 1))
  for (let i = 1; i < tail.length; i++) {
    const prevRate = tail[i - 1].score / tail[i - 1].full
    const currRate = tail[i].score / tail[i].full
    if (!(currRate < prevRate - RATE_EPS)) return false
  }
  return true
}

/** 计算最近 days 天内累计扣分绝对值（只计 delta < 0 的记录） */
export function recentDeductions(
  events: readonly PointEventLike[],
  days = ATTENTION_MINUS_DAYS,
  now: Date = new Date(),
): number {
  const cutoff = now.getTime() - days * DAY_MS
  let deducted = 0
  for (const ev of events) {
    if (ev.delta >= 0) continue
    const ts = Date.parse(ev.createdAt)
    if (!Number.isNaN(ts) && ts >= cutoff) {
      deducted += -ev.delta
    }
  }
  return deducted
}

/** 评估单个学生是否「需关注」及命中的具体理由 */
export function evaluateStudentAttention(input: {
  pendingCount: number
  pointEvents?: readonly PointEventLike[]
  subjectSeries?: Iterable<[string, readonly SubjectScorePoint[]]>
  now?: Date
}): StudentAttention {
  const pendingCount = Math.max(0, input.pendingCount)
  const decliningSubjects: string[] = []
  if (input.subjectSeries) {
    for (const [subject, points] of input.subjectSeries) {
      if (subject === TOTAL_SUBJECT) continue
      if (hasConsecutiveDecline(points, ATTENTION_DECLINE_STREAK)) {
        decliningSubjects.push(subject)
      }
    }
  }

  const recentDeducted = input.pointEvents ? recentDeductions(input.pointEvents, ATTENTION_MINUS_DAYS, input.now) : 0

  const reasons: AttentionReason[] = []
  if (decliningSubjects.length > 0) {
    reasons.push({
      kind: "exam_decline",
      subjects: decliningSubjects,
      label: `${decliningSubjects.join("、")}连续 ${ATTENTION_DECLINE_STREAK} 次下降`,
    })
  }
  if (pendingCount >= ATTENTION_PENDING_MIN) {
    reasons.push({
      kind: "pending_backlog",
      count: pendingCount,
      label: `待过关积压 ${pendingCount} 条`,
    })
  }
  if (recentDeducted >= ATTENTION_MINUS_MIN) {
    reasons.push({
      kind: "recent_deductions",
      deducted: recentDeducted,
      label: `近 ${ATTENTION_MINUS_DAYS} 天扣 ${recentDeducted} 分`,
    })
  }

  return {
    needsAttention: reasons.length > 0,
    reasons,
    decliningSubjects,
    pendingCount,
    recentDeducted,
  }
}

export type ExamSnapshot = {
  exam: {
    id: number
    date: string | null
    subjects: readonly { name: string; full: number }[]
  }
  rows: readonly {
    student: { id: number }
    cells: Record<string, { score: number | null }>
  }[]
}

/** 从多场考试矩阵汇总全班每个学生各单科的得分时间序列（与 subjectTimelines 同口径） */
export function buildClassSubjectSeries(exams: readonly ExamSnapshot[]): Map<number, Map<string, SubjectScorePoint[]>> {
  const sorted = [...exams].sort((a, b) => {
    const da = a.exam.date ?? ""
    const db = b.exam.date ?? ""
    if (da !== db) return da.localeCompare(db)
    return a.exam.id - b.exam.id
  })

  const byStudent = new Map<number, Map<string, SubjectScorePoint[]>>()
  for (const snap of sorted) {
    const subs = snap.exam.subjects
    for (const row of snap.rows) {
      for (const sub of subs) {
        const cell = row.cells[sub.name]
        if (!cell || cell.score == null) continue
        const normalized = normalizeSubject(sub.name)
        const key = subs.filter((s) => normalizeSubject(s.name) === normalized).length > 1 ? sub.name : normalized
        let studentMap = byStudent.get(row.student.id)
        if (!studentMap) {
          studentMap = new Map()
          byStudent.set(row.student.id, studentMap)
        }
        let series = studentMap.get(key)
        if (!series) {
          series = []
          studentMap.set(key, series)
        }
        series.push({ score: cell.score, full: sub.full })
      }
    }
  }
  return byStudent
}
