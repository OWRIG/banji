import { Link, useNavigate } from "@tanstack/react-router"
import { cn } from "cn"
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Plus,
  Trash2,
  TrendingUp,
} from "lucide-react"
import { type FormEvent, useMemo, useState } from "react"
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts"
import { type Mark, marks, resultText } from "@/modules/checks/shared"
import { subjectTimelines } from "@/modules/exams/shared"
import { type NoteKind, noteKinds } from "@/modules/notes/shared"
import { manualReason, PointEntryActions } from "@/modules/points/web"
import type { OpData } from "@/server/registry"
import { evaluateStudentAttention } from "@/shared/attention"
import { fmt } from "@/shared/format"
import { Delta, QueryState } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/web/components/ui/chart"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/web/components/ui/dialog"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/web/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/web/components/ui/sheet"
import { useClasses } from "@/web/lib/class"
import { useOp, useOpMutation } from "@/web/lib/ops"
import { readPreferredSubject } from "@/web/lib/subject-pref"
import { useWorkspace } from "@/web/lib/workspace-context"

type Profile = OpData<"students.profile">

const trendChartConfig = {
  rate: { label: "得分率", color: "var(--chart-1)" },
} satisfies ChartConfig

export function StudentDetails({ student, seatLabel }: { student: Profile["student"]; seatLabel?: string | null }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
      <span className="whitespace-nowrap">{student.className}</span>
      <span className="whitespace-nowrap tabular-nums">{student.studentNo}</span>
      <span className="whitespace-nowrap">{student.groupName ?? "未分组"}</span>
      {seatLabel && (
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
          <MapPin className="size-3" aria-hidden />
          {seatLabel}
        </span>
      )}
    </span>
  )
}

export function StudentProfilePanel({
  studentId,
  seatLabel,
  nav,
  compact = false,
  onOpenFull,
}: {
  studentId: number
  seatLabel?: string | null
  nav?: {
    index: number
    total: number
    onPrev: () => void
    onNext: () => void
  }
  compact?: boolean
  onOpenFull?: () => void
}) {
  const profile = useOp("students.profile", { student: studentId }, { enabled: studentId > 0 })
  return (
    <QueryState query={profile}>
      {(data) => (
        <ProfileContent
          key={data.student.id}
          profile={data}
          seatLabel={seatLabel}
          nav={nav}
          compact={compact}
          onOpenFull={onOpenFull}
        />
      )}
    </QueryState>
  )
}

