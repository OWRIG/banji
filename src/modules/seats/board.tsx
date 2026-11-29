import { cn } from "cn"
import {
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  List,
  Plus,
  Printer,
  SlidersHorizontal,
  Star,
} from "lucide-react"
import { useMemo, useRef, useState } from "react"
import type { OpData } from "@/server/registry"
import { Picker, QueryState } from "@/web/components/common"
import { StudentProfileSheet } from "@/web/components/student-profile"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Card } from "@/web/components/ui/card"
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
import { ToggleGroup, ToggleGroupItem } from "@/web/components/ui/toggle-group"
import { useOp, useOpMutation } from "@/web/lib/ops"
import { useWorkspace } from "@/web/lib/workspace-context"
import { SeatImport } from "./seat-import"
import { SeatPrint } from "./seat-print"
import {
  displayAisles,
  inLayout,
  MAX_SEAT_AXIS,
  type Position,
  type SeatExtra,
  type SeatLayout,
  seatKey,
  seatPosition,
} from "./shared"

type BoardMode = "status" | "points" | "edit"
type HighlightFilter = "all" | "pending" | "deducted"
type LayoutDisplay = "grid" | "rows"
type Student = OpData<"students.list">["rows"][number]
type StudentTrend = OpData<"exams.studentTrends">[number]
type PickedTarget =
  | { kind: "grid"; pos: Position }
  | { kind: "extra"; label: string }
  | { kind: "unseated"; studentId: number }

