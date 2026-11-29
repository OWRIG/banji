import { useQueries } from "@tanstack/react-query"
import { cn } from "cn"
import { ArrowLeft, GripVertical, Plus, Search, UserPlus, Users, X } from "lucide-react"
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  buildClassSubjectSeries,
  evaluateStudentAttention,
  type PointEventLike,
  type StudentAttention,
} from "@/shared/attention"
import { Delta, Empty, QueryState } from "@/web/components/common"
import { StudentProfilePanel } from "@/web/components/student-profile"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Checkbox } from "@/web/components/ui/checkbox"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/web/components/ui/dropdown-menu"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/web/components/ui/select"
import { useIsMobile } from "@/web/hooks/use-mobile"
import { authClient } from "@/web/lib/auth-client"
import type { ClassSummary } from "@/web/lib/class"
import { callOp, useOp, useOpMutation } from "@/web/lib/ops"
import { useWorkspace } from "@/web/lib/workspace-context"

type FilterKind = "all" | "pending" | "attention"

function readPaneWidth() {
  try {
    const raw = Number(localStorage.getItem("banji.ledgerWidth"))
    if (Number.isFinite(raw) && raw >= 260 && raw <= 480) return raw
  } catch {
    // ignore
  }
  return 340
}

export function StudentLedger({
  current,
  selectedStudentId,
  onSelectStudent,
  seatsEnabled,
  examsEnabled,
}: {
  current: ClassSummary
  selectedStudentId?: number
  onSelectStudent: (id: number | undefined, replace?: boolean) => void
  seatsEnabled: boolean
  examsEnabled: boolean
}) {
  const isMobile = useIsMobile()
  const { data: session } = authClient.useSession()
  const { openQuickPoints } = useWorkspace()
  const roster = useOp("students.list", { class: current.code })
  const seats = useOp("seats.get", { class: current.code }, { enabled: seatsEnabled })
  const weeklyPoints = useOp("points.leaderboard", { class: current.code, period: "week" })
  const pointsLog = useOp("points.log", { class: current.code, limit: 1000 })
  const examsList = useOp("exams.list", { class: current.code, limit: 12 }, { enabled: examsEnabled })
  const setGroup = useOpMutation("students.setGroup")

  // 至少 3 场考试才可能触发「单科连续 2 次下降」，少于 3 场时不额外请求考试矩阵
  const examsToInspect = useMemo(
    () => (examsEnabled && (examsList.data?.length ?? 0) >= 3 ? (examsList.data ?? []) : []),
    [examsEnabled, examsList.data],
  )
  const loadedExams = useQueries({
    queries: examsToInspect.map((ex) => ({
      queryKey: ["op", "exams.get", { exam: ex.id }],
      queryFn: async () => (await callOp("exams.get", { exam: ex.id })).data,
      enabled: !!session && examsEnabled,
    })),
    combine: (results) => results.flatMap((q) => (q.data ? [q.data] : [])),
  })

  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<FilterKind>("all")
  const [groupFilter, setGroupFilter] = useState<string>("all")
  const [checkedIds, setCheckedIds] = useState<number[]>([])
  const [paneWidth, setPaneWidth] = useState<number>(readPaneWidth)
  const dragging = useRef(false)
  const rowRefs = useRef<Map<number, HTMLDivElement>>(new Map())

  // 班级切换时清空勾选与筛选
  const prevCode = useRef(current.code)
  useEffect(() => {
    if (prevCode.current !== current.code) {
      prevCode.current = current.code
      setCheckedIds([])
      setQuery("")
      setFilter("all")
      setGroupFilter("all")
    }
  }, [current.code])

  const seatLabelById = useMemo(() => {
    const map = new Map<number, string>()
    const layout = seats.data?.layout
    if (!layout) return map
    for (const c of layout.cells) {
      map.set(c.studentId, `${c.row}排${c.col}列`)
    }
    for (const ex of layout.extras) {
      if (ex.studentId != null) map.set(ex.studentId, ex.label)
    }
    return map
  }, [seats.data])

  const weeklyNetById = useMemo(
    () => new Map((weeklyPoints.data?.rows ?? []).map((r) => [r.studentId, r.net])),
    [weeklyPoints.data],
  )

  const subjectSeriesByStudent = useMemo(() => buildClassSubjectSeries(loadedExams), [loadedExams])

  const attentionById = useMemo(() => {
    const map = new Map<number, StudentAttention>()
    const rows = roster.data?.rows ?? []
    const eventsByStudent = new Map<number, PointEventLike[]>()
    for (const ev of pointsLog.data ?? []) {
      const list = eventsByStudent.get(ev.studentId)
      if (list) list.push(ev)
      else eventsByStudent.set(ev.studentId, [ev])
    }
    const now = new Date()
    for (const s of rows) {
      const result = evaluateStudentAttention({
        pendingCount: s.facts.待过关 ?? 0,
        pointEvents: eventsByStudent.get(s.id),
        subjectSeries: subjectSeriesByStudent.get(s.id),
        now,
      })
      map.set(s.id, result)
    }
    return map
  }, [roster.data, pointsLog.data, subjectSeriesByStudent])

  const allRows = roster.data?.rows ?? []

  const counts = useMemo(() => {
    let pending = 0
    let attention = 0
    for (const s of allRows) {
      if ((s.facts.待过关 ?? 0) > 0) pending++
      if (attentionById.get(s.id)?.needsAttention) attention++
    }
    return { all: allRows.length, pending, attention }
  }, [allRows, attentionById])

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return allRows.filter((s) => {
      if (filter === "pending" && (s.facts.待过关 ?? 0) <= 0) return false
      if (filter === "attention" && !attentionById.get(s.id)?.needsAttention) return false
      if (groupFilter !== "all") {
        if (groupFilter === "none" && s.groupId !== null) return false
        if (groupFilter !== "none" && String(s.groupId) !== groupFilter) return false
      }
      if (q && !s.name.toLowerCase().includes(q) && !s.studentNo.toLowerCase().includes(q)) return false
      return true
    })
  }, [allRows, filter, groupFilter, query, attentionById])

  // 桌面端自动选中当前列表第一位（URL 同步）
  const activeStudent = useMemo(() => {
    if (selectedStudentId != null) {
      const found =
        filteredRows.find((s) => s.id === selectedStudentId) ?? allRows.find((s) => s.id === selectedStudentId)
      if (found) return found
    }
    if (!isMobile && filteredRows[0]) return filteredRows[0]
    return null
  }, [selectedStudentId, filteredRows, allRows, isMobile])

  useEffect(() => {
    if (!isMobile && selectedStudentId == null && filteredRows[0]) {
      onSelectStudent(filteredRows[0].id, true)
    }
  }, [isMobile, selectedStudentId, filteredRows, onSelectStudent])

  const activeIndex = activeStudent ? filteredRows.findIndex((s) => s.id === activeStudent.id) : -1

  const stepStudent = useCallback(
    (delta: -1 | 1) => {
      if (filteredRows.length === 0) return
      const nextIndex = activeIndex === -1 ? 0 : Math.max(0, Math.min(filteredRows.length - 1, activeIndex + delta))
      const target = filteredRows[nextIndex]
      if (target) {
        onSelectStudent(target.id)
        rowRefs.current.get(target.id)?.scrollIntoView({ block: "nearest" })
      }
    },
    [filteredRows, activeIndex, onSelectStudent],
  )

  // ↑↓ 方向键连续翻阅（不抢输入框和弹窗焦点）
  useEffect(() => {
    if (isMobile) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      if (document.querySelector('[role="dialog"]')) return
      e.preventDefault()
      stepStudent(e.key === "ArrowDown" ? 1 : -1)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isMobile, stepStudent])

  // 拖拽调整左栏宽度
  useEffect(() => {
    function onMove(e: MouseEvent) {
      if (!dragging.current) return
      const next = Math.max(260, Math.min(480, e.clientX - 68))
      setPaneWidth(next)
    }
    function onUp() {
      if (!dragging.current) return
      dragging.current = false
      document.body.style.cursor = ""
      try {
        localStorage.setItem("banji.ledgerWidth", String(paneWidth))
      } catch {
        // ignore
      }
    }
    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
    return () => {
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
    }
  }, [paneWidth])

  const visibleIdSet = useMemo(() => new Set(filteredRows.map((s) => s.id)), [filteredRows])
  const activeChecked = useMemo(() => checkedIds.filter((id) => visibleIdSet.has(id)), [checkedIds, visibleIdSet])
  const allChecked = filteredRows.length > 0 && activeChecked.length === filteredRows.length

  function toggleCheck(id: number) {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  function toggleCheckAll() {
    setCheckedIds(allChecked ? [] : filteredRows.map((s) => s.id))
  }

  // 手机端：选中学生后推入全屏详情，带返回名单按钮
  const showMobileDetail = isMobile && selectedStudentId != null && activeStudent != null

  return (
    <QueryState query={roster}>
      {() =>
        allRows.length === 0 ? (
          <div className="p-6">
            <Empty action={<AddStudentDialog current={current} />}>
              「{current.name}」还没有学生，可以新增单个学生或前往「设置 → 导入名册」批量导入。
            </Empty>
          </div>
        ) : showMobileDetail ? (
          <div className="space-y-3 px-4 py-4">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onSelectStudent(undefined)}
              className="-ml-2 gap-1.5 text-muted-foreground"
            >
              <ArrowLeft className="size-4" />
              返回{current.name}名单
            </Button>
            <StudentProfilePanel
              studentId={activeStudent.id}
              seatLabel={seatLabelById.get(activeStudent.id)}
              compact
              nav={{
                index: Math.max(0, activeIndex),
                total: filteredRows.length,
                onPrev: () => stepStudent(-1),
                onNext: () => stepStudent(1),
              }}
            />
          </div>
        ) : (
          <div className="flex min-h-[calc(100svh-3.5rem)] flex-col md:h-[calc(100svh-3.5rem)] md:flex-row md:overflow-hidden">
            {/* 左栏名单 */}
            <aside
              aria-label="学生名单"
              style={isMobile ? undefined : { width: `${paneWidth}px` }}
              className="flex min-h-0 shrink-0 flex-col border-r bg-card/60 md:h-full"
            >
              {/* 搜索与筛选区 */}
              <div className="space-y-2.5 border-b p-3">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="搜姓名、学号…"
                      aria-label="筛选本班学生"
                      className="h-8 pr-7 pl-8 text-xs"
                    />
                    {query && (
                      <button
                        type="button"
                        aria-label="清空搜索"
                        onClick={() => setQuery("")}
                        className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                  <span className="hidden rounded border bg-muted/60 px-1.5 py-1 text-[10px] whitespace-nowrap text-muted-foreground md:inline-block">
                    ↑↓ 切人
                  </span>
                  <AddStudentDialog current={current} iconOnly />
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: "all", label: "全部", count: counts.all },
                      { id: "pending", label: "待过关", count: counts.pending },
                      { id: "attention", label: "需关注", count: counts.attention },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFilter(chip.id)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
                        filter === chip.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted",
                      )}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={cn(
                          "tabular-nums",
                          filter === chip.id ? "text-primary-foreground/85" : "text-muted-foreground",
                        )}
                      >
                        {chip.count}
                      </span>
                    </button>
                  ))}

                  {current.groups.length > 0 && (
                    <Select value={groupFilter} onValueChange={setGroupFilter}>
                      <SelectTrigger aria-label="按小组筛选" className="ml-auto h-7 w-24 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper">
                        <SelectItem value="all">全部小组</SelectItem>
                        {current.groups.map((g) => (
                          <SelectItem key={g.id} value={String(g.id)}>
                            {g.name}
                          </SelectItem>
                        ))}
                        <SelectItem value="none">未分组</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </div>

              {/* 全选与列表头 */}
              <div className="flex items-center justify-between border-b bg-muted/25 px-3 py-1.5 text-xs text-muted-foreground">
                <label
                  htmlFor="ledger-select-all"
                  className="inline-flex cursor-pointer items-center gap-2 select-none"
                >
                  <Checkbox
                    id="ledger-select-all"
                    checked={allChecked}
                    onCheckedChange={toggleCheckAll}
                    aria-label="全选当前筛选学生"
                  />
                  <span className="tabular-nums">全选当前（{filteredRows.length}）</span>
                </label>
                <span>待过 / 积分</span>
              </div>

              {/* 名单列表 */}
              <div className="min-h-0 flex-1 divide-y overflow-y-auto">
                {filteredRows.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">没有符合条件的学生</div>
                ) : (
                  filteredRows.map((s) => {
                    const isSelected = activeStudent?.id === s.id && !isMobile
                    const isChecked = activeChecked.includes(s.id)
                    const pending = s.facts.待过关 ?? 0
                    const weekNet = weeklyNetById.get(s.id) ?? 0
                    const seatLabel = seatLabelById.get(s.id)
                    const attention = attentionById.get(s.id)
                    return (
                      <div
                        key={s.id}
                        ref={(el) => {
                          if (el) rowRefs.current.set(s.id, el)
                          else rowRefs.current.delete(s.id)
                        }}
                        className={cn(
                          "relative flex items-center gap-2.5 px-3 py-2.5 transition-colors",
                          isSelected
                            ? "bg-primary/8 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-primary"
                            : "hover:bg-muted/40",
                        )}
                      >
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => toggleCheck(s.id)}
                          aria-label={`勾选 ${s.name}`}
                        />
                        <button
                          type="button"
                          onClick={() => onSelectStudent(s.id)}
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0">
                            <div className="flex items-baseline gap-1.5">
                              <span className="truncate text-sm font-medium text-foreground">{s.name}</span>
                              <span className="text-xs text-muted-foreground tabular-nums">{s.studentNo}</span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                              <span>{s.groupName ?? "未分组"}</span>
                              {seatLabel && (
                                <>
                                  <span aria-hidden>·</span>
                                  <span>{seatLabel}</span>
                                </>
                              )}
                            </div>
                            {attention?.needsAttention && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {attention.reasons.map((reason) => (
                                  <span
                                    key={reason.kind}
                                    className="inline-flex items-center rounded bg-warning/12 px-1.5 py-0.5 text-[10px] font-medium text-warning"
                                  >
                                    {reason.label}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
                            {pending > 0 && (
                              <Badge variant="warning" className="h-5 px-1.5 text-[11px]">
                                待过{pending}
                              </Badge>
                            )}
                            <Delta n={weekNet} className="min-w-6 text-right font-medium" />
                          </div>
                        </button>
                      </div>
                    )
                  })
                )}
              </div>

              {/* 多选批量操作条 */}
              {activeChecked.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t bg-card px-3 py-2.5 shadow-xs">
                  <span className="text-xs font-medium tabular-nums">已选 {activeChecked.length} 人</span>
                  <div className="ml-auto flex items-center gap-1.5">
                    <Button
                      size="xs"
                      onClick={() => openQuickPoints({ classCode: current.code, studentIds: activeChecked })}
                      className="h-7 gap-1 px-2.5 text-xs"
                    >
                      <Plus className="size-3.5" />
                      批量记分
                    </Button>
                    {current.groups.length > 0 && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="xs" variant="outline" className="h-7 gap-1 px-2 text-xs">
                            <Users className="size-3" />
                            调组
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {current.groups.map((g) => (
                            <DropdownMenuItem
                              key={g.id}
                              onSelect={() =>
                                setGroup.mutate(
                                  { class: current.code, students: activeChecked, group: g.id },
                                  { onSuccess: () => setCheckedIds([]) },
                                )
                              }
                            >
                              调入 {g.name}
                            </DropdownMenuItem>
                          ))}
                          <DropdownMenuItem
                            onSelect={() =>
                              setGroup.mutate(
                                { class: current.code, students: activeChecked, group: null },
                                { onSuccess: () => setCheckedIds([]) },
                              )
                            }
                          >
                            移出分组
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setCheckedIds([])}
                      className="h-7 px-2 text-xs text-muted-foreground"
                    >
                      取消
                    </Button>
                  </div>
                </div>
              )}
            </aside>

            {/* 可拖拽分隔条 */}
            <button
              type="button"
              aria-label="拖动调整名单栏宽度"
              onMouseDown={() => {
                dragging.current = true
                document.body.style.cursor = "col-resize"
              }}
              className="group hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-transparent transition-colors hover:bg-primary/15 md:flex"
            >
              <GripVertical className="size-3 text-muted-foreground/40 group-hover:text-primary" aria-hidden />
            </button>

            {/* 右栏常驻学生档案 */}
            <main className="hidden min-w-0 flex-1 overflow-y-auto p-5 lg:p-6 md:block">
              {activeStudent ? (
                <div className="mx-auto max-w-4xl">
                  <StudentProfilePanel
                    studentId={activeStudent.id}
                    seatLabel={seatLabelById.get(activeStudent.id)}
                    nav={{
                      index: Math.max(0, activeIndex),
                      total: filteredRows.length,
                      onPrev: () => stepStudent(-1),
                      onNext: () => stepStudent(1),
                    }}
                  />
                </div>
              ) : (
                <div className="flex h-full items-center justify-center">
                  <Empty>在左侧选择一名学生查看完整档案，支持 ↑↓ 方向键连续翻阅。</Empty>
                </div>
              )}
            </main>
          </div>
        )
      }
    </QueryState>
  )
}

