import { useNavigate } from "@tanstack/react-router"
import { cn } from "cn"
import { CalendarCheck2, CornerDownLeft, School, Search, Settings, User } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { Delta } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/web/components/ui/dialog"
import { useClasses } from "@/web/lib/class"
import { useOp } from "@/web/lib/ops"

type CommandItem =
  | {
      kind: "student"
      key: string
      id: number
      name: string
      studentNo: string
      classCode: string
      className: string
      groupName: string | null
      pending: number
      points: number
    }
  | {
      kind: "nav"
      key: string
      label: string
      hint: string
      to: string
      params?: Record<string, string>
      search?: Record<string, string>
      icon: "today" | "class" | "settings"
    }

export function StudentCommandDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate()
  const classes = useClasses()
  const students = useOp("students.list", {}, { enabled: open })
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, onOpenChange])

  useEffect(() => {
    if (open) {
      setQuery("")
      setActiveIndex(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase()
    const rows = students.data?.rows ?? []
    const matchedStudents: CommandItem[] = rows
      .filter((s) =>
        q
          ? s.name.toLowerCase().includes(q) ||
            s.studentNo.toLowerCase().includes(q) ||
            s.className.toLowerCase().includes(q) ||
            s.classCode.toLowerCase().includes(q)
          : true,
      )
      .slice(0, q ? 20 : 8)
      .map((s) => ({
        kind: "student",
        key: `student:${s.id}`,
        id: s.id,
        name: s.name,
        studentNo: s.studentNo,
        classCode: s.classCode,
        className: s.className,
        groupName: s.groupName,
        pending: s.facts.待过关 ?? 0,
        points: s.facts.积分 ?? 0,
      }))

    const navCandidates: Extract<CommandItem, { kind: "nav" }>[] = [
      { kind: "nav", key: "nav:today", label: "今天 · 清账台", hint: "每日待录与待过关销账", to: "/", icon: "today" },
      ...(classes.data ?? []).map(
        (c): Extract<CommandItem, { kind: "nav" }> => ({
          kind: "nav",
          key: `nav:class:${c.code}`,
          label: `${c.name} · 学生台账`,
          hint: `${c.studentCount} 人`,
          to: "/classes/$code",
          params: { code: c.code },
          search: { tab: "roster" },
          icon: "class",
        }),
      ),
      {
        kind: "nav",
        key: "nav:settings",
        label: "设置与工具",
        hint: "备份、规则、模块、AI 令牌",
        to: "/settings",
        icon: "settings",
      },
    ]
    const navItems = navCandidates.filter(
      (item) => !q || item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q),
    )

    return [...matchedStudents, ...navItems]
  }, [students.data, classes.data, query])

  const clampedIndex = items.length === 0 ? 0 : Math.min(activeIndex, items.length - 1)

  function selectItem(item: CommandItem) {
    onOpenChange(false)
    if (item.kind === "student") {
      void navigate({
        to: "/classes/$code",
        params: { code: item.classCode },
        search: { tab: "roster", student: item.id },
      })
      return
    }
    if (item.to === "/classes/$code" && item.params?.code) {
      void navigate({
        to: "/classes/$code",
        params: { code: item.params.code },
        search: { tab: "roster" },
      })
      return
    }
    void navigate({ to: item.to as "/" | "/settings" })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogTitle className="sr-only">跨班找学生与页面跳转</DialogTitle>
        <DialogDescription className="sr-only">输入姓名、学号或班级名，直接打开学生档案。</DialogDescription>
        <div className="flex items-center gap-2 border-b px-3.5 py-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault()
                setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0))
              } else if (e.key === "ArrowUp") {
                e.preventDefault()
                setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0))
              } else if (e.key === "Enter" && items[clampedIndex]) {
                e.preventDefault()
                selectItem(items[clampedIndex])
              }
            }}
            placeholder="跨班搜学生姓名、学号，或跳转页面…"
            aria-label="跨班搜学生"
            className="h-7 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground sm:inline-block">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5" role="listbox" aria-label="搜索结果">
          {items.length === 0 ? (
            <div className="px-3 py-8 text-center text-sm text-muted-foreground">没有找到匹配的学生或页面</div>
          ) : (
            <div className="space-y-0.5">
              {items.map((item, idx) => {
                const active = idx === clampedIndex
                if (item.kind === "student") {
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectItem(item)}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors",
                        active ? "bg-accent text-accent-foreground" : "hover:bg-muted/60",
                      )}
                    >
                      <User className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="font-medium">{item.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{item.studentNo}</span>
                      <span className="text-xs text-muted-foreground">
                        {item.className}
                        {item.groupName ? ` · ${item.groupName}` : ""}
                      </span>
                      <span className="ml-auto flex items-center gap-2 text-xs tabular-nums">
                        {item.pending > 0 && <Badge variant="warning">待过 {item.pending}</Badge>}
                        <Delta n={item.points} />
                      </span>
                    </button>
                  )
                }
                const Icon = item.icon === "today" ? CalendarCheck2 : item.icon === "class" ? School : Settings
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectItem(item)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors",
                      active ? "bg-accent text-accent-foreground" : "hover:bg-muted/60",
                    )}
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="font-medium">{item.label}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{item.hint}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t bg-muted/25 px-3.5 py-2 text-[11px] text-muted-foreground">
          <span>↑↓ 选择 · Enter 打开档案</span>
          <span className="inline-flex items-center gap-1">
            <CornerDownLeft className="size-3" /> 直达台账
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
