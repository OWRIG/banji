import { cn } from "cn"
import { LayoutGrid, List } from "lucide-react"
import { type CSSProperties, useRef, useState } from "react"
import type { OpData } from "@/server/registry"
import { fmt } from "@/shared/format"
import { Picker, QueryState, SectionCard } from "@/web/components/common"
import { StudentProfileSheet } from "@/web/components/student-profile"
import { Button } from "@/web/components/ui/button"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/web/components/ui/toggle-group"
import { useOp, useOpMutation } from "@/web/lib/ops"
import { inLayout, MAX_SEAT_AXIS, type Position, type SeatLayout, seatKey, swapSeats } from "./shared"

const views = [
  { id: "overview", label: "概况" },
  { id: "pending", label: "待过关", module: "checks" },
  { id: "points", label: "积分" },
  { id: "scores", label: "成绩", module: "exams" },
] as const

type View = (typeof views)[number]["id"]
type LayoutMode = "grid" | "rows"
type Student = OpData<"students.list">["rows"][number]
type StudentTrend = OpData<"exams.studentTrends">[number]
type Trend = StudentTrend["latest"]
type PickedSeat = Position | { studentId: number }

export function SeatBoard({ classCode }: { classCode: string }) {
  const stored = useOp("seats.get", { class: classCode })
  const roster = useOp("students.list", { class: classCode })
  const { data: modules } = useOp("modules.list", {})
  const checksEnabled = modules?.some((m) => m.id === "checks" && m.enabled) ?? false
  const examsEnabled = modules?.some((m) => m.id === "exams" && m.enabled) ?? false
  const weeklyPoints = useOp("points.leaderboard", { class: classCode, period: "week" })
  const scores = useOp("exams.studentTrends", { class: classCode }, { enabled: examsEnabled })
  const save = useOpMutation("seats.set")
  const [view, setView] = useState<View>("overview")
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("grid")
  const [preferredSubject, setSubject] = useState("")
  const [draft, setDraft] = useState<SeatLayout | null>(null)
  const [picked, setPicked] = useState<PickedSeat | null>(null)
  const [selected, setSelected] = useState<Student | null>(null)
  const dragSource = useRef<Position | null>(null)
  const returnFocus = useRef<HTMLButtonElement | null>(null)

  const available = views.filter((v) => !("module" in v) || (v.module === "checks" ? checksEnabled : examsEnabled))
  const currentView = available.some((v) => v.id === view) ? view : "overview"
  const subjects = [...new Set((scores.data ?? []).flatMap((record) => record.subjects.map((s) => s.subject)))]
  const subject = subjects.includes(preferredSubject) ? preferredSubject : subjects[0]
  const trendById = new Map(scores.data?.map((item) => [item.studentId, item]))
  const pointsById = new Map(weeklyPoints.data?.rows.map((item) => [item.studentId, item.net]))

  function resize(axis: "rows" | "cols", size: number) {
    if (!Number.isInteger(size) || size < 1 || size > MAX_SEAT_AXIS) return
    setDraft((prev) => {
      if (!prev) return prev
      const layout = { ...prev, [axis]: size }
      return { ...layout, cells: layout.cells.filter((cell) => inLayout(cell, layout)) }
    })
    setPicked(null)
  }

  function exchange(from: Position, to: Position) {
    if (seatKey(from) === seatKey(to)) return
    setDraft((prev) => prev && { ...prev, cells: swapSeats(prev.cells, from, to) })
    setPicked(null)
  }

  function choose(position: Position, occupied: boolean) {
    if (!picked) {
      if (occupied) setPicked(position)
    } else if ("studentId" in picked) {
      setDraft(
        (prev) =>
          prev && {
            ...prev,
            cells: [
              ...prev.cells.filter((c) => seatKey(c) !== seatKey(position)),
              { ...position, studentId: picked.studentId },
            ],
          },
      )
      setPicked(null)
    } else if (seatKey(position) === seatKey(picked)) {
      setPicked(null)
    } else {
      exchange(picked, position)
    }
  }

  function finishEditing() {
    setPicked(null)
    setDraft(null)
  }

  function startEditing(layout: SeatLayout) {
    setLayoutMode("grid")
    setDraft(layout)
  }

  return (
    <QueryState query={stored}>
      {(data) => (
        <QueryState query={roster}>
          {({ rows: students }) => {
            const layout = draft ?? data.layout
            const seatStudents = new Map(layout.cells.map((c) => [seatKey(c), c.studentId]))
            const studentsById = new Map(students.map((s) => [s.id, s]))
            const seated = new Set(layout.cells.map((c) => c.studentId))
            const unseated = draft ? students.filter((s) => !seated.has(s.id)) : data.unseated
            const showRows = !draft && layoutMode === "rows"
            return (
              <div className="grid min-w-0 gap-4">
                <SectionCard
                  title="座位看板"
                  description={
                    draft
                      ? "拖动座位，或先选学生再点目标座位。缩减行列后，移出的学生会列在未排座区。"
                      : data.automatic
                        ? "当前为自动排座，点「调整座位」可拖动或点选调整；只标出有待过关、积分变化或成绩预警的学生。"
                        : "点学生查看近况与成绩走势；概况视角只标出需要关注的变化。"
                  }
                  actions={
                    draft ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="outline" size="sm" disabled={save.isPending} onClick={finishEditing}>
                          取消
                        </Button>
                        <Button
                          size="sm"
                          disabled={save.isPending}
                          onClick={() => save.mutate({ class: classCode, ...draft }, { onSuccess: finishEditing })}
                        >
                          保存座位
                        </Button>
                      </div>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => startEditing(data.layout)}>
                        调整座位
                      </Button>
                    )
                  }
                >
                  {draft ? (
                    <div className="no-print mb-4 flex flex-wrap items-end gap-3">
                      <Field className="w-20 gap-1.5">
                        <FieldLabel htmlFor="seat-rows">排数</FieldLabel>
                        <Input
                          id="seat-rows"
                          type="number"
                          min={1}
                          max={MAX_SEAT_AXIS}
                          value={draft.rows}
                          className="tabular-nums"
                          onChange={(e) => resize("rows", e.currentTarget.valueAsNumber)}
                        />
                      </Field>
                      <Field className="w-20 gap-1.5">
                        <FieldLabel htmlFor="seat-cols">列数</FieldLabel>
                        <Input
                          id="seat-cols"
                          type="number"
                          min={1}
                          max={MAX_SEAT_AXIS}
                          value={draft.cols}
                          className="tabular-nums"
                          onChange={(e) => resize("cols", e.currentTarget.valueAsNumber)}
                        />
                      </Field>
                      <Field className="w-auto gap-1.5">
                        <FieldLabel htmlFor="seat-podium">讲台位置</FieldLabel>
                        <Picker
                          id="seat-podium"
                          label="讲台"
                          value={draft.podium}
                          options={[
                            { value: "front", label: "前面" },
                            { value: "back", label: "后面" },
                          ]}
                          onChange={(value) => {
                            if (value === "front" || value === "back") setDraft({ ...draft, podium: value })
                          }}
                        />
                      </Field>
                    </div>
                  ) : (
                    <div className="no-print mb-4 flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <ToggleGroup
                          type="single"
                          aria-label="座位视角"
                          value={currentView}
                          onValueChange={(value) => {
                            const next = available.find((v) => v.id === value)
                            if (next) setView(next.id)
                          }}
                          variant="outline"
                          spacing={0}
                        >
                          {available.map((v) => (
                            <ToggleGroupItem
                              key={v.id}
                              value={v.id}
                              className="px-3 whitespace-nowrap max-md:min-h-10 data-on:bg-accent data-on:font-medium data-on:text-foreground"
                            >
                              {v.label}
                            </ToggleGroupItem>
                          ))}
                        </ToggleGroup>
                        {currentView === "scores" && subject && (
                          <Picker
                            label="看板学科"
                            value={`subject:${subject}`}
                            options={subjects.map((name) => ({ value: `subject:${name}`, label: name }))}
                            onChange={(value) => setSubject(value.slice("subject:".length))}
                          />
                        )}
                      </div>
                      <ToggleGroup
                        type="single"
                        aria-label="显示方式"
                        value={layoutMode}
                        onValueChange={(value) => {
                          if (value === "grid" || value === "rows") setLayoutMode(value)
                        }}
                        variant="outline"
                        spacing={0}
                      >
                        <ToggleGroupItem
                          value="grid"
                          className="gap-1.5 px-2.5 whitespace-nowrap max-md:min-h-10 data-on:bg-accent data-on:font-medium data-on:text-foreground"
                        >
                          <LayoutGrid className="size-3.5" aria-hidden />
                          <span>座位图</span>
                        </ToggleGroupItem>
                        <ToggleGroupItem
                          value="rows"
                          className="gap-1.5 px-2.5 whitespace-nowrap max-md:min-h-10 data-on:bg-accent data-on:font-medium data-on:text-foreground"
                        >
                          <List className="size-3.5" aria-hidden />
                          <span>按排列表</span>
                        </ToggleGroupItem>
                      </ToggleGroup>
                    </div>
                  )}
                  {(weeklyPoints.isError || scores.isError) && (
                    <p className="mb-2 text-xs text-destructive">部分学生指标暂时无法读取。</p>
                  )}
                  {!showRows && layout.cols > 4 && (
                    <p className="no-print mb-2 text-xs text-muted-foreground sm:hidden">
                      共 {layout.cols} 列，可左右滑动查看，或切换到「按排列表」。
                    </p>
                  )}
                  {layout.podium === "front" && <Podium position="front" className="mb-3" />}
                  {showRows ? (
                    <div className="space-y-2.5">
                      {Array.from({ length: layout.rows }, (_, rowIdx) => {
                        const row = rowIdx + 1
                        const isNearPodium =
                          (layout.podium === "front" && row === 1) || (layout.podium === "back" && row === layout.rows)
                        const seatsInRow = Array.from({ length: layout.cols }, (_, colIdx) => {
                          const position = { row, col: colIdx + 1 }
                          const key = seatKey(position)
                          const student = studentsById.get(seatStudents.get(key) ?? 0)
                          return { position, key, student }
                        }).filter((item) => item.student)
                        return (
                          <div key={row} className="overflow-hidden rounded-lg border bg-card">
                            <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
                              <span className="font-medium text-foreground">第 {row} 排</span>
                              {isNearPodium && <span>靠讲台</span>}
                            </div>
                            {seatsInRow.length === 0 ? (
                              <p className="px-3 py-2 text-xs text-muted-foreground">本排暂无学生</p>
                            ) : (
                              <div className="grid divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
                                {seatsInRow.map(({ position, key, student }) => {
                                  if (!student) return null
                                  const trends = trendById.get(student.id)
                                  return (
                                    <button
                                      key={key}
                                      data-seat={key}
                                      type="button"
                                      aria-label={`第 ${position.row} 排第 ${position.col} 列 ${student.name}`}
                                      className="flex min-h-11 min-w-0 items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:bg-accent focus-visible:outline-none sm:border-r sm:border-b"
                                      onClick={(event) => {
                                        returnFocus.current = event.currentTarget
                                        setSelected(student)
                                      }}
                                    >
                                      <span className="flex min-w-0 items-baseline gap-2">
                                        <span className="w-7 shrink-0 text-xs text-muted-foreground tabular-nums">
                                          {position.col}列
                                        </span>
                                        <span className="truncate text-sm font-medium whitespace-nowrap">
                                          {student.name}
                                        </span>
                                      </span>
                                      <SeatMetrics
                                        view={currentView}
                                        pending={checksEnabled ? (student.facts.待过关 ?? 0) : null}
                                        net={pointsById.get(student.id) ?? null}
                                        trends={trends}
                                        subject={subject}
                                        examsEnabled={examsEnabled}
                                        inline
                                      />
                                    </button>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div data-seat-grid className="overflow-x-auto pb-1">
                      <div
                        className="grid w-full gap-1.5 [--seat-min:5.25rem] sm:gap-2 sm:[--seat-min:6.5rem]"
                        style={
                          {
                            gridTemplateColumns: `repeat(${layout.cols}, minmax(var(--seat-min), 1fr))`,
                          } as CSSProperties
                        }
                      >
                        {Array.from({ length: layout.rows * layout.cols }, (_, i) => {
                          const position = { row: Math.floor(i / layout.cols) + 1, col: (i % layout.cols) + 1 }
                          const key = seatKey(position)
                          const student = studentsById.get(seatStudents.get(key) ?? 0)
                          const trends = student ? trendById.get(student.id) : undefined
                          return (
                            <Button
                              key={key}
                              data-seat={key}
                              type="button"
                              variant="outline"
                              disabled={!student && !draft}
                              aria-label={`第 ${position.row} 排第 ${position.col} 列 ${student?.name ?? "空位"}`}
                              aria-pressed={
                                draft ? picked !== null && "row" in picked && seatKey(picked) === key : undefined
                              }
                              className={cn(
                                "h-auto min-h-17 min-w-0 flex-col items-start justify-center gap-1 rounded-lg bg-card px-2 py-2 text-left whitespace-normal transition-colors hover:border-foreground/25 hover:bg-muted/35 aria-pressed:border-primary aria-pressed:bg-accent/70 aria-pressed:ring-2 aria-pressed:ring-primary/20 sm:min-h-19 sm:px-2.5",
                                !student && "border-dashed bg-muted/20 text-muted-foreground/70",
                                draft && student && "cursor-grab select-none",
                              )}
                              onClick={(event) => {
                                if (draft) choose(position, !!student)
                                else if (student) {
                                  returnFocus.current = event.currentTarget
                                  setSelected(student)
                                }
                              }}
                              draggable={!!draft && !!student}
                              onDragStart={(event) => {
                                if (!draft || !student) return
                                event.dataTransfer.effectAllowed = "move"
                                event.dataTransfer.setData("text/plain", key)
                                dragSource.current = position
                                setPicked(position)
                              }}
                              onDragOver={(event) => {
                                if (dragSource.current) event.preventDefault()
                              }}
                              onDrop={(event) => {
                                if (!dragSource.current) return
                                event.preventDefault()
                                exchange(dragSource.current, position)
                                dragSource.current = null
                              }}
                              onDragEnd={() => {
                                dragSource.current = null
                                setPicked(null)
                              }}
                            >
                              <span
                                className="w-full truncate text-sm font-medium whitespace-nowrap"
                                title={student?.name}
                              >
                                {student?.name ?? "空位"}
                              </span>
                              {student && (
                                <SeatMetrics
                                  view={currentView}
                                  pending={checksEnabled ? (student.facts.待过关 ?? 0) : null}
                                  net={pointsById.get(student.id) ?? null}
                                  trends={trends}
                                  subject={subject}
                                  examsEnabled={examsEnabled}
                                />
                              )}
                            </Button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  {layout.podium === "back" && <Podium position="back" className="mt-3" />}
                </SectionCard>
                {unseated.length > 0 && (
                  <SectionCard
                    title={`未排座（${unseated.length} 人）`}
                    description={draft ? "先点选学生，再点上方任意座位。" : undefined}
                  >
                    <div className="flex flex-wrap gap-2">
                      {unseated.map((s) =>
                        draft ? (
                          <Button
                            key={s.id}
                            size="sm"
                            variant="outline"
                            aria-pressed={picked !== null && "studentId" in picked && picked.studentId === s.id}
                            className="aria-pressed:border-primary aria-pressed:bg-accent"
                            onClick={() =>
                              setPicked(
                                picked && "studentId" in picked && picked.studentId === s.id
                                  ? null
                                  : { studentId: s.id },
                              )
                            }
                          >
                            {s.name}
                          </Button>
                        ) : (
                          <span key={s.id} className="rounded-md border bg-card px-2.5 py-1 text-sm whitespace-nowrap">
                            {s.name}
                          </span>
                        ),
                      )}
                    </div>
                  </SectionCard>
                )}
                <StudentProfileSheet
                  selected={selected}
                  close={() => setSelected(null)}
                  restoreFocus={() => returnFocus.current?.focus()}
                />
              </div>
            )
          }}
        </QueryState>
      )}
    </QueryState>
  )
}

function Podium({ position, className }: { position: "front" | "back"; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div className="h-px flex-1 bg-border" aria-hidden />
      <div className="rounded-md border bg-muted/70 px-5 py-1 text-xs font-medium tracking-wider text-foreground whitespace-nowrap">
        讲台 · {position === "front" ? "前排方向" : "后排方向"}
      </div>
      <div className="h-px flex-1 bg-border" aria-hidden />
    </div>
  )
}

/** 概况视角下筛选真正需要老师注意的成绩信号：未及格优先，其次明显退步（下降 ≥ 5 个百分点）。 */
function overviewScoreAlert(trends: StudentTrend | undefined): {
  text: string
  tone: "destructive" | "warning"
  title: string
} | null {
  if (!trends) return null
  const failing = trends.subjects.find((s) => s.score < s.full * 0.6)
  if (failing) {
    return {
      text: `${failing.subject} ${fmt(failing.score)} 分`,
      tone: "destructive",
      title: `${failing.subject} ${fmt(failing.score)} / ${fmt(failing.full)} 分（未及格）`,
    }
  }
  const drop =
    trends.latest && trends.latest.change != null && trends.latest.change <= -5
      ? trends.latest
      : trends.subjects
          .filter((s) => s.change != null && s.change <= -8)
          .sort((a, b) => (a.change ?? 0) - (b.change ?? 0))[0]
  if (drop && drop.change != null) {
    const pts = Math.round((drop.change / 100) * drop.full)
    if (pts < 0) {
      return {
        text: `${drop.subject} ${pts} 分`,
        tone: "warning",
        title: `${drop.subject}得分率较上次下降 ${fmt(-drop.change)} 个百分点`,
      }
    }
  }
  return null
}

function SeatMetrics({
  view,
  pending,
  net,
  trends,
  subject,
  examsEnabled,
  inline,
}: {
  view: View
  pending: number | null
  net: number | null
  trends: StudentTrend | undefined
  subject?: string
  examsEnabled: boolean
  inline?: boolean
}) {
  const score: Trend =
    (view === "scores" ? trends?.subjects.find((t) => t.subject === subject) : trends?.latest) ?? null

  if (view === "overview") {
    const items: { key: string; text: string; className: string; title?: string }[] = []
    if (pending != null && pending > 0) {
      items.push({ key: "pending", text: `待过关 ${pending}`, className: "font-medium text-warning" })
    }
    if (net != null && net !== 0) {
      items.push({
        key: "net",
        text: `本周 ${net > 0 ? `+${net}` : net}`,
        className: net > 0 ? "text-success" : "text-destructive",
      })
    }
    if (examsEnabled) {
      const alert = overviewScoreAlert(trends)
      if (alert) {
        items.push({
          key: "exam",
          text: alert.text,
          className: alert.tone === "destructive" ? "text-destructive" : "text-warning",
          title: alert.title,
        })
      }
    }
    if (items.length === 0) return null
    return (
      <span
        className={cn(
          "flex min-w-0 flex-wrap gap-x-2 gap-y-0.5 text-[11px] leading-tight tabular-nums",
          inline && "justify-end",
        )}
      >
        {items.map((item) => (
          <span key={item.key} className={cn("whitespace-nowrap", item.className)} title={item.title}>
            {item.text}
          </span>
        ))}
      </span>
    )
  }

  if (view === "pending") {
    if (!pending || pending <= 0) return null
    return (
      <span className="text-[11px] leading-tight font-medium whitespace-nowrap text-warning tabular-nums">
        待过关 {pending} 条
      </span>
    )
  }

  if (view === "points") {
    if (net == null || net === 0) return null
    return (
      <span
        className={cn(
          "text-[11px] leading-tight font-medium whitespace-nowrap tabular-nums",
          net > 0 ? "text-success" : "text-destructive",
        )}
      >
        本周净分 {net > 0 ? `+${net}` : net}
      </span>
    )
  }

  if (!score) return null
  const rate = score.full > 0 ? score.score / score.full : 0
  const level = rate < 0.6 ? "low" : rate >= 0.85 ? "high" : null
  const changePts =
    score.change != null && Math.abs(score.change) >= 0.5 ? Math.round((score.change / 100) * score.full) : 0
  return (
    <span
      className={cn(
        "flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[11px] leading-tight tabular-nums",
        inline && "justify-end",
      )}
    >
      <span
        className={cn(
          "whitespace-nowrap",
          level === "low"
            ? "font-medium text-destructive"
            : level === "high"
              ? "text-success"
              : "text-muted-foreground",
        )}
      >
        {fmt(score.score)} / {fmt(score.full)} 分
      </span>
      {changePts !== 0 && score.change != null && (
        <span
          className={cn("whitespace-nowrap", changePts > 0 ? "text-success" : "text-warning")}
          title={`得分率较上次${score.change > 0 ? "上升" : "下降"} ${fmt(Math.abs(score.change))} 个百分点`}
        >
          {changePts > 0 ? `+${changePts}` : changePts}
        </span>
      )}
    </span>
  )
}