function AddStudentDialog({ current, iconOnly }: { current: ClassSummary; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false)
  const [group, setGroup] = useState("__none__")
  const create = useOpMutation("students.create")

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const name = String(fd.get("name") ?? "").trim()
    const studentNo = String(fd.get("studentNo") ?? "").trim()
    if (!name || !studentNo || create.isPending) return
    create.mutate(
      {
        class: current.code,
        name,
        studentNo,
        group: group === "__none__" ? null : group,
      },
      {
        onSuccess: () => {
          setOpen(false)
          setGroup("__none__")
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {iconOnly ? (
          <Button size="icon" variant="outline" aria-label="新增学生" className="size-8 shrink-0">
            <UserPlus className="size-3.5" />
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="gap-1.5">
            <UserPlus className="size-3.5" />
            新增学生
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>新增学生到「{current.name}」</DialogTitle>
          <DialogDescription>只填教学必需字段：学号、姓名与可选小组。</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <Field className="gap-1.5">
            <FieldLabel htmlFor="add-stu-no">学号</FieldLabel>
            <Input
              id="add-stu-no"
              name="studentNo"
              placeholder="例如 70546"
              className="tabular-nums"
              autoFocus
              required
            />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="add-stu-name">姓名</FieldLabel>
            <Input id="add-stu-name" name="name" placeholder="例如 陆明远" required />
          </Field>
          {current.groups.length > 0 && (
            <Field className="gap-1.5">
              <FieldLabel htmlFor="add-stu-group">分组（可选）</FieldLabel>
              <Select value={group} onValueChange={setGroup}>
                <SelectTrigger id="add-stu-group">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="__none__">暂不分组</SelectItem>
                  {current.groups.map((g) => (
                    <SelectItem key={g.id} value={g.name}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" size="sm">
                取消
              </Button>
            </DialogClose>
            <Button type="submit" size="sm" disabled={create.isPending}>
              {create.isPending ? "保存中…" : "确认加入"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
