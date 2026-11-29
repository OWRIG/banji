import { describe, expect, it } from "vitest"
import { buildClassSubjectSeries, evaluateStudentAttention, hasConsecutiveDecline, recentDeductions } from "./attention"

describe("需关注口径", () => {
  const now = new Date("2026-11-29T12:00:00.000Z")

  it("未命中任一条件时不标需关注", () => {
    const res = evaluateStudentAttention({
      pendingCount: 2,
      pointEvents: [
        { delta: -2, createdAt: "2026-11-28T08:00:00.000Z" },
        { delta: -5, createdAt: "2026-11-20T08:00:00.000Z" }, // 超过 7 天
        { delta: 3, createdAt: "2026-11-29T08:00:00.000Z" },
      ],
      subjectSeries: new Map([
        [
          "英语",
          [
            { score: 90, full: 100 },
            { score: 85, full: 100 },
          ],
        ], // 只有 2 次考试，不算连续 2 次下降
        [
          "数学",
          [
            { score: 90, full: 100 },
            { score: 80, full: 100 },
            { score: 80, full: 100 },
          ],
        ], // 持平不算下降
      ]),
      now,
    })
    expect(res.needsAttention).toBe(false)
    expect(res.reasons).toEqual([])
    expect(res.recentDeducted).toBe(2)
  })

  it("待过关积压 3 条及以上命中", () => {
    const res = evaluateStudentAttention({ pendingCount: 3, now })
    expect(res.needsAttention).toBe(true)
    expect(res.reasons).toEqual([{ kind: "pending_backlog", count: 3, label: "待过关积压 3 条" }])
  })

  it("7 天内扣分 3 分及以上命中，忽略加分与 7 天前扣分", () => {
    const events = [
      { delta: 5, createdAt: "2026-11-28T10:00:00.000Z" },
      { delta: -1, createdAt: "2026-11-28T10:00:00.000Z" },
      { delta: -2, createdAt: "2026-11-25T10:00:00.000Z" },
      { delta: -2, createdAt: "2026-11-21T10:00:00.000Z" }, // 8 天前
    ]
    expect(recentDeductions(events, 7, now)).toBe(3)
    const res = evaluateStudentAttention({ pendingCount: 0, pointEvents: events, now })
    expect(res.needsAttention).toBe(true)
    expect(res.reasons).toEqual([{ kind: "recent_deductions", deducted: 3, label: "近 7 天扣 3 分" }])
  })

  it("单科连续 2 次下降命中（按得分率比较且忽略总分）", () => {
    expect(
      hasConsecutiveDecline([
        { score: 96, full: 120 }, // 80%
        { score: 75, full: 100 }, // 75%
        { score: 84, full: 120 }, // 70%
      ]),
    ).toBe(true)

    const res = evaluateStudentAttention({
      pendingCount: 0,
      subjectSeries: new Map([
        [
          "总分",
          [
            { score: 500, full: 560 },
            { score: 480, full: 560 },
            { score: 450, full: 560 },
          ],
        ],
        [
          "数学",
          [
            { score: 110, full: 120 },
            { score: 102, full: 120 },
            { score: 95, full: 120 },
          ],
        ],
        [
          "语文",
          [
            { score: 90, full: 120 },
            { score: 95, full: 120 },
            { score: 92, full: 120 },
          ],
        ],
      ]),
      now,
    })
    expect(res.needsAttention).toBe(true)
    expect(res.decliningSubjects).toEqual(["数学"])
    expect(res.reasons).toEqual([{ kind: "exam_decline", subjects: ["数学"], label: "数学连续 2 次下降" }])
  })

  it("buildClassSubjectSeries 按日期正序聚合各科并规整学科名", () => {
    const map = buildClassSubjectSeries([
      {
        exam: { id: 3, date: "2026-11-20", subjects: [{ name: "数学", full: 120 }] },
        rows: [{ student: { id: 1 }, cells: { 数学: { score: 80 } } }],
      },
      {
        exam: { id: 1, date: "2026-10-10", subjects: [{ name: "数", full: 120 }] },
        rows: [{ student: { id: 1 }, cells: { 数: { score: 100 } } }],
      },
      {
        exam: { id: 2, date: "2026-11-01", subjects: [{ name: "数学", full: 120 }] },
        rows: [{ student: { id: 1 }, cells: { 数学: { score: 90 } } }],
      },
    ])
    const s1 = evaluateStudentAttention({ pendingCount: 0, subjectSeries: map.get(1), now })
    expect(s1.needsAttention).toBe(true)
    expect(s1.decliningSubjects).toEqual(["数学"])
  })
})