function ProfileContent({
  profile,
  seatLabel,
  nav,
  compact,
  onOpenFull,
}: {
  profile: Profile
  seatLabel?: string | null
  nav?: { index: number; total: number; onPrev: () => void; onNext: () => void }
  compact?: boolean
  onOpenFull?: () => void
}) {
  const { student, sections } = profile
  const { openQuickPoints } = useWorkspace()
  const rulesQuery = useOp("rules.list", { includeDisabled: false })
  const addPoints = useOpMutation("points.add")
  const clearPending = useOpMutation("pending.clear")
  const addNote = useOpMutation("notes.add")
  const deleteNote = useOpMutation("notes.delete")

  const [noteKind, setNoteKind] = useState<NoteKind>("talk")
  const [noteText, setNoteText] = useState("")
  const [showAllPoints, setShowAllPoints] = useState(false)

  // 从考试 + 检查提取可选学科，默认使用上次偏好的学科或全部
  const examHistory = sections.exams?.history ?? []
  const checkHistory = sections.checks?.history ?? []
  const timelines = useMemo(() => subjectTimelines(examHistory), [examHistory])

  const availableSubjects = useMemo(() => {
    const set = new Set<string>()
    for (const key of timelines.keys()) set.add(key)
    for (const c of checkHistory) if (c.score != null) set.add(c.subject)
    return [...set]
  }, [timelines, checkHistory])

  const [selectedSubject, setSelectedSubject] = useState<string>(() => {
    const pref = readPreferredSubject(student.classCode)
    if (pref && availableSubjects.includes(pref)) return pref
    return availableSubjects[0] ?? ""
  })

  const activeSubject = availableSubjects.includes(selectedSubject) ? selectedSubject : (availableSubjects[0] ?? "")

  // 合并所选学科的考试与分数检查走势点
  const chartPoints = useMemo(() => {
    if (!activeSubject) return []
    const pts: { key: string; date: string; label: string; title: string; rate: number; detail: string }[] = []
    const examPts = timelines.get(activeSubject) ?? []
    for (const p of examPts) {
      pts.push({
        key: `exam-${p.examId}`,
        date: p.date ?? "",
        label: p.title.length > 7 ? `${p.title.slice(0, 7)}…` : p.title,
        title: p.title,
        rate: Math.round((p.score / p.full) * 1000) / 10,
        detail: `${fmt(p.score)} / ${fmt(p.full)} 分`,
      })
    }
    const scoredChecks = checkHistory
      .filter((c) => c.subject === activeSubject && c.score != null)
      .slice()
      .reverse()
    for (const c of scoredChecks) {
      pts.push({
        key: `check-${c.checkId}`,
        date: c.date ?? c.createdAt.slice(0, 10),
        label: c.title.length > 7 ? `${c.title.slice(0, 7)}…` : c.title,
        title: c.title,
        rate: Math.min(100, Math.round((c.score ?? 0) * 10) / 10),
        detail: `${fmt(c.score)} 分`,
      })
    }
    return pts.sort((a, b) => a.date.localeCompare(b.date)).slice(-10)
  }, [activeSubject, timelines, checkHistory])

  const manualRules = useMemo(
    () => (rulesQuery.data ?? []).filter((r) => !r.autoTrigger && r.enabled),
    [rulesQuery.data],
  )
  const quickPlus = manualRules.find((r) => r.delta > 0)
  const quickMinus = manualRules.find((r) => r.delta < 0)

  const pendingItems = sections.checks?.pending ?? []
  const points = sections.points
  const notes = sections.notes?.notes ?? []
  const attention = useMemo(
    () =>
      evaluateStudentAttention({
        pendingCount: pendingItems.length,
        pointEvents: points?.events,
        subjectSeries: timelines,
      }),
    [pendingItems.length, points?.events, timelines],
  )
  const latestExam = examHistory.findLast((h) => h.score != null)
  const prevExam = examHistory.slice(0, -1).findLast((h) => h.score != null)
  const rankDelta = latestExam?.rank != null && prevExam?.rank != null ? prevExam.rank - latestExam.rank : null

  async function handleAddNote(e: FormEvent) {
    e.preventDefault()
    if (!noteText.trim() || addNote.isPending) return
    await addNote.mutateAsync({ student: student.id, kind: noteKind, text: noteText.trim() })
    setNoteText("")
  }

  const monogram = student.name.slice(-2)

  return (
    <div className="space-y-4">
      {/* 顶部学生栏 */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <div
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-full border bg-muted/60 text-sm font-semibold text-foreground"
          >
            {monogram}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight">{student.name}</h2>
              <Badge variant="secondary" className="font-normal tabular-nums">
                {student.studentNo}
              </Badge>
              {student.groupName && (
                <Badge variant="outline" className="font-normal">
                  {student.groupName}
                </Badge>
              )}
              {!student.active && <Badge variant="destructive">已离班</Badge>}
            </div>
            <div className="mt-1">
              <StudentDetails student={student} seatLabel={seatLabel} />
            </div>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center gap-1.5">
          {nav && nav.total > 1 && (
            <div className="mr-1 inline-flex items-center rounded-md border bg-card text-xs tabular-nums">
              <button
                type="button"
                aria-label="上一位学生"
                disabled={nav.index <= 0}
                onClick={nav.onPrev}
                className="inline-flex h-8 items-center gap-0.5 px-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
              >
                <ChevronLeft className="size-3.5" />
                <span className="hidden xl:inline">上一位</span>
              </button>
              <span className="border-x px-2 text-muted-foreground">
                {nav.index + 1}/{nav.total}
              </span>
              <button
                type="button"
                aria-label="下一位学生"
                disabled={nav.index >= nav.total - 1}
                onClick={nav.onNext}
                className="inline-flex h-8 items-center gap-0.5 px-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
              >
                <span className="hidden xl:inline">下一位</span>
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          )}

          {quickPlus && (
            <Button
              size="sm"
              variant="outline"
              disabled={addPoints.isPending}
              onClick={() => addPoints.mutate({ class: student.classCode, students: [student.id], rule: quickPlus.id })}
              className="h-8 gap-1 px-2.5 text-xs"
            >
              <span className="font-medium text-success tabular-nums">+{quickPlus.delta}</span>
              <span className="max-w-16 truncate">{quickPlus.name}</span>
            </Button>
          )}
          {quickMinus && (
            <Button
              size="sm"
              variant="outline"
              disabled={addPoints.isPending}
              onClick={() =>
                addPoints.mutate({ class: student.classCode, students: [student.id], rule: quickMinus.id })
              }
              className="h-8 gap-1 px-2.5 text-xs"
            >
              <span className="font-medium text-destructive tabular-nums">{quickMinus.delta}</span>
              <span className="max-w-16 truncate">{quickMinus.name}</span>
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => openQuickPoints({ classCode: student.classCode, studentIds: [student.id] })}
            className="h-8 gap-1 px-2.5 text-xs"
          >
            <Plus className="size-3.5" />
            记分
          </Button>
          <EditStudentDialog student={student} />
          {onOpenFull && (
            <Button size="sm" variant="ghost" onClick={onOpenFull} className="h-8 gap-1 px-2 text-xs">
              <ExternalLink className="size-3.5" />
              进台账
            </Button>
          )}
        </div>
      </div>

      {/* 需关注命中理由 */}
      {attention.needsAttention && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/30 bg-warning/8 px-3.5 py-2.5 text-xs"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-warning">
            <AlertCircle className="size-3.5 shrink-0" aria-hidden />
            需关注
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {attention.reasons.map((reason) => (
              <Badge key={reason.kind} variant="warning" className="font-normal">
                {reason.label}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* 4 项关键概况 */}
      <div className={cn("grid gap-2.5", compact ? "grid-cols-2" : "grid-cols-2 xl:grid-cols-4")}>
        <div className="rounded-lg border bg-card px-3.5 py-2.5">
          <div className="text-xs text-muted-foreground">最近考试</div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-lg font-semibold">{latestExam?.score != null ? fmt(latestExam.score) : "—"}</span>
            {latestExam?.rank != null && (
              <span className="text-xs text-muted-foreground">班排第 {latestExam.rank}</span>
            )}
          </div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground" title={latestExam?.title}>
            {rankDelta != null && rankDelta !== 0 ? (
              <span className={rankDelta > 0 ? "text-success" : "text-destructive"}>
                较上次{rankDelta > 0 ? `升 ${rankDelta}` : `降 ${-rankDelta}`} 名
              </span>
            ) : (
              (latestExam?.title ?? "暂无考试记录")
            )}
          </div>
        </div>

        <div className="rounded-lg border bg-card px-3.5 py-2.5">
          <div className="text-xs text-muted-foreground">待过关项目</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">
            <span className={pendingItems.length > 0 ? "text-warning" : "text-foreground"}>
              {pendingItems.length} 项
            </span>
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {pendingItems.length > 0 ? "下方可直接销账" : "全部已过关"}
          </div>
        </div>

        <div className="rounded-lg border bg-card px-3.5 py-2.5">
          <div className="text-xs text-muted-foreground">累计积分</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{points ? <Delta n={points.net} /> : "—"}</div>
          <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {points ? `加 +${points.bonus} · 扣 ${points.minus}` : "暂无积分"}
          </div>
        </div>

        <div className="rounded-lg border bg-card px-3.5 py-2.5">
          <div className="text-xs text-muted-foreground">谈话与观察</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{notes.length} 条</div>
          <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {notes[0] ? `最近 ${notes[0].date}` : "暂无记录"}
          </div>
        </div>
      </div>

      {/* 学科成绩趋势 + 待过关 */}
      <div className="rounded-xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <TrendingUp className="size-4 text-muted-foreground" aria-hidden />
            学科成绩趋势与待过关
          </div>
          {availableSubjects.length > 1 && (
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="选择学科">
              {availableSubjects.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  role="tab"
                  aria-selected={activeSubject === sub}
                  onClick={() => setSelectedSubject(sub)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                    activeSubject === sub
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {sub}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={cn("grid gap-4", compact ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-[1.3fr_1fr]")}>
          {/* 成绩趋势图 */}
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
              <span>{activeSubject ? `${activeSubject} · 得分率走势（虚线为及格线 60%）` : "成绩走势"}</span>
              {chartPoints.length > 0 && <span className="tabular-nums">最近 {chartPoints.at(-1)?.detail}</span>}
            </div>
            {chartPoints.length > 0 ? (
              <ChartContainer
                config={trendChartConfig}
                className="aspect-auto h-40 w-full"
                aria-label={`${activeSubject}成绩趋势图`}
              >
                <AreaChart data={chartPoints} margin={{ top: 10, right: 12, bottom: 0, left: -12 }}>
                  <defs>
                    <linearGradient id={`trendFill-${student.id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--color-rate)" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="var(--color-rate)" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} fontSize={11} />
                  <YAxis
                    domain={[0, 100]}
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    tickFormatter={(v) => `${v}`}
                  />
                  <ReferenceLine y={60} stroke="var(--border)" strokeDasharray="4 4" />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(_label, payload) => {
                          const pt = payload?.[0]?.payload as (typeof chartPoints)[number] | undefined
                          return pt?.title
                        }}
                        formatter={(val, _name, item) => {
                          const pt = item.payload as (typeof chartPoints)[number] | undefined
                          return (
                            <span className="tabular-nums">
                              {fmt(Number(val))}%{pt ? `（${pt.detail}）` : ""}
                            </span>
                          )
                        }}
                      />
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="rate"
                    stroke="var(--color-rate)"
                    strokeWidth={2}
                    fill={`url(#trendFill-${student.id})`}
                    dot={{ r: 3.5, fill: "var(--card)", stroke: "var(--color-rate)", strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ChartContainer>
            ) : (
              <div className="flex h-36 items-center justify-center rounded-lg border border-dashed bg-muted/20 text-xs text-muted-foreground">
                暂无可绘制的成绩记录
              </div>
            )}
          </div>

          {/* 待过关清单（可直接销账） */}
          <div className="min-w-0 border-t pt-3 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">待过关清单（{pendingItems.length}）</span>
              {pendingItems.length > 1 && (
                <button
                  type="button"
                  disabled={clearPending.isPending}
                  onClick={() => clearPending.mutate({ resultIds: pendingItems.map((p) => p.resultId) })}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  全部已过关
                </button>
              )}
            </div>
            {pendingItems.length === 0 ? (
              <div className="flex h-32 items-center justify-center rounded-lg bg-muted/25 px-3 text-center text-xs text-muted-foreground">
                当前无待过关项目，保持良好节奏。
              </div>
            ) : (
              <ul className="space-y-2">
                {pendingItems.map((item) => (
                  <li
                    key={item.resultId}
                    className="flex items-center justify-between gap-2 rounded-lg border bg-background px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                          {item.subject}
                        </Badge>
                        <Link
                          to="/checks/$id"
                          params={{ id: String(item.checkId) }}
                          className="truncate font-medium underline-offset-4 hover:underline"
                        >
                          {item.title}
                        </Link>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-muted-foreground tabular-nums">
                        <span className="font-medium text-warning">
                          {item.score != null
                            ? `${fmt(item.score)} 分`
                            : (marks[item.mark as Mark] ?? resultText(item))}
                        </span>
                        {item.date && <span>{item.date.slice(5)}</span>}
                      </div>
                    </div>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={clearPending.isPending}
                      onClick={() => clearPending.mutate({ resultIds: [item.resultId] })}
                      className="h-7 shrink-0 gap-1 px-2 text-xs"
                    >
                      <Check className="size-3" />
                      已过关
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* 底部两栏：积分流水 + 谈话/家访/观察 */}
      <div className={cn("grid gap-4", compact ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-2")}>
        {/* 积分流水 */}
        {points && (
          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">积分流水</h3>
              <span className="text-xs text-muted-foreground">自动规则不可手删</span>
            </div>
            {points.events.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">还没有积分记录。</p>
            ) : (
              <>
                <ul className="divide-y text-sm">
                  {(showAllPoints ? points.events : points.events.slice(0, 8)).map((ev) => (
                    <li key={ev.id} className="flex items-center gap-2.5 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium text-foreground">
                            {ev.sourceType ? ev.ruleName : manualReason(ev)}
                          </span>
                          <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal">
                            {ev.sourceType ? "自动" : "手动"}
                          </Badge>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                          <span>
                            {new Date(ev.createdAt).toLocaleString("zh-CN", {
                              month: "2-digit",
                              day: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                              hour12: false,
                            })}
                          </span>
                          {ev.source?.href ? (
                            <a href={ev.source.href} className="truncate underline-offset-4 hover:underline">
                              {ev.source.label}
                            </a>
                          ) : ev.source ? (
                            <span className="truncate">{ev.source.label}</span>
                          ) : null}
                        </div>
                      </div>
                      <Delta n={ev.delta} className="shrink-0 font-semibold" />
                      {!ev.sourceType && <PointEntryActions entry={ev} />}
                    </li>
                  ))}
                </ul>
                {points.events.length > 8 && (
                  <Button
                    size="xs"
                    variant="ghost"
                    className="mt-2 w-full text-xs text-muted-foreground"
                    onClick={() => setShowAllPoints((v) => !v)}
                  >
                    {showAllPoints ? "收起" : `展开全部 ${points.events.length} 条`}
                  </Button>
                )}
              </>
            )}
          </div>
        )}

        {/* 谈话 / 家访 / 观察记录 */}
        {sections.notes && (
          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <MessageSquarePlus className="size-4 text-muted-foreground" aria-hidden />
                谈话 / 家访 / 观察记录
              </h3>
            </div>
            <form onSubmit={handleAddNote} className="no-print mb-3 flex items-center gap-1.5">
              <Select value={noteKind} onValueChange={(v) => setNoteKind(v as NoteKind)}>
                <SelectTrigger aria-label="记录类型" className="h-8 w-20 shrink-0 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {(Object.keys(noteKinds) as NoteKind[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {noteKinds[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="记录谈话要点、课堂状态…"
                aria-label="记录内容"
                className="h-8 flex-1 text-xs"
              />
              <Button
                type="submit"
                size="sm"
                disabled={!noteText.trim() || addNote.isPending}
                className="h-8 px-3 text-xs"
              >
                记录
              </Button>
            </form>
            {notes.length === 0 ? (
              <p className="py-5 text-center text-xs text-muted-foreground">暂无记录，在上方输入要点即可保存。</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-lg border bg-background px-3 py-2.5">
                    <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal">
                        {noteKinds[n.kind as NoteKind] ?? n.kind}
                      </Badge>
                      <span className="tabular-nums">{n.date}</span>
                      <button
                        type="button"
                        aria-label="删除记录"
                        disabled={deleteNote.isPending}
                        onClick={() => deleteNote.mutate({ id: n.id })}
                        className="no-print ml-auto rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-foreground">
                      {n.text}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function EditStudentDialog({ student }: { student: Profile["student"] }) {
  const [open, setOpen] = useState(false)
  const classes = useClasses()
  const update = useOpMutation("students.update")
  const [name, setName] = useState(student.name)
  const [studentNo, setStudentNo] = useState(student.studentNo)
  const [toClass, setToClass] = useState(student.classCode)
  const [group, setGroup] = useState(student.groupName ?? "__none__")

  const targetClass = classes.data?.find((c) => c.code === toClass)
  const targetGroups = targetClass?.groups ?? []

  function handleOpen(next: boolean) {
    if (next) {
      setName(student.name)
      setStudentNo(student.studentNo)
      setToClass(student.classCode)
      setGroup(student.groupName ?? "__none__")
    }
    setOpen(next)
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || !studentNo.trim() || update.isPending) return
    const transferred = toClass !== student.classCode
    update.mutate(
      {
        student: student.id,
        class: student.classCode,
        name: name.trim() !== student.name ? name.trim() : undefined,
        studentNo: studentNo.trim() !== student.studentNo ? studentNo.trim() : undefined,
        toClass: transferred ? toClass : undefined,
        group: group === "__none__" ? null : group,
      },
      { onSuccess: () => setOpen(false) },
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" aria-label="编辑学生名册" className="h-8 px-2 text-xs text-muted-foreground">
          <Pencil className="size-3.5" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>修改学生名册</DialogTitle>
          <DialogDescription>可修改姓名、学号、分组，或办理转班；原有成绩和检查记录会自动保留。</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="edit-stu-name">姓名</FieldLabel>
              <Input id="edit-stu-name" value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="edit-stu-no">学号</FieldLabel>
              <Input
                id="edit-stu-no"
                value={studentNo}
                onChange={(e) => setStudentNo(e.target.value)}
                className="tabular-nums"
                required
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="edit-stu-class">所在班级</FieldLabel>
              <Select
                value={toClass}
                onValueChange={(v) => {
                  setToClass(v)
                  setGroup("__none__")
                }}
              >
                <SelectTrigger id="edit-stu-class">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {(classes.data ?? []).map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="edit-stu-group">分组</FieldLabel>
              <Select value={group} onValueChange={setGroup}>
                <SelectTrigger id="edit-stu-group">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="__none__">未分组</SelectItem>
                  {targetGroups.map((g) => (
                    <SelectItem key={g.id} value={g.name}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <DialogFooter className="justify-between sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={update.isPending}
              onClick={() =>
                update.mutate(
                  { student: student.id, class: student.classCode, active: !student.active },
                  { onSuccess: () => setOpen(false) },
                )
              }
            >
              {student.active ? "标记离班" : "恢复在册"}
            </Button>
            <div className="flex gap-2">
              <DialogClose asChild>
                <Button type="button" variant="outline" size="sm">
                  取消
                </Button>
              </DialogClose>
              <Button type="submit" size="sm" disabled={update.isPending}>
                保存
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function StudentProfileSheet({
  selected,
  close,
  restoreFocus,
}: {
  selected: { id: number; name: string } | null
  close: () => void
  restoreFocus?: () => void
}) {
  const navigate = useNavigate()
  const profile = useOp("students.profile", { student: selected?.id ?? 0 }, { enabled: selected !== null })

  return (
    <Sheet open={selected !== null} onOpenChange={(open) => !open && close()}>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-full sm:data-[side=right]:max-w-2xl"
        onCloseAutoFocus={(event) => {
          if (restoreFocus) {
            event.preventDefault()
            restoreFocus()
          }
        }}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{selected?.name ?? "学生档案"}</SheetTitle>
          <SheetDescription>查看学生成绩趋势、待过关清单、积分流水与谈话记录。</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pt-5 sm:p-5 sm:pr-12">
          {selected && (
            <StudentProfilePanel
              studentId={selected.id}
              compact
              onOpenFull={
                profile.data
                  ? () => {
                      const code = profile.data.student.classCode
                      const id = profile.data.student.id
                      close()
                      void navigate({
                        to: "/classes/$code",
                        params: { code },
                        search: { tab: "roster", student: id },
                      })
                    }
                  : undefined
              }
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
