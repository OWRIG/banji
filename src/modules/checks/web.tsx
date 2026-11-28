import { Link } from "@tanstack/react-router"
import { cn } from "cn"
import { useRef, useState } from "react"
import type { ProfileSections } from "@/server/registry"
import { fmt, pct } from "@/shared/format"
import { ActionMenu } from "@/web/components/action-menu"
import { Empty, SectionCard, Stat } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Card, CardContent } from "@/web/components/ui/card"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/web/components/ui/dialog"
import { Input } from "@/web/components/ui/input"
import { Label } from "@/web/components/ui/label"
import { useOp, useOpMutation } from "@/web/lib/ops"
import type { WebModule } from "@/web/modules"
import { type CheckKind, type CheckMode, checkKinds, type Mark, marks, modeMarks, resultText } from "./shared"

// 「默写过关」模块的网页部分：导航、首页卡片、学生档案卡片。页面在 src/web/routes/checks/ 和 pending.tsx。

export const checksWeb: WebModule = {
  id: "checks",
  nav: [
    { to: "/checks", label: "默写过关" },
    { to: "/pending", label: "待过关" },
  ],

  HomeActions: () => {
    const modules = useOp("modules.list", {})
    if (!modules.data?.find((m) => m.id === "checks")?.enabled) return null
    return (
      <Button asChild size="sm">
        <Link to="/checks" search={{ new: true }}>
          记默写
        </Link>
      </Button>
    )
  },

  HomeCard: ({ brief }) => {
    const data = brief.sections.checks
    if (!data) return null
    return (
      <>
        {brief.classes.length > 0 && (
          <div className="grid gap-3 lg:grid-cols-2">
            {brief.classes.map((c) => {
              const pending = data.pending.filter((p) => p.classCode === c.code)
              const byStudent = new Map<number, { name: string; items: typeof pending }>()
              for (const p of pending) {
                const e = byStudent.get(p.student.id) ?? { name: p.student.name, items: [] }
                e.items.push(p)
                byStudent.set(p.student.id, e)
              }
              return (
                <SectionCard
                  key={c.code}
                  title={
                    <>
                      {c.name} 待过关{" "}
                      <Badge variant={pending.length ? "warning" : "secondary"} className="align-middle tabular-nums">
                        {pending.length}
                      </Badge>
                    </>
                  }
                  actions={
                    <Button asChild variant="ghost">
                      <Link to="/pending" search={{ class: c.code }}>
                        去处理 →
                      </Link>
                    </Button>
                  }
                >
                  {byStudent.size === 0 ? (
                    <p className="text-sm text-muted-foreground">✓ 没有待过关学生</p>
                  ) : (
                    <ul className="space-y-1.5 text-sm">
                      {[...byStudent.entries()].map(([id, s]) => (
                        <li key={id} className="flex items-baseline gap-2">
                          <Link
                            to="/students/$id"
                            params={{ id: String(id) }}
                            className="w-16 shrink-0 font-medium underline-offset-4 hover:underline"
                          >
                            {s.name}
                          </Link>
                          <span className="min-w-0 flex-1 text-muted-foreground wrap-anywhere">
                            {s.items
                              .map((p) => `${p.check.title}${p.score != null ? `（${p.score}）` : ""}`)
                              .join("；")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </SectionCard>
              )
            })}
          </div>
        )}

        <SectionCard
          title="今天的检查"
          actions={
            brief.classes.length > 0 && (
              <Button asChild variant="ghost">
                <Link to="/checks">全部检查 →</Link>
              </Button>
            )
          }
        >
          {data.todayChecks.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>今天还没有登记检查。</span>
              {brief.classes.length > 0 ? (
                <Button asChild size="xs" variant="outline" className="no-print">
                  <Link to="/checks" search={{ new: true }}>
                    新建检查
                  </Link>
                </Button>
              ) : (
                <Button asChild size="xs" variant="outline" className="no-print">
                  <Link to="/settings" hash="import-roster" hashScrollIntoView>
                    去导入名册
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <ul className="divide-y text-sm">
              {data.todayChecks.map((c) => (
                <li key={c.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 first:pt-0 last:pb-0">
                  <Link
                    to="/checks/$id"
                    params={{ id: String(c.id) }}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {c.title}
                  </Link>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {checkKinds[c.kind as CheckKind]} · 已录 {c.stats.entered} 人
                    {c.requirePass ? (
                      <>
                        {" "}
                        · 达标率 {pct(c.stats.passRate)} · 未达标{" "}
                        <span className={c.stats.failed > 0 ? "text-warning" : undefined}>{c.stats.failed}</span>
                      </>
                    ) : c.stats.avg != null ? (
                      ` · 平均分 ${fmt(c.stats.avg)}`
                    ) : (
                      ""
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </>
    )
  },

  ProfileCard: ({ profile }) => {
    const data = profile.sections.checks
    const clear = useOpMutation("pending.clear")
    const [showAll, setShowAll] = useState(false)
    if (!data) return null
    return (
      <>
        <div className="flex flex-wrap gap-2">
          <Stat label="检查达标率" value={pct(data.passRate)} />
          <Stat label="待过关" value={data.pending.length} warning={data.pending.length > 0} />
        </div>

        {data.pending.length > 0 && (
          <SectionCard title="待过关">
            <ul className="divide-y text-sm">
              {data.pending.map((h) => (
                <li
                  key={h.resultId}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-1.5 first:pt-0 last:pb-0"
                >
                  <Link
                    to="/checks/$id"
                    params={{ id: String(h.checkId) }}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {h.title}
                  </Link>
                  <span className="font-medium text-warning tabular-nums">
                    {h.score != null ? fmt(h.score) : marks[h.mark as Mark]}
                  </span>
                  {h.date && <span className="text-xs text-muted-foreground tabular-nums">{h.date}</span>}
                  <Button
                    size="xs"
                    variant="outline"
                    className="no-print ml-auto h-7 px-2.5 md:h-6 md:px-2"
                    disabled={clear.isPending}
                    onClick={() => clear.mutate({ resultIds: [h.resultId] })}
                  >
                    已过关
                  </Button>
                </li>
              ))}
            </ul>
          </SectionCard>
        )}

        <SectionCard title="最近的检查">
          {data.recentChecks.length === 0 ? (
            <Empty
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/checks">去默写过关</Link>
                </Button>
              }
            >
              还没有检查记录。
            </Empty>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(showAll ? data.history : data.recentChecks).map((h) => (
                <Card key={h.resultId} size="sm" className="py-2">
                  <CardContent className="flex items-center gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5">
                        <Link
                          to="/checks/$id"
                          params={{ id: String(h.checkId) }}
                          className="truncate font-medium underline-offset-4 hover:underline"
                          title={h.title}
                        >
                          {h.title}
                        </Link>
                        {h.date && (
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{h.date.slice(5)}</span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                        <span className={cn("font-medium", h.status === "failed" && h.clearedAt && "text-foreground")}>
                          {resultText(h)}
                        </span>
                        {h.status === "failed" &&
                          (h.clearedAt ? " · 已补过" : <span className="text-warning"> · 待过关</span>)}
                        <span className="ml-1.5">{checkKinds[h.kind as CheckKind]}</span>
                      </div>
                    </div>
                    <EditStudentResult student={profile.student.id} check={h} />
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
          {data.history.length > data.recentChecks.length && (
            <Button size="sm" variant="outline" className="no-print mt-2.5" onClick={() => setShowAll(!showAll)}>
              {showAll ? "收起较早检查" : `显示全部 ${data.history.length} 场检查`}
            </Button>
          )}
        </SectionCard>
      </>
    )
  },
}

function EditStudentResult({
  student,
  check,
}: {
  student: number
  check: NonNullable<ProfileSections["checks"]>["recentChecks"][number]
}) {
  const initialValue = check.score == null ? resultText(check) : String(check.score)
  const menu = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(initialValue)
  const record = useOpMutation("checks.record")
  const allowed = modeMarks[check.mode as CheckMode] ?? modeMarks.score

  function handleOpenChange(next: boolean) {
    if (next) setValue(check.score == null ? resultText(check) : String(check.score))
    setOpen(next)
  }

  return (
    <>
      <div className="no-print">
        <ActionMenu
          iconOnly
          label={`${check.title}登记操作`}
          triggerRef={menu}
          items={[{ label: "修改登记", onSelect: () => handleOpenChange(true) }]}
        />
      </div>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            menu.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>修改「{check.title}」登记</DialogTitle>
            <DialogDescription>清空后会退回本场的未登记扣分，以后本场也不会因未登记扣分。</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              record.mutate(
                { check: check.checkId, results: [{ student, value: value.trim() }] },
                { onSuccess: () => setOpen(false) },
              )
            }}
          >
            {check.mode === "score" ? (
              <div className="space-y-2.5">
                <Label className="grid gap-1.5">
                  分数或标记
                  <Input
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder={`填分数，或 ${allowed.map((mark) => marks[mark]).join(" / ")}`}
                    inputMode="decimal"
                    autoFocus
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">快捷：</span>
                  {allowed.map((mark) => {
                    const label = marks[mark]
                    return (
                      <Button
                        key={mark}
                        type="button"
                        size="xs"
                        variant={value.trim() === label ? "secondary" : "outline"}
                        className="h-7 px-2.5 md:h-6"
                        onClick={() => setValue(label)}
                      >
                        {label}
                      </Button>
                    )
                  })}
                  <Button
                    type="button"
                    size="xs"
                    variant={value.trim() === "" ? "secondary" : "ghost"}
                    className="h-7 px-2.5 text-muted-foreground md:h-6"
                    onClick={() => setValue("")}
                  >
                    清空登记
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <span className="block text-sm font-medium">选择标记</span>
                <div className="flex flex-wrap gap-1.5">
                  {allowed.map((mark) => {
                    const label = marks[mark]
                    const active = value === label
                    return (
                      <Button
                        key={mark}
                        type="button"
                        size="sm"
                        variant={active ? "secondary" : "outline"}
                        aria-pressed={active}
                        onClick={() => setValue(label)}
                      >
                        {label}
                      </Button>
                    )
                  })}
                  <Button
                    type="button"
                    size="sm"
                    variant={value === "" ? "secondary" : "outline"}
                    aria-pressed={value === ""}
                    onClick={() => setValue("")}
                  >
                    清空登记
                  </Button>
                </div>
              </div>
            )}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  取消
                </Button>
              </DialogClose>
              <Button type="submit" disabled={record.isPending}>
                保存登记
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