export function SeatBoard({ classCode }: { classCode: string }) {
  const { openQuickPoints } = useWorkspace()
  const stored = useOp("seats.get", { class: classCode })
  const roster = useOp("students.list", { class: classCode })
  const groupsQuery = useOp("groups.list", { class: classCode })
  const { data: modules } = useOp("modules.list", {})
  const checksEnabled = modules?.some((m) => m.id === "checks" && m.enabled) ?? false
  const examsEnabled = modules?.some((m) => m.id === "exams" && m.enabled) ?? false
  const weeklyPoints = useOp("points.leaderboard", { class: classCode, period: "week" })
  const scores = useOp("exams.studentTrends", { class: classCode }, { enabled: examsEnabled })
  const rulesQuery = useOp("rules.list", { includeDisabled: false })

  const saveLayout = useOpMutation("seats.set")
  const swapSeat = useOpMutation("seats.swap")
  const shiftSeat = useOpMutation("seats.shift")
  const addPoints = useOpMutation("points.add")

  const [mode, setMode] = useState<BoardMode>("status")
  const [highlight, setHighlight] = useState<HighlightFilter>("all")
  const [displayMode, setDisplayMode] = useState<LayoutDisplay>("grid")
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [picked, setPicked] = useState<PickedTarget | null>(null)
  const [sheetStudent, setSheetStudent] = useState<{ id: number; name: string } | null>(null)

  const dragSource = useRef<Position | null>(null)
  const returnFocus = useRef<HTMLButtonElement | null>(null)

  const trendById = useMemo(() => new Map(scores.data?.map((item) => [item.studentId, item])), [scores.data])
  const pointsById = useMemo(
    () => new Map(weeklyPoints.data?.rows.map((item) => [item.studentId, item.net])),
    [weeklyPoints.data],
  )
  const manualRules = useMemo(
    () => (rulesQuery.data ?? []).filter((r) => !r.autoTrigger && r.enabled),
    [rulesQuery.data],
  )

  function switchMode(next: BoardMode) {
    setMode(next)
    setPicked(null)
    if (next !== "points") setSelectedIds([])
    if (next === "edit") setDisplayMode("grid")
  }

  function toggleQuickSelect(studentId: number) {
    setSelectedIds((prev) => (prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]))
  }

  function toggleGroupSelect(memberIds: number[]) {
    if (memberIds.length === 0) return
    setSelectedIds((prev) => {
      const all = memberIds.every((id) => prev.includes(id))
      if (all) return prev.filter((id) => !memberIds.includes(id))
      return [...new Set([...prev, ...memberIds])]
    })
  }

  return (
    <QueryState query={stored}>
      {(data) => (
        <QueryState query={roster}>
          {({ rows: students }) => {
            const layout = data.layout
            const seatStudents = new Map(layout.cells.map((c) => [seatKey(c), c.studentId]))
            const studentsById = new Map(students.map((s) => [s.id, s]))
            const aisles = displayAisles(layout)
            const seatedCount = layout.cells.length + layout.extras.filter((e) => e.studentId != null).length
            const pendingCount = students.filter((s) => (s.facts.待过关 ?? 0) > 0).length
            const deductedCount = students.filter((s) => (pointsById.get(s.id) ?? 0) < 0).length

            const showRows = mode !== "edit" && displayMode === "rows"

            function mutateLayout(next: SeatLayout) {
              saveLayout.mutate({
                class: classCode,
                rows: next.rows,
                cols: next.cols,
                view: next.view,
                aisles: next.aisles,
                cells: next.cells,
                extras: next.extras,
              })
            }

            function toggleView() {
              const nextView = layout.view === "students" ? "teacher" : "students"
              mutateLayout({ ...layout, view: nextView })
            }

            function toggleDisplayAisle(displayCol: number) {
              // displayCol 是当前画面第几列之后；转换为教室坐标系（学生面向讲台从左往右）
              const classroomCol = layout.view === "teacher" ? layout.cols - displayCol : displayCol
              if (classroomCol < 1 || classroomCol >= layout.cols) return
              const nextAisles = layout.aisles.includes(classroomCol)
                ? layout.aisles.filter((c) => c !== classroomCol)
                : [...layout.aisles, classroomCol].sort((a, b) => a - b)
              mutateLayout({ ...layout, aisles: nextAisles })
            }

            function shift(dir: "left" | "right" | "front" | "back") {
              // 学生面向讲台：cols>0 向右，rows>0 远离讲台；讲台在上（teacher视角）左右镜像
              const flipX = layout.view === "teacher" ? -1 : 1
              const cols = dir === "left" ? -1 * flipX : dir === "right" ? 1 * flipX : 0
              const rows = dir === "front" ? -1 : dir === "back" ? 1 : 0
              shiftSeat.mutate({ class: classCode, cols, rows })
            }

            function handleEditSeatClick(target: Position, occupied: boolean) {
              if (!picked) {
                if (occupied) setPicked({ kind: "grid", pos: target })
                return
              }
              if (picked.kind === "unseated") {
                const nextCells = [
                  ...layout.cells.filter((c) => seatKey(c) !== seatKey(target)),
                  { ...target, studentId: picked.studentId },
                ]
                mutateLayout({ ...layout, cells: nextCells })
                setPicked(null)
                return
              }
              if (picked.kind === "grid" && seatKey(picked.pos) === seatKey(target)) {
                setPicked(null)
                return
              }
              const from = picked.kind === "grid" ? picked.pos : { extra: picked.label }
              swapSeat.mutate({ class: classCode, from, to: target })
              setPicked(null)
            }

            function handleEditExtraClick(label: string, occupied: boolean) {
              if (!picked) {
                if (occupied) setPicked({ kind: "extra", label })
                return
              }
              if (picked.kind === "unseated") {
                const nextExtras = layout.extras.map((ex) =>
                  ex.label === label ? { ...ex, studentId: picked.studentId } : ex,
                )
                mutateLayout({ ...layout, extras: nextExtras })
                setPicked(null)
                return
              }
              if (picked.kind === "extra" && picked.label === label) {
                setPicked(null)
                return
              }
              const from = picked.kind === "grid" ? picked.pos : { extra: picked.label }
              swapSeat.mutate({ class: classCode, from, to: { extra: label } })
              setPicked(null)
            }

            function matchesHighlight(student: Student | undefined) {
              if (!student || mode !== "status" || highlight === "all") return true
              if (highlight === "pending") return (student.facts.待过关 ?? 0) > 0
              if (highlight === "deducted") return (pointsById.get(student.id) ?? 0) < 0
              return true
            }

            // 生成网格列模板（在编辑模式列间始终留 24px 过道开关，日常模式仅过道处留 20px）
            const gridTracks = Array.from({ length: layout.cols }, (_, idx) => {
              const colNum = idx + 1
              const isLast = colNum === layout.cols
              if (isLast) return "minmax(5.5rem, 1fr)"
              const hasAisle = aisles.includes(colNum)
              if (mode === "edit") return `minmax(5.5rem, 1fr) ${hasAisle ? "2.1rem" : "1.25rem"}`
              return hasAisle ? "minmax(5.5rem, 1fr) 1.75rem" : "minmax(5.5rem, 1fr)"
            }).join(" ")

            function gridColStart(displayCol: number) {
              if (mode === "edit") return (displayCol - 1) * 2 + 1
              return displayCol + aisles.filter((a) => a < displayCol).length
            }

            const podiumNode = (
              <div
                data-seat-podium
                className={cn(
                  "flex flex-wrap items-center justify-center gap-3",
                  layout.view === "teacher" ? "mb-4" : "mt-5",
                )}
              >
                <div className="flex h-11 min-w-52 items-center justify-center rounded-lg border border-dashed bg-muted/50 px-6 text-xs font-medium text-muted-foreground">
                  讲 台（{layout.view === "students" ? "后门视角" : "讲台视角"}）
                </div>
                {layout.extras.map((extra) => {
                  const student = studentsById.get(extra.studentId ?? 0)
                  const isPicked = picked?.kind === "extra" && picked.label === extra.label
                  const isQuickSelected = student ? selectedIds.includes(student.id) : false
                  const dimmed = !matchesHighlight(student)
                  return (
                    <button
                      key={extra.label}
                      type="button"
                      disabled={!student && mode !== "edit"}
                      onClick={(event) => {
                        if (mode === "edit") {
                          handleEditExtraClick(extra.label, !!student)
                        } else if (mode === "points" && student) {
                          toggleQuickSelect(student.id)
                        } else if (student) {
                          returnFocus.current = event.currentTarget
                          setSheetStudent({ id: student.id, name: student.name })
                        }
                      }}
                      className={cn(
                        "flex min-h-13 min-w-36 flex-col justify-between rounded-lg border bg-card px-3 py-1.5 text-left transition-all",
                        !student && "border-dashed bg-muted/20 text-muted-foreground",
                        student && "hover:border-primary/40 hover:shadow-xs",
                        (isPicked || isQuickSelected) && "border-primary bg-primary/8 ring-2 ring-primary/25",
                        dimmed && "opacity-35",
                      )}
                    >
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="text-muted-foreground">{extra.label}</span>
                        <span className="font-semibold text-foreground">{student?.name ?? "空位"}</span>
                      </div>
                      {student && (
                        <SeatStatusBar
                          net={pointsById.get(student.id) ?? 0}
                          pending={checksEnabled ? (student.facts.待过关 ?? 0) : 0}
                          trend={trendById.get(student.id)}
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            )

            return (
              <div className="space-y-4">
                {/* 顶部模式栏（A 风格：日常状态 / 快速记分 / 排座编辑） */}
                <div className="no-print flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <ToggleGroup
                      type="single"
                      aria-label="画布模式"
                      value={mode}
                      onValueChange={(v) => {
                        if (v === "status" || v === "points" || v === "edit") switchMode(v)
                      }}
                      variant="outline"
                      spacing={0}
                      className="bg-card"
                    >
                      <ToggleGroupItem
                        value="status"
                        className="px-3 text-xs data-on:bg-primary data-on:text-primary-foreground"
                      >
                        日常状态
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="points"
                        className="px-3 text-xs data-on:bg-primary data-on:text-primary-foreground"
                      >
                        快速记分
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="edit"
                        className="px-3 text-xs data-on:bg-primary data-on:text-primary-foreground"
                      >
                        排座编辑
                      </ToggleGroupItem>
                    </ToggleGroup>

                    {mode === "status" && (
                      <fieldset className="flex flex-wrap items-center gap-1 border-0 p-0" aria-label="状态高亮">
                        {(
                          [
                            { id: "all", label: `全部 (${students.length})` },
                            ...(checksEnabled ? [{ id: "pending" as const, label: `待过关 (${pendingCount})` }] : []),
                            { id: "deducted", label: `本周扣分 (${deductedCount})` },
                          ] as const
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setHighlight(item.id)}
                            className={cn(
                              "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                              highlight === item.id
                                ? "border-primary/40 bg-primary/10 text-primary"
                                : "border-border bg-card text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {item.label}
                          </button>
                        ))}
                      </fieldset>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {mode !== "edit" && (
                      <ToggleGroup
                        type="single"
                        aria-label="显示方式"
                        value={displayMode}
                        onValueChange={(v) => {
                          if (v === "grid" || v === "rows") setDisplayMode(v)
                        }}
                        variant="outline"
                        spacing={0}
                        className="bg-card"
                      >
                        <ToggleGroupItem value="grid" className="gap-1 px-2.5 text-xs data-on:bg-accent">
                          <LayoutGrid className="size-3.5" aria-hidden />
                          <span className="hidden sm:inline">座位图</span>
                        </ToggleGroupItem>
                        <ToggleGroupItem value="rows" className="gap-1 px-2.5 text-xs data-on:bg-accent">
                          <List className="size-3.5" aria-hidden />
                          <span className="hidden sm:inline">按排列表</span>
                        </ToggleGroupItem>
                      </ToggleGroup>
                    )}

                    <Button size="sm" variant="outline" onClick={() => window.print()} className="h-8 gap-1.5 text-xs">
                      <Printer className="size-3.5" aria-hidden />
                      打印座位表
                    </Button>
                  </div>
                </div>

                {/* 快速记分模式：按组快选 + 常用原因条 */}
                {mode === "points" && (
                  <Card className="no-print flex flex-col gap-3 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-muted-foreground">点击座位多选学生，或按组快选：</span>
                        {(groupsQuery.data ?? []).map((g) => {
                          const ids = g.members.map((m) => m.id)
                          const all = ids.length > 0 && ids.every((id) => selectedIds.includes(id))
                          return (
                            <Button
                              key={g.id}
                              size="xs"
                              variant={all ? "default" : "outline"}
                              onClick={() => toggleGroupSelect(ids)}
                              className="h-7 px-2.5 text-xs"
                            >
                              {g.name}
                            </Button>
                          )
                        })}
                      </div>
                      <div className="flex items-center gap-2 text-xs tabular-nums">
                        <span className="font-medium">已选 {selectedIds.length} 人</span>
                        {selectedIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedIds([])}
                            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                          >
                            清空
                          </button>
                        )}
                      </div>
                    </div>

                    {selectedIds.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t pt-2.5">
                        <span className="text-xs text-muted-foreground">一键记分：</span>
                        {manualRules.slice(0, 6).map((rule) => (
                          <Button
                            key={rule.id}
                            size="xs"
                            variant="outline"
                            disabled={addPoints.isPending}
                            onClick={() =>
                              addPoints.mutate(
                                { class: classCode, students: selectedIds, rule: rule.id },
                                { onSuccess: () => setSelectedIds([]) },
                              )
                            }
                            className="h-7 gap-1 px-2.5 text-xs"
                          >
                            <span className={rule.delta > 0 ? "text-success" : "text-destructive"}>
                              {rule.delta > 0 ? `+${rule.delta}` : rule.delta}
                            </span>
                            <span>{rule.name}</span>
                          </Button>
                        ))}
                        <Button
                          size="xs"
                          onClick={() => openQuickPoints({ classCode, studentIds: selectedIds })}
                          className="ml-auto h-7 gap-1 px-2.5 text-xs"
                        >
                          <Plus className="size-3.5" />
                          自定义记分
                        </Button>
                      </div>
                    )}
                  </Card>
                )}

                {/* 排座编辑模式：视角 / 平移 / 行列 / 粘贴导入 / 特殊座位 */}
                {mode === "edit" && (
                  <Card className="no-print flex flex-row flex-wrap items-center justify-between gap-2.5 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={saveLayout.isPending}
                        onClick={toggleView}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <ArrowUpDown className="size-3.5" aria-hidden />
                        视角：{layout.view === "students" ? "讲台在下（后门看）" : "讲台在上（讲台看）"}
                      </Button>

                      <div className="inline-flex items-center rounded-md border bg-background">
                        {(
                          [
                            { id: "left", label: "左移" },
                            { id: "right", label: "右移" },
                            { id: "front", label: "前移" },
                            { id: "back", label: "后移" },
                          ] as const
                        ).map((btn, i) => (
                          <button
                            key={btn.id}
                            type="button"
                            disabled={shiftSeat.isPending}
                            onClick={() => shift(btn.id)}
                            className={cn(
                              "h-8 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50",
                              i > 0 && "border-l",
                            )}
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>

                      <span className="hidden text-xs text-muted-foreground 2xl:inline">
                        点击或拖动两个座位交换；点列间切换过道
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <SizeDialog layout={layout} saving={saveLayout.isPending} onSave={mutateLayout} />
                      <SeatImport classCode={classCode} layout={layout} students={students} />
                      <ExtrasDialog
                        layout={layout}
                        students={students}
                        saving={saveLayout.isPending}
                        onSave={mutateLayout}
                      />
                    </div>
                  </Card>
                )}

                {/* 主座位画布卡片 */}
                <Card className="no-print p-4 sm:p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                      <span className="text-sm font-semibold text-foreground">{data.className}教室</span>
                      <span>·</span>
                      <span className="tabular-nums">
                        已排 {seatedCount}/{students.length} 人
                      </span>
                      <span>·</span>
                      <span className="tabular-nums">
                        {layout.rows} 排 × {layout.cols} 列
                        {layout.extras.length > 0 ? ` + ${layout.extras.length} 个特座` : ""}
                      </span>
                      {data.automatic && <Badge variant="secondary">自动初排</Badge>}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <span className="rounded bg-success/12 px-1.5 py-0.5 font-medium text-success tabular-nums">
                          +2
                        </span>
                        本周净分
                      </span>
                      {checksEnabled && (
                        <span className="inline-flex items-center gap-1">
                          <span className="size-2 rounded-full bg-destructive" aria-hidden />
                          有待过关
                        </span>
                      )}
                      {examsEnabled && (
                        <span className="inline-flex items-center gap-0.5">
                          <ChevronUp className="size-3.5 text-success" aria-hidden />
                          <ChevronDown className="size-3.5 text-destructive" aria-hidden />
                          考试走势
                        </span>
                      )}
                      <span className="hidden sm:inline">
                        {mode === "status"
                          ? "点击座位直接查看档案"
                          : mode === "points"
                            ? "点击座位多选记分"
                            : picked
                              ? "再点目标座位完成交换"
                              : "点击两个座位交换或拖动"}
                      </span>
                    </div>
                  </div>

                  {layout.view === "teacher" && podiumNode}

                  {showRows ? (
                    /* 手机友好：按排列表 */
                    <div className="space-y-2.5">
                      {Array.from({ length: layout.rows }, (_, rowIdx) => {
                        const row = seatPosition({ row: rowIdx + 1, col: 1 }, layout).row
                        const seatsInRow = Array.from({ length: layout.cols }, (_, colIdx) => {
                          const pos = seatPosition({ row: rowIdx + 1, col: colIdx + 1 }, layout)
                          const student = studentsById.get(seatStudents.get(seatKey(pos)) ?? 0)
                          return { pos, student }
                        }).filter((item) => item.student)
                        return (
                          <div key={row} className="overflow-hidden rounded-lg border bg-background">
                            <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
                              <span className="font-medium text-foreground">第 {row} 排</span>
                              {row === 1 && <span>靠讲台</span>}
                            </div>
                            {seatsInRow.length === 0 ? (
                              <p className="px-3 py-2 text-xs text-muted-foreground">本排暂无学生</p>
                            ) : (
                              <div className="grid divide-y sm:grid-cols-2 sm:divide-y-0">
                                {seatsInRow.map(({ pos, student }) => {
                                  if (!student) return null
                                  const isSelected = selectedIds.includes(student.id)
                                  const dimmed = !matchesHighlight(student)
                                  return (
                                    <button
                                      key={seatKey(pos)}
                                      type="button"
                                      onClick={(event) => {
                                        if (mode === "points") toggleQuickSelect(student.id)
                                        else {
                                          returnFocus.current = event.currentTarget
                                          setSheetStudent({ id: student.id, name: student.name })
                                        }
                                      }}
                                      className={cn(
                                        "flex min-h-11 items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-muted/40 sm:border-r sm:border-b",
                                        isSelected && "bg-primary/10",
                                        dimmed && "opacity-35",
                                      )}
                                    >
                                      <span className="flex items-baseline gap-2">
                                        <span className="w-7 text-xs text-muted-foreground tabular-nums">
                                          {pos.col}列
                                        </span>
                                        <span className="text-sm font-medium">{student.name}</span>
                                      </span>
                                      <SeatStatusBar
                                        net={pointsById.get(student.id) ?? 0}
                                        pending={checksEnabled ? (student.facts.待过关 ?? 0) : 0}
                                        trend={trendById.get(student.id)}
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
                    /* 桌面/平板：8×6 教室座位网格（含列头、排号与列间过道开关） */
                    <div data-seat-grid className="overflow-x-auto pb-1">
                      <div className="min-w-fit space-y-2">
                        {/* 列头 + 过道开关 */}
                        <div className="grid items-center gap-y-1 pl-9" style={{ gridTemplateColumns: gridTracks }}>
                          {Array.from({ length: layout.cols }, (_, idx) => {
                            const displayCol = idx + 1
                            const classroomCol = seatPosition({ row: 1, col: displayCol }, layout).col
                            const hasAisle = aisles.includes(displayCol)
                            const isLast = displayCol === layout.cols
                            return (
                              <div key={displayCol} className="contents">
                                <div
                                  style={{ gridColumnStart: gridColStart(displayCol) }}
                                  className="text-center text-xs text-muted-foreground tabular-nums"
                                >
                                  第 {classroomCol} 列
                                </div>
                                {!isLast && (mode === "edit" || hasAisle) && (
                                  <div
                                    style={{ gridColumnStart: gridColStart(displayCol) + 1 }}
                                    className="flex justify-center"
                                  >
                                    {mode === "edit" ? (
                                      <button
                                        type="button"
                                        aria-pressed={hasAisle}
                                        aria-label={`切换第 ${displayCol} 列后过道`}
                                        onClick={() => toggleDisplayAisle(displayCol)}
                                        className={cn(
                                          "rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors",
                                          hasAisle
                                            ? "bg-primary/12 text-primary hover:bg-primary/20"
                                            : "text-muted-foreground/60 hover:bg-muted hover:text-foreground",
                                        )}
                                      >
                                        {hasAisle ? "过道" : "+"}
                                      </button>
                                    ) : (
                                      <span className="rounded bg-primary/10 px-1 py-0.5 text-[10px] font-medium text-primary">
                                        过道
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>

                        {/* 座位各排 */}
                        <div className="space-y-2">
                          {Array.from({ length: layout.rows }, (_, rowIdx) => {
                            const displayRow = rowIdx + 1
                            const classroomRow = seatPosition({ row: displayRow, col: 1 }, layout).row
                            return (
                              <div key={displayRow} className="flex items-stretch gap-2">
                                <div className="flex w-7 shrink-0 items-center justify-end text-xs text-muted-foreground tabular-nums">
                                  {classroomRow}排
                                </div>
                                <div
                                  className="grid flex-1 items-stretch gap-x-1.5"
                                  style={{ gridTemplateColumns: gridTracks }}
                                >
                                  {Array.from({ length: layout.cols }, (_, colIdx) => {
                                    const displayCol = colIdx + 1
                                    const pos = seatPosition({ row: displayRow, col: displayCol }, layout)
                                    const key = seatKey(pos)
                                    const student = studentsById.get(seatStudents.get(key) ?? 0)
                                    const hasAisle = aisles.includes(displayCol)
                                    const isLast = displayCol === layout.cols
                                    const isPicked = picked?.kind === "grid" && seatKey(picked.pos) === key
                                    const isQuickSelected = student ? selectedIds.includes(student.id) : false
                                    const dimmed = !matchesHighlight(student)
                                    return (
                                      <div key={key} className="contents">
                                        <button
                                          data-seat={key}
                                          type="button"
                                          disabled={!student && mode !== "edit"}
                                          style={{ gridColumnStart: gridColStart(displayCol) }}
                                          aria-label={`第 ${pos.row} 排第 ${pos.col} 列 ${student?.name ?? "空位"}`}
                                          draggable={mode === "edit" && !!student}
                                          onDragStart={(e) => {
                                            if (mode !== "edit" || !student) return
                                            e.dataTransfer.effectAllowed = "move"
                                            e.dataTransfer.setData("text/plain", key)
                                            dragSource.current = pos
                                            setPicked({ kind: "grid", pos })
                                          }}
                                          onDragOver={(e) => {
                                            if (mode === "edit" && dragSource.current) e.preventDefault()
                                          }}
                                          onDrop={(e) => {
                                            if (mode !== "edit" || !dragSource.current) return
                                            e.preventDefault()
                                            if (seatKey(dragSource.current) !== key) {
                                              swapSeat.mutate({ class: classCode, from: dragSource.current, to: pos })
                                            }
                                            dragSource.current = null
                                            setPicked(null)
                                          }}
                                          onDragEnd={() => {
                                            dragSource.current = null
                                            setPicked(null)
                                          }}
                                          onClick={(event) => {
                                            if (mode === "edit") {
                                              handleEditSeatClick(pos, !!student)
                                            } else if (mode === "points" && student) {
                                              toggleQuickSelect(student.id)
                                            } else if (student) {
                                              returnFocus.current = event.currentTarget
                                              setSheetStudent({ id: student.id, name: student.name })
                                            }
                                          }}
                                          className={cn(
                                            "flex min-h-16 min-w-0 flex-col justify-between rounded-lg border px-2.5 py-2 text-left transition-all",
                                            student
                                              ? "bg-card hover:border-primary/45 hover:shadow-xs"
                                              : "items-center justify-center border-dashed bg-muted/25 text-xs text-muted-foreground/70",
                                            mode === "edit" && !student && "hover:border-primary/50 hover:bg-primary/5",
                                            mode === "edit" && student && "cursor-grab",
                                            (isPicked || isQuickSelected) &&
                                              "border-primary bg-primary/8 ring-2 ring-primary/25",
                                            dimmed && "opacity-30",
                                          )}
                                        >
                                          {student ? (
                                            <>
                                              <span className="w-full truncate text-sm font-medium text-foreground">
                                                {student.name}
                                              </span>
                                              <SeatStatusBar
                                                net={pointsById.get(student.id) ?? 0}
                                                pending={checksEnabled ? (student.facts.待过关 ?? 0) : 0}
                                                trend={trendById.get(student.id)}
                                              />
                                            </>
                                          ) : (
                                            <span>{mode === "edit" ? "空位（可换入）" : "空位"}</span>
                                          )}
                                        </button>

                                        {!isLast && (mode === "edit" || hasAisle) && (
                                          <div
                                            style={{ gridColumnStart: gridColStart(displayCol) + 1 }}
                                            className="flex justify-center"
                                            aria-hidden
                                          >
                                            {hasAisle && (
                                              <div className="h-full border-l border-dashed border-primary/35" />
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {layout.view === "students" && podiumNode}
                </Card>

                {/* 未排座学生区 */}
                {data.unseated.length > 0 && (
                  <Card className="no-print p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">未排座（{data.unseated.length} 人）</span>
                      <span className="text-xs text-muted-foreground">
                        {mode === "edit" ? "先点选学生，再点上方任意座位放入" : "切到「排座编辑」可安排座位"}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {data.unseated.map((s) => {
                        const active = picked?.kind === "unseated" && picked.studentId === s.id
                        return mode === "edit" ? (
                          <Button
                            key={s.id}
                            size="xs"
                            variant={active ? "default" : "outline"}
                            onClick={() => setPicked(active ? null : { kind: "unseated", studentId: s.id })}
                          >
                            {s.name}
                          </Button>
                        ) : (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setSheetStudent({ id: s.id, name: s.name })}
                            className="rounded-md border bg-card px-2.5 py-1 text-xs font-medium hover:bg-muted"
                          >
                            {s.name}
                          </button>
                        )
                      })}
                    </div>
                  </Card>
                )}

                <SeatPrint
                  className={data.className}
                  layout={data.layout}
                  studentNames={new Map(students.map((s) => [s.id, s.name]))}
                />
                <StudentProfileSheet
                  selected={sheetStudent}
                  close={() => setSheetStudent(null)}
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

function SeatStatusBar({ net, pending, trend }: { net: number; pending: number; trend?: StudentTrend }) {
  const change = trend?.latest?.change ?? null
  const failing = trend?.subjects.some((s) => s.score < s.full * 0.6) ?? false

  return (
    <div className="mt-1 flex w-full items-center justify-between gap-1 text-[11px] tabular-nums">
      <span
        className={cn(
          "rounded px-1.5 py-0.5 leading-none font-medium",
          net > 0
            ? "bg-success/12 text-success"
            : net < 0
              ? "bg-destructive/12 text-destructive"
              : "bg-muted text-muted-foreground",
        )}
      >
        {net > 0 ? `+${net}` : net}
      </span>

      <span className="flex items-center gap-1">
        {pending > 0 && (
          <span className="size-2 rounded-full bg-destructive" title={`待过关 ${pending} 项`} aria-hidden />
        )}
        {(failing || (change != null && change <= -5)) && (
          <ChevronDown className="size-3.5 text-destructive" aria-label="成绩下降或未及格" />
        )}
        {!failing && change != null && change >= 3 && (
          <ChevronUp className="size-3.5 text-success" aria-label="成绩进步" />
        )}
      </span>
    </div>
  )
}

function SizeDialog({
  layout,
  saving,
  onSave,
}: {
  layout: SeatLayout
  saving: boolean
  onSave: (next: SeatLayout) => void
}) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(layout.rows)
  const [cols, setCols] = useState(layout.cols)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setRows(layout.rows)
          setCols(layout.cols)
        }
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
          <SlidersHorizontal className="size-3.5" aria-hidden />
          {layout.rows}×{layout.cols}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xs">
        <DialogHeader>
          <DialogTitle>调整排数和列数</DialogTitle>
          <DialogDescription>缩减行列后，超出范围的学生会移入未排座名单。</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field className="gap-1.5">
            <FieldLabel htmlFor="seat-dlg-rows">排数</FieldLabel>
            <Input
              id="seat-dlg-rows"
              type="number"
              min={1}
              max={MAX_SEAT_AXIS}
              value={rows}
              onChange={(e) => setRows(e.currentTarget.valueAsNumber || 1)}
              className="tabular-nums"
            />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="seat-dlg-cols">列数</FieldLabel>
            <Input
              id="seat-dlg-cols"
              type="number"
              min={1}
              max={MAX_SEAT_AXIS}
              value={cols}
              onChange={(e) => setCols(e.currentTarget.valueAsNumber || 1)}
              className="tabular-nums"
            />
          </Field>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" size="sm">
              取消
            </Button>
          </DialogClose>
          <Button
            size="sm"
            disabled={saving}
            onClick={() => {
              const clampedRows = Math.max(1, Math.min(MAX_SEAT_AXIS, Math.round(rows)))
              const clampedCols = Math.max(1, Math.min(MAX_SEAT_AXIS, Math.round(cols)))
              const next: SeatLayout = {
                ...layout,
                rows: clampedRows,
                cols: clampedCols,
                aisles: layout.aisles.filter((c) => c < clampedCols),
                cells: layout.cells.filter((c) => inLayout(c, { rows: clampedRows, cols: clampedCols })),
              }
              onSave(next)
              setOpen(false)
            }}
          >
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ExtrasDialog({
  layout,
  students,
  saving,
  onSave,
}: {
  layout: SeatLayout
  students: Student[]
  saving: boolean
  onSave: (next: SeatLayout) => void
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<(SeatExtra & { uid: number })[]>([])
  const uidRef = useRef(1)

  function handleOpen(next: boolean) {
    if (next) {
      setDraft(layout.extras.map((ex) => ({ ...ex, uid: uidRef.current++ })))
    }
    setOpen(next)
  }

  const invalid = draft.some((s) => !s.label.trim()) || new Set(draft.map((s) => s.label.trim())).size !== draft.length

  function submit() {
    if (invalid) return
    const extraStudentIds = new Set(draft.map((d) => d.studentId).filter((id): id is number => id !== null))
    const next: SeatLayout = {
      ...layout,
      cells: layout.cells.filter((c) => !extraStudentIds.has(c.studentId)),
      extras: draft.map(({ label, studentId }) => ({ label: label.trim(), studentId })),
    }
    onSave(next)
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
          <Star className="size-3.5" aria-hidden />
          管理特殊座位
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>管理特殊座位</DialogTitle>
          <DialogDescription>表格外的单独座位（如「讲台旁」「后门边」），会显示在讲台旁并一起打印。</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {draft.map((item, idx) => (
            <div key={item.uid} className="flex flex-wrap items-end gap-2">
              <Field className="min-w-28 flex-1 gap-1">
                <FieldLabel htmlFor={`extra-lbl-${item.uid}`}>名称</FieldLabel>
                <Input
                  id={`extra-lbl-${item.uid}`}
                  value={item.label}
                  maxLength={60}
                  onChange={(e) =>
                    setDraft((prev) => prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row)))
                  }
                />
              </Field>
              <Field className="min-w-32 flex-1 gap-1">
                <FieldLabel htmlFor={`extra-stu-${item.uid}`}>学生</FieldLabel>
                <Picker
                  id={`extra-stu-${item.uid}`}
                  label="选择学生"
                  value={item.studentId ? String(item.studentId) : ""}
                  options={[
                    { value: "", label: "空位" },
                    ...students.map((s) => ({ value: String(s.id), label: `${s.name}（${s.studentNo}）` })),
                  ]}
                  onChange={(val) => {
                    const id = val ? Number(val) : null
                    setDraft((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, studentId: id }
                          : id !== null && row.studentId === id
                            ? { ...row, studentId: null }
                            : row,
                      ),
                    )
                  }}
                />
              </Field>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setDraft((prev) => prev.filter((_, i) => i !== idx))}
              >
                移除
              </Button>
            </div>
          ))}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={draft.length >= MAX_SEAT_AXIS}
            onClick={() =>
              setDraft((prev) => [
                ...prev,
                {
                  uid: uidRef.current++,
                  label: prev.some((s) => s.label === "讲台旁") ? "" : "讲台旁",
                  studentId: null,
                },
              ])
            }
          >
            添加特殊座位
          </Button>
          {draft.length > 0 && invalid && (
            <p className="text-xs text-destructive">请给每个特殊座位填写不重复的名称。</p>
          )}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" size="sm">
              取消
            </Button>
          </DialogClose>
          <Button size="sm" disabled={saving || invalid} onClick={submit}>
            保存特殊座位
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
