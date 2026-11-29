import { cn } from "cn"
import { Search, X } from "lucide-react"
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react"
import { RuleManager } from "@/modules/points/rule-manager"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/web/components/ui/dialog"
import { Input } from "@/web/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/web/components/ui/select"
import { useClasses } from "@/web/lib/class"
import { useOp, useOpMutation } from "@/web/lib/ops"
import type { QuickPointsPreset } from "@/web/lib/workspace-context"

const DELTA_CHOICES = [3, 2, 1, -1, -2, -3] as const

export function QuickPointsDialog({
  open,
  onOpenChange,
  preset,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  preset?: QuickPointsPreset
}) {
  const classes = useClasses()
  const rules = useOp("rules.list", { includeDisabled: false }, { enabled: open })
  const addPoints = useOpMutation("points.add")

  const [classCode, setClassCode] = useState<string>("")
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [query, setQuery] = useState("")
  const [selectedRuleId, setSelectedRuleId] = useState<number | null>(null)
  const [delta, setDelta] = useState<number>(1)
  const [note, setNote] = useState<string>("")
  const searchRef = useRef<HTMLInputElement>(null)

  const activeClass = useMemo(() => {
    const list = classes.data ?? []
    return list.find((c) => c.code === classCode) ?? list[0]
  }, [classes.data, classCode])

  const studentsQuery = useOp("students.list", { class: activeClass?.code }, { enabled: open && !!activeClass?.code })
  const groupsQuery = useOp("groups.list", { class: activeClass?.code ?? "" }, { enabled: open && !!activeClass?.code })

  const manualRules = useMemo(() => (rules.data ?? []).filter((r) => !r.autoTrigger && r.enabled), [rules.data])

  // 打开时同步预设
  useEffect(() => {
    if (!open) return
    const firstCode = preset?.classCode ?? classes.data?.[0]?.code ?? ""
    setClassCode(firstCode)
    setSelectedIds(preset?.studentIds ?? [])
    setQuery("")
    const dir = preset?.defaultDirection ?? 1
    setSelectedRuleId(null)
    setDelta(dir)
    setNote("")
  }, [open, preset, classes.data])

  // 如果打开时还没选原因，且存在常用规则，预选第一条同方向规则
  useEffect(() => {
    if (!open || selectedRuleId !== null || note.trim() !== "" || manualRules.length === 0) return
    const dir = preset?.defaultDirection ?? 1
    const match = manualRules.find((r) => (dir > 0 ? r.delta > 0 : r.delta < 0)) ?? manualRules[0]
    if (match) {
      setSelectedRuleId(match.id)
      setDelta(match.delta)
      setNote(match.name)
    }
  }, [open, manualRules, preset?.defaultDirection, selectedRuleId, note])

  const allStudents = studentsQuery.data?.rows ?? []
  const studentById = useMemo(() => new Map(allStudents.map((s) => [s.id, s])), [allStudents])

  const filteredStudents = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allStudents.slice(0, 12)
    return allStudents
      .filter((s) => s.name.toLowerCase().includes(q) || s.studentNo.toLowerCase().includes(q))
      .slice(0, 18)
  }, [allStudents, query])

  function toggleStudent(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  function toggleGroup(memberIds: number[]) {
    if (memberIds.length === 0) return
    setSelectedIds((prev) => {
      const allSelected = memberIds.every((id) => prev.includes(id))
      if (allSelected) return prev.filter((id) => !memberIds.includes(id))
      const merged = new Set(prev)
      for (const id of memberIds) merged.add(id)
      return [...merged]
    })
  }

  function pickRule(rule: { id: number; name: string; delta: number }) {
    setSelectedRuleId(rule.id)
    setDelta(rule.delta)
    setNote(rule.name)
  }

  function submit(e?: FormEvent) {
    e?.preventDefault()
    if (!activeClass || selectedIds.length === 0 || delta === 0 || addPoints.isPending) return
    const matchedRule = manualRules.find((r) => r.id === selectedRuleId && r.name === note.trim() && r.delta === delta)
    if (!matchedRule && !note.trim()) return

    addPoints.mutate(
      matchedRule
        ? { class: activeClass.code, students: selectedIds, rule: matchedRule.id }
        : { class: activeClass.code, students: selectedIds, delta, note: note.trim() },
      {
        onSuccess: () => onOpenChange(false),
      },
    )
  }

  const canSubmit = !!activeClass && selectedIds.length > 0 && delta !== 0 && !!note.trim() && !addPoints.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="border-b px-5 py-4 pr-12">
          <div className="flex items-center justify-between gap-2">
            <div>
              <DialogTitle className="text-base font-semibold">极速记分</DialogTitle>
              <DialogDescription className="mt-0.5 text-xs">
                选人或整组，点一下原因即可入账；点错可在顶部提示条一键撤销。
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={submit} className="max-h-[78dvh] overflow-y-auto">
          {/* 第 1 步：选学生或小组 */}
          <div className="space-y-3 border-b px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">第 1 步 · 选学生或学习小组</span>
              {(classes.data?.length ?? 0) > 1 && (
                <fieldset className="flex flex-wrap gap-1 border-0 p-0" aria-label="选择班级">
                  {(classes.data ?? []).map((cls) => (
                    <button
                      key={cls.code}
                      type="button"
                      onClick={() => {
                        if (cls.code !== activeClass?.code) {
                          setClassCode(cls.code)
                          setSelectedIds([])
                          setQuery("")
                        }
                      }}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                        activeClass?.code === cls.code
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted",
                      )}
                    >
                      {cls.name}
                    </button>
                  ))}
                </fieldset>
              )}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && query.trim() && filteredStudents.length === 1) {
                    e.preventDefault()
                    toggleStudent(filteredStudents[0].id)
                    setQuery("")
                  }
                }}
                placeholder="输入姓名或学号搜索，回车选中…"
                aria-label="搜索学生"
                className="h-9 pl-8 text-sm"
              />
              {query && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setQuery("")}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            {/* 整组快选 */}
            {(groupsQuery.data?.length ?? 0) > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">整组选择：</span>
                {(groupsQuery.data ?? []).map((g) => {
                  const memberIds = g.members.map((m) => m.id)
                  const allSelected = memberIds.length > 0 && memberIds.every((id) => selectedIds.includes(id))
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGroup(memberIds)}
                      className={cn(
                        "rounded-md border px-2 py-1 text-xs font-medium transition-colors",
                        allSelected
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-card text-foreground hover:bg-muted",
                      )}
                    >
                      {g.name}
                    </button>
                  )
                })}
              </div>
            )}

            {/* 学生候选芯片 */}
            <div className="flex flex-wrap gap-1.5">
              {filteredStudents.map((s) => {
                const picked = selectedIds.includes(s.id)
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleStudent(s.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                      picked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {s.name}
                  </button>
                )
              })}
              {filteredStudents.length === 0 && <span className="text-xs text-muted-foreground">没有匹配的学生</span>}
            </div>

            {/* 已选学生列表 */}
            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-muted/50 px-2.5 py-2">
                <span className="text-xs font-medium text-muted-foreground">已选 {selectedIds.length} 人：</span>
                {selectedIds.slice(0, 8).map((id) => {
                  const s = studentById.get(id)
                  return (
                    <Badge key={id} variant="secondary" className="gap-1 pr-1 font-normal">
                      {s?.name ?? `#${id}`}
                      <button
                        type="button"
                        aria-label={`移除 ${s?.name ?? id}`}
                        onClick={() => toggleStudent(id)}
                        className="rounded-full p-0.5 hover:bg-muted"
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  )
                })}
                {selectedIds.length > 8 && (
                  <span className="text-xs text-muted-foreground">等 {selectedIds.length} 人</span>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="ml-auto text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  清空
                </button>
              </div>
            )}
          </div>

          {/* 第 2 步：选常用原因或自定义 */}
          <div className="space-y-3 px-5 py-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">第 2 步 · 点常用原因或自定义</span>
              <RuleManager defaultDirection={delta < 0 ? -1 : 1} />
            </div>

            {manualRules.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {manualRules.map((rule) => {
                  const active = selectedRuleId === rule.id && note === rule.name && delta === rule.delta
                  const positive = rule.delta > 0
                  return (
                    <button
                      key={rule.id}
                      type="button"
                      onClick={() => pickRule(rule)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : positive
                            ? "border-border bg-card text-foreground hover:border-success/40 hover:bg-success/5"
                            : "border-border bg-card text-foreground hover:border-destructive/40 hover:bg-destructive/5",
                      )}
                    >
                      <span
                        className={cn(
                          "tabular-nums",
                          active ? "text-primary-foreground" : positive ? "text-success" : "text-destructive",
                        )}
                      >
                        {positive ? `+${rule.delta}` : rule.delta}
                      </span>
                      <span>{rule.name}</span>
                    </button>
                  )
                })}
              </div>
            )}

            <div className="flex items-center gap-2">
              <Select
                value={String(delta)}
                onValueChange={(v) => {
                  const n = Number(v)
                  if (Number.isInteger(n) && n !== 0) {
                    setDelta(n)
                    setSelectedRuleId(null)
                  }
                }}
              >
                <SelectTrigger aria-label="分值" className="w-24 shrink-0 tabular-nums">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {DELTA_CHOICES.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n > 0 ? `+${n} 分` : `${n} 分`}
                    </SelectItem>
                  ))}
                  {!DELTA_CHOICES.includes(delta as (typeof DELTA_CHOICES)[number]) && (
                    <SelectItem value={String(delta)}>{delta > 0 ? `+${delta} 分` : `${delta} 分`}</SelectItem>
                  )}
                </SelectContent>
              </Select>
              <Input
                value={note}
                onChange={(e) => {
                  setNote(e.target.value)
                  setSelectedRuleId(null)
                }}
                placeholder="填写加扣分原因（如 课堂发言 / 上课讲话）"
                aria-label="记分原因"
                maxLength={200}
                className="flex-1"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t bg-muted/25 px-5 py-3">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" size="sm" disabled={!canSubmit} className="min-w-32 tabular-nums">
              {addPoints.isPending
                ? "保存中…"
                : `确认记分（${selectedIds.length} 人 · ${delta > 0 ? `+${delta}` : delta}）`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
