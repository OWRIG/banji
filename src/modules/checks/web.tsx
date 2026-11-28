import { Link } from "@tanstack/react-router"
import { cn } from "cn"
import { useRef, useState } from "react"
import type { ProfileSections } from "@/server/registry"
import { fmt, pct } from "@/shared/format"
import { ActionMenu } from "@/web/components/action-menu"
import { Empty, SectionCard, Stat } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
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
import { useOpMutation } from "@/web/lib/ops"
import type { WebModule } from "@/web/modules"
import { type CheckKind, type CheckMode, checkKinds, type Mark, marks, modeMarks, resultText } from "./shared"

// 「默写过关」模块的网页部分：学生档案卡片。页面在 src/web/routes/checks/ 和 pending.tsx。

export const checksWeb: WebModule = {
  id: "checks",
  ProfileCard: ({ profile, compact }) => {
    const data = profile.sections.checks
    const clear = useOpMutation("pending.clear")
    const [showAll, setShowAll] = useState(false)
    if (!data) return null

    const pendingList =
      data.pending.length === 0 ? (
        <p className="text-sm text-muted-foreground">没有待过关的记录。</p>
      ) : (
        <ul className="divide-y text-sm">
          {data.pending.map((h) => (
            <li key={h.resultId} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                <Link
                  to="/checks/$id"
                  params={{ id: String(h.checkId) }}
                  className="min-w-0 truncate font-medium underline-offset-4 hover:underline"
                  title={h.title}
                >
                  {h.title}
                </Link>
                <Badge variant="outline" className="max-w-28 truncate">
                  {h.subject}
                </Badge>
                <span className="font-medium whitespace-nowrap text-warning tabular-nums">
                  {h.score != null ? fmt(h.score) : marks[h.mark as Mark]}
                </span>
                {h.date && (
                  <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                    {h.date.slice(5)}
                  </span>
                )}
              </div>
              <Button
                size="xs"
                variant="outline"
                className="no-print h-7 shrink-0 px-2.5 whitespace-nowrap md:h-6 md:px-2"
                disabled={clear.isPending}
                onClick={() => clear.mutate({ resultIds: [h.resultId] })}
              >
                已过关
              </Button>
            </li>
          ))}
        </ul>
      )

    if (compact) {
      return (
        <section className="min-w-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium">待过关</h3>
            {data.pending.length > 0 && (
              <span className="text-xs whitespace-nowrap text-warning tabular-nums">{data.pending.length} 条</span>
            )}
          </div>
          {pendingList}
        </section>
      )
    }

    return (
      <>
        <div className="flex flex-wrap gap-2.5">
          <Stat label="检查达标率" value={pct(data.passRate)} />
          <Stat label="待过关" value={data.pending.length} warning={data.pending.length > 0} />
        </div>

        {data.pending.length > 0 && <SectionCard title="待过关">{pendingList}</SectionCard>}

        <SectionCard title="最近的检查">
          {data.recentChecks.length === 0 ? (
            <Empty
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/classes/$code" params={{ code: profile.student.classCode }} search={{ tab: "checks" }}>
                    去检查记录
                  </Link>
                </Button>
              }
            >
              还没有检查记录。
            </Empty>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {(showAll ? data.history : data.recentChecks).map((h) => (
                <div key={h.resultId} className="flex min-w-0 items-center gap-2 rounded-lg border bg-card px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <Link
                        to="/checks/$id"
                        params={{ id: String(h.checkId) }}
                        className="min-w-0 flex-1 truncate font-medium underline-offset-4 hover:underline"
                        title={h.title}
                      >
                        {h.title}
                      </Link>
                      {h.date && (
                        <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                          {h.date.slice(5)}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      <span
                        className={cn(
                          "font-medium whitespace-nowrap",
                          h.status === "failed" && !h.clearedAt ? "text-warning" : "text-foreground",
                        )}
                      >
                        {resultText(h)}
                      </span>
                      {h.status === "failed" &&
                        (h.clearedAt ? (
                          <span className="whitespace-nowrap">已补过</span>
                        ) : (
                          <span className="whitespace-nowrap text-warning">待过关</span>
                        ))}
                      <Badge variant="outline" className="max-w-24 truncate">
                        {h.subject}
                      </Badge>
                      <span className="whitespace-nowrap">{checkKinds[h.kind as CheckKind]}</span>
                    </div>
                  </div>
                  <EditStudentResult student={profile.student.id} check={h} />
                </div>
              ))}
            </div>
          )}
          {data.history.length > data.recentChecks.length && (
            <Button size="sm" variant="outline" className="no-print mt-3" onClick={() => setShowAll(!showAll)}>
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
