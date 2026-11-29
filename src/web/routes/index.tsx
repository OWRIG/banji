import { createFileRoute, Link } from "@tanstack/react-router"
import { cn } from "cn"
import { AlertCircle, Check, ChevronDown, ChevronRight, ClipboardCheck, Plus, Sparkles } from "lucide-react"
import { type FormEvent, useMemo, useState } from "react"
import { type Mark, marks } from "@/modules/checks/shared"
import type { OpData } from "@/server/registry"
import { fmt, pct } from "@/shared/format"
import { Empty, QueryState } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Card } from "@/web/components/ui/card"
import { Checkbox } from "@/web/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/web/components/ui/dialog"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { useClasses } from "@/web/lib/class"
import { useOp, useOpMutation } from "@/web/lib/ops"
import { useSubjectFilter } from "@/web/lib/subject-pref"
import { useWorkspace } from "@/web/lib/workspace-context"

export const Route = createFileRoute("/")({ component: TodayPage })

const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"] as const

function formatTodayHeading(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number)
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1)
  return `${y}年${m}月${d}日 · ${WEEKDAYS[dt.getDay()]}`
}

function readClassOpen(code: string) {
  try {
    return localStorage.getItem(`banji.today.open.${code}`) !== "false"
  } catch {
    return true
  }
}

function writeClassOpen(code: string, open: boolean) {
  try {
    localStorage.setItem(`banji.today.open.${code}`, String(open))
  } catch {
    // ignore
  }
}

function TodayPage() {
  const brief = useOp("brief.today", {})
  const classes = useClasses()
  const recentChecks = useOp("checks.list", { limit: 12 })

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 lg:px-6 lg:py-6">
      <QueryState query={brief}>
        {(data) =>
          data.classes.length === 0 ? (
            <FirstRunOnboarding />
          ) : (
            <TodayBoard
              brief={data}
              classCounts={new Map((classes.data ?? []).map((c) => [c.code, c.studentCount]))}
              recentChecks={recentChecks.data ?? []}
            />
          )
        }
      </QueryState>
    </div>
  )
}

function FirstRunOnboarding() {
  const [open, setOpen] = useState(false)
  const createClass = useOpMutation("classes.create")

  function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const code = String(fd.get("code") ?? "").trim()
    const name = String(fd.get("name") ?? "").trim()
    if (!code || !name) return
    createClass.mutate({ code, name }, { onSuccess: () => setOpen(false) })
  }

  return (
    <Card className="mx-auto max-w-xl p-6">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold tracking-tight">开始使用班级工作台</h1>
        <p className="text-sm text-muted-foreground">
          先建一个班级，或前往「设置 → 导入名册」一次性导入班级和学生名单，就可以开始登记默写、记分与排座。
        </p>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link to="/settings" hash="import-roster">
            导入名册
          </Link>
        </Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">
              新建空班级
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>新建班级</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleCreate} className="space-y-3">
              <Field className="gap-1.5">
                <FieldLabel htmlFor="first-cls-code">班级代号</FieldLabel>
                <Input id="first-cls-code" name="code" placeholder="例如 705" required autoFocus />
              </Field>
              <Field className="gap-1.5">
                <FieldLabel htmlFor="first-cls-name">班级名称</FieldLabel>
                <Input id="first-cls-name" name="name" placeholder="例如 七5班" required />
              </Field>
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline" size="sm">
                    取消
                  </Button>
                </DialogClose>
                <Button type="submit" size="sm" disabled={createClass.isPending}>
                  创建
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </Card>
  )
}

type BriefData = OpData<"brief.today">
type PendingItem = NonNullable<BriefData["sections"]["checks"]>["pending"][number]

function TodayBoard({
  brief,
  classCounts,
  recentChecks,
}: {
  brief: BriefData
  classCounts: Map<string, number>
  recentChecks: OpData<"checks.list">
}) {
  const { openNewCheck, openStudentSheet } = useWorkspace()
  const clearPending = useOpMutation("pending.clear")

  const [classFilter, setClassFilter] = useState<string>("")
  const [preferredSubject, setPreferredSubject] = useSubjectFilter()
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([])
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(brief.byClass.map((entry) => [entry.class.code, readClassOpen(entry.class.code)])),
  )

  const allPending = brief.sections.checks?.pending ?? []

  // 提取待过关里出现的学科；如果记住的学科不在当前待过关中，自动回退全部
  const pendingSubjects = useMemo(() => [...new Set(allPending.map((p) => p.check.subject))], [allPending])
  const activeSubject = preferredSubject && pendingSubjects.includes(preferredSubject) ? preferredSubject : ""

  const filteredPending = useMemo(
    () =>
      allPending.filter(
        (item) =>
          (!classFilter || item.classCode === classFilter) && (!activeSubject || item.check.subject === activeSubject),
      ),
    [allPending, classFilter, activeSubject],
  )

  // 按学生聚合待过关项（一人可能欠 1~N 项）
  const groupedPending = useMemo(() => {
    const map = new Map<
      number,
      {
        student: PendingItem["student"]
        classCode: string
        className: string
        items: PendingItem[]
      }
    >()
    for (const item of filteredPending) {
      const existing = map.get(item.student.id)
      if (existing) existing.items.push(item)
      else {
        map.set(item.student.id, {
          student: item.student,
          classCode: item.classCode,
          className: item.className,
          items: [item],
        })
      }
    }
    return [...map.values()]
  }, [filteredPending])

  // 计算顶部核心数字
  const totalPendingStudents = useMemo(() => new Set(allPending.map((p) => p.student.id)).size, [allPending])

  const todayChecksByClass = useMemo(
    () =>
      brief.byClass.map(({ class: cls, sections }) => {
        const checks = sections.checks?.todayChecks ?? []
        const totalStudents = classCounts.get(cls.code) ?? 0
        const unrecorded = checks.reduce((sum, c) => sum + Math.max(0, c.unrecorded ?? 0), 0)
        return { cls, checks, totalStudents, unrecorded }
      }),
    [brief.byClass, classCounts],
  )

  const totalTodayUnrecorded = todayChecksByClass.reduce((sum, row) => sum + row.unrecorded, 0)
  const totalTodayChecks = todayChecksByClass.reduce((sum, row) => sum + row.checks.length, 0)

  // 最近检查中不是今天的，作为快捷续录参考
  const recentUnfinished = useMemo(() => {
    const todayIds = new Set(todayChecksByClass.flatMap((r) => r.checks.map((c) => c.id)))
    return recentChecks
      .filter((c) => !todayIds.has(c.id))
      .filter((c) => {
        const total = classCounts.get(c.classCode) ?? 0
        return total > 0 && c.stats.entered < total
      })
      .slice(0, 4)
  }, [recentChecks, todayChecksByClass, classCounts])

  // 选中状态清洗
  const visibleStudentIds = useMemo(() => new Set(groupedPending.map((g) => g.student.id)), [groupedPending])
  const activeSelected = useMemo(
    () => selectedStudentIds.filter((id) => visibleStudentIds.has(id)),
    [selectedStudentIds, visibleStudentIds],
  )
  const allVisibleSelected = groupedPending.length > 0 && activeSelected.length === groupedPending.length

  function toggleStudent(studentId: number) {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId],
    )
  }

  function toggleSelectAll() {
    if (allVisibleSelected) {
      setSelectedStudentIds([])
    } else {
      setSelectedStudentIds(groupedPending.map((g) => g.student.id))
    }
  }

  function batchClearSelected() {
    const ids = groupedPending
      .filter((g) => activeSelected.includes(g.student.id))
      .flatMap((g) => g.items.map((i) => i.resultId))
    if (ids.length === 0) return
    clearPending.mutate(
      { resultIds: ids },
      {
        onSuccess: () => setSelectedStudentIds([]),
      },
    )
  }

  function toggleClassCard(code: string) {
    setOpenMap((prev) => {
      const next = !(prev[code] ?? true)
      writeClassOpen(code, next)
      return { ...prev, [code]: next }
    })
  }

  return (
    <div className="space-y-5">
      {/* 顶部清账摘要条 */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{formatTodayHeading(brief.date)}</h1>
            <p className="mt-1 text-xs text-muted-foreground">清账台直接销账，所有操作支持撤销</p>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-7">
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 tabular-nums">
              <span className={cn("text-2xl font-semibold", totalPendingStudents > 0 && "text-warning")}>
                {totalPendingStudents}
              </span>
              <span className="text-xs text-muted-foreground">待过关人数</span>
            </div>
            <div className="hidden h-6 w-px bg-border sm:block" aria-hidden />
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 tabular-nums">
              <span className="text-2xl font-semibold">{totalTodayUnrecorded}</span>
              <span className="text-xs text-muted-foreground">今日待录</span>
            </div>
            <div className="hidden h-6 w-px bg-border sm:block" aria-hidden />
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 tabular-nums">
              <span className="text-2xl font-semibold">{totalTodayChecks}</span>
              <span className="text-xs text-muted-foreground">今日检查</span>
            </div>
          </div>
        </div>
      </Card>

      {/* 今天要录的表 */}
      {brief.sections.checks && (
        <Card className="overflow-hidden p-0">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <ClipboardCheck className="size-4 text-muted-foreground" aria-hidden />
              今天要录的表
            </h2>
            <Button size="xs" variant="ghost" onClick={() => openNewCheck()} className="gap-1 text-xs">
              <Plus className="size-3.5" aria-hidden />
              新建默写/背书
            </Button>
          </div>

          <div className="divide-y">
            {todayChecksByClass.map(({ cls, checks, totalStudents, unrecorded }) => {
              const isOpen = openMap[cls.code] ?? true
              return (
                <div key={cls.code}>
                  <button
                    type="button"
                    onClick={() => toggleClassCard(cls.code)}
                    className="flex w-full items-center justify-between gap-2 bg-muted/25 px-4 py-2.5 text-left transition-colors hover:bg-muted/45 sm:px-5"
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      {isOpen ? (
                        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
                      ) : (
                        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                      )}
                      <span>{cls.name}</span>
                      <span className="text-xs font-normal text-muted-foreground tabular-nums">{totalStudents} 人</span>
                    </span>
                    {checks.length === 0 ? (
                      <span className="text-xs text-muted-foreground">今天还没有新建表</span>
                    ) : unrecorded > 0 ? (
                      <Badge variant="warning" className="tabular-nums">
                        还差 {unrecorded} 人未录
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="bg-success/10 text-success">
                        今日已全部录完
                      </Badge>
                    )}
                  </button>

                  {isOpen && (
                    <div className="divide-y px-4 sm:px-5">
                      {checks.length === 0 ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs text-muted-foreground">
                          <span>今天暂无待录检查</span>
                          <div className="flex items-center gap-2">
                            <Button size="xs" variant="outline" onClick={() => openNewCheck({ classCode: cls.code })}>
                              为{cls.name}新建检查
                            </Button>
                            <Button asChild size="xs" variant="ghost">
                              <Link to="/classes/$code" params={{ code: cls.code }} search={{ tab: "checks" }}>
                                查看历史检查
                              </Link>
                            </Button>
                          </div>
                        </div>
                      ) : (
                        checks.map((c) => {
                          const total = Math.max(totalStudents, c.stats.entered)
                          const done = (c.unrecorded ?? 0) === 0 && total > 0
                          const ratio = total > 0 ? Math.min(100, Math.round((c.stats.entered / total) * 100)) : 0
                          return (
                            <div
                              key={c.id}
                              className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Link
                                    to="/checks/$id"
                                    params={{ id: String(c.id) }}
                                    className="font-medium underline-offset-4 hover:underline"
                                  >
                                    {c.title}
                                  </Link>
                                  <Badge variant="outline" className="font-normal">
                                    {c.subject}
                                  </Badge>
                                  <span className="text-xs text-muted-foreground tabular-nums">
                                    {c.stats.entered} / {total}
                                  </span>
                                  {done && (
                                    <Badge variant="secondary" className="bg-success/10 text-success">
                                      已完成
                                    </Badge>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-3">
                                  <div className="h-1.5 w-36 overflow-hidden rounded-full bg-muted">
                                    <div
                                      className={cn(
                                        "h-full rounded-full transition-all",
                                        done ? "bg-success" : "bg-primary",
                                      )}
                                      style={{ width: `${ratio}%` }}
                                    />
                                  </div>
                                  {!done && c.missingDeadline ? (
                                    <span className="inline-flex items-center gap-1 text-xs text-warning">
                                      <AlertCircle className="size-3.5 shrink-0" aria-hidden />
                                      今晚 24:00 未登记将自动扣分
                                    </span>
                                  ) : done ? (
                                    <span className="text-xs text-muted-foreground tabular-nums">
                                      {c.stats.avg != null ? `均分 ${fmt(c.stats.avg)} · ` : ""}
                                      {c.requirePass ? `达标率 ${pct(c.stats.passRate)}` : `已录 ${c.stats.entered} 人`}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                              <Button
                                asChild
                                size="sm"
                                variant={done ? "outline" : "default"}
                                className="shrink-0 max-sm:w-full"
                              >
                                <Link to="/checks/$id" params={{ id: String(c.id) }}>
                                  {done ? "查看 / 补录" : "继续登记"}
                                </Link>
                              </Button>
                            </div>
                          )
                        })
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {recentUnfinished.length > 0 && (
            <div className="border-t bg-muted/15 px-4 py-2.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground">近期未录完：</span>
                {recentUnfinished.map((c) => {
                  const total = classCounts.get(c.classCode) ?? 0
                  return (
                    <Link
                      key={c.id}
                      to="/checks/$id"
                      params={{ id: String(c.id) }}
                      className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-foreground transition-colors hover:border-primary/40 hover:bg-accent"
                    >
                      <span className="text-muted-foreground">{c.className}</span>
                      <span className="font-medium">{c.title}</span>
                      <span className="text-muted-foreground tabular-nums">
                        {c.stats.entered}/{total}
                      </span>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* 待过关追账清单 */}
      {brief.sections.checks && (
        <Card className="overflow-hidden p-0">
          <div className="flex flex-col gap-2.5 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-center gap-2">
              <Check className="size-4 text-muted-foreground" aria-hidden />
              <h2 className="text-sm font-semibold">待过关追账清单</h2>
              <Badge variant={groupedPending.length > 0 ? "warning" : "secondary"} className="tabular-nums">
                {groupedPending.length} 人
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* 班级筛选 */}
              {brief.classes.length > 1 && (
                <fieldset className="flex flex-wrap gap-1 border-0 p-0" aria-label="按班级筛选待过关">
                  <button
                    type="button"
                    onClick={() => setClassFilter("")}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                      classFilter === ""
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    全部班级
                  </button>
                  {brief.classes.map((cls) => (
                    <button
                      key={cls.code}
                      type="button"
                      onClick={() => setClassFilter(cls.code)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                        classFilter === cls.code
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted",
                      )}
                    >
                      {cls.name}
                    </button>
                  ))}
                </fieldset>
              )}

              {/* 学科筛选（记住选择） */}
              {pendingSubjects.length > 1 && (
                <fieldset className="flex flex-wrap gap-1 border-0 p-0" aria-label="按学科筛选待过关">
                  <button
                    type="button"
                    onClick={() => setPreferredSubject("")}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                      activeSubject === ""
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    全部学科
                  </button>
                  {pendingSubjects.map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => setPreferredSubject(sub)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                        activeSubject === sub
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted",
                      )}
                    >
                      {sub}
                    </button>
                  ))}
                </fieldset>
              )}
            </div>
          </div>

          {groupedPending.length === 0 ? (
            <div className="p-6">
              <Empty>
                {allPending.length === 0
                  ? "所有检查均已过关，当前没有待追账的学生。"
                  : "当前筛选条件下没有待过关学生。"}
              </Empty>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/25 px-4 py-2 sm:px-5">
                <label
                  htmlFor="today-select-all-pending"
                  className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none"
                >
                  <Checkbox
                    id="today-select-all-pending"
                    checked={allVisibleSelected}
                    onCheckedChange={toggleSelectAll}
                    aria-label="全选当前待过关学生"
                  />
                  <span>全选当前 {groupedPending.length} 人</span>
                </label>
                <Button
                  size="xs"
                  disabled={activeSelected.length === 0 || clearPending.isPending}
                  onClick={batchClearSelected}
                  className="h-7 gap-1 px-3 text-xs tabular-nums"
                >
                  <Check className="size-3.5" aria-hidden />
                  批量销账（已选 {activeSelected.length} 人）
                </Button>
              </div>

              <ul className="divide-y">
                {groupedPending.map((group) => {
                  const checked = activeSelected.includes(group.student.id)
                  return (
                    <li
                      key={group.student.id}
                      className={cn(
                        "flex flex-col gap-3 px-4 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-5",
                        checked && "bg-primary/5",
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleStudent(group.student.id)}
                          aria-label={`选择 ${group.student.name}`}
                          className="mt-1"
                        />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <button
                              type="button"
                              onClick={() => openStudentSheet({ id: group.student.id, name: group.student.name })}
                              className="text-sm font-semibold text-foreground underline-offset-4 hover:underline"
                            >
                              {group.student.name}
                            </button>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {group.className} · {group.student.studentNo}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {group.items.map((item) => (
                              <span
                                key={item.resultId}
                                className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-muted/35 px-2 py-1 text-xs"
                              >
                                <span className="text-muted-foreground">{item.check.subject}</span>
                                <Link
                                  to="/checks/$id"
                                  params={{ id: String(item.check.id) }}
                                  className="truncate font-medium underline-offset-4 hover:underline"
                                >
                                  {item.check.title}
                                </Link>
                                <span className="font-medium whitespace-nowrap text-warning tabular-nums">
                                  {item.score != null
                                    ? `${fmt(item.score)}分`
                                    : (marks[item.mark as Mark] ?? item.mark)}
                                  {item.score != null ? `（过关线 ${fmt(item.check.passLine)}）` : ""}
                                </span>
                                {group.items.length > 1 && (
                                  <button
                                    type="button"
                                    disabled={clearPending.isPending}
                                    onClick={() => clearPending.mutate({ resultIds: [item.resultId] })}
                                    className="ml-0.5 rounded px-1 text-primary hover:bg-primary/10"
                                    title={`仅销账「${item.check.title}」`}
                                  >
                                    销
                                  </button>
                                )}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        disabled={clearPending.isPending}
                        onClick={() => clearPending.mutate({ resultIds: group.items.map((i) => i.resultId) })}
                        className="shrink-0 gap-1.5 max-sm:ml-7 max-sm:w-fit"
                      >
                        <Check className="size-3.5" aria-hidden />
                        已过关
                      </Button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </Card>
      )}

      {/* 最近考试快捷条 */}
      {brief.byClass.some((b) => (b.sections.exams?.recent.length ?? 0) > 0) && (
        <Card className="p-4 sm:px-5">
          <div className="mb-2.5 flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="size-4 text-muted-foreground" aria-hidden />
            最近考试分析
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {brief.byClass.flatMap(({ class: cls, sections }) =>
              (sections.exams?.recent ?? []).slice(0, 2).map((exam) => (
                <Link
                  key={exam.id}
                  to="/exams/$id"
                  params={{ id: String(exam.id) }}
                  search={{ tab: "analysis" }}
                  className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2.5 text-sm transition-colors hover:border-primary/40 hover:bg-muted/35"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      {cls.name} · {exam.title}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                      {exam.subjects.join(" / ")}
                      {exam.date ? ` · ${exam.date}` : ""}
                    </div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              )),
            )}
          </div>
        </Card>
      )}
    </div>
  )
}
