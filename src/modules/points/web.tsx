import { Link } from "@tanstack/react-router"
import { cn } from "cn"
import { useState } from "react"
import { Delta, Empty } from "@/web/components/common"
import { Button } from "@/web/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/web/components/ui/dialog"
import { Input } from "@/web/components/ui/input"
import { Label } from "@/web/components/ui/label"
import { useOpMutation } from "@/web/lib/ops"
import type { WebModule } from "@/web/modules"

type Entry = { id: number; delta: number; ruleName: string; note: string }

export function manualReason({ ruleName, note, delta }: Entry) {
  if (!note) return ruleName
  if (!ruleName || ruleName === (delta > 0 ? "加分" : "扣分")) return note
  return `${ruleName} · ${note}`
}

export function PointEntryActions({ entry }: { entry: Entry }) {
  const [open, setOpen] = useState(false)
  const [direction, setDirection] = useState<-1 | 1>(entry.delta < 0 ? -1 : 1)
  const [amount, setAmount] = useState(String(Math.abs(entry.delta)))
  const [reason, setReason] = useState(manualReason(entry))
  const update = useOpMutation("points.update")
  const revoke = useOpMutation("points.revoke")

  const parsedAmount = Number(amount)
  const validAmount = Number.isInteger(parsedAmount) && parsedAmount >= 1 && parsedAmount <= 100
  const canSave = validAmount && !!reason.trim() && !update.isPending

  function handleOpenChange(next: boolean) {
    if (next) {
      setDirection(entry.delta < 0 ? -1 : 1)
      setAmount(String(Math.abs(entry.delta)))
      setReason(manualReason(entry))
    }
    setOpen(next)
  }

  return (
    <div className="no-print inline-flex flex-nowrap items-center justify-end gap-0.5">
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>
          <Button variant="ghost" size="xs" className="h-7 px-2 text-brand hover:text-brand md:h-6">
            编辑
          </Button>
        </DialogTrigger>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>编辑积分记录</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (!canSave) return
              update.mutate(
                { eventId: entry.id, delta: direction * parsedAmount, reason: reason.trim() },
                { onSuccess: () => setOpen(false) },
              )
            }}
          >
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <span className="block text-sm font-medium">类型</span>
                <div className="inline-flex rounded-md border bg-muted/40 p-0.5">
                  <button
                    type="button"
                    aria-pressed={direction === -1}
                    onClick={() => setDirection(-1)}
                    className={cn(
                      "rounded px-3 py-1.5 text-sm font-medium transition-colors md:py-1",
                      direction === -1 ? "bg-destructive text-white" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    扣分
                  </button>
                  <button
                    type="button"
                    aria-pressed={direction === 1}
                    onClick={() => setDirection(1)}
                    className={cn(
                      "rounded px-3 py-1.5 text-sm font-medium transition-colors md:py-1",
                      direction === 1 ? "bg-success text-white" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    加分
                  </button>
                </div>
              </div>
              <Label className="grid w-24 gap-1.5">
                分值
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </Label>
            </div>
            <Label className="grid gap-1.5">
              原因
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={233}
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                required
              />
            </Label>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  取消
                </Button>
              </DialogClose>
              <Button type="submit" disabled={!canSave}>
                保存修改
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Button
        size="xs"
        variant="ghost"
        className="h-7 px-2 text-muted-foreground hover:text-destructive md:h-6"
        disabled={revoke.isPending}
        onClick={() => revoke.mutate({ eventIds: [entry.id] })}
      >
        删除
      </Button>
    </div>
  )
}

export const pointsWeb: WebModule = {
  id: "points",
  ProfileCard: ({ profile }) => {
    const [showAll, setShowAll] = useState(false)
    const data = profile.sections.points
    if (!data) return null
    return (
      <section>
        <div className="mb-2 flex flex-wrap items-baseline gap-2">
          <h2 className="font-semibold">
            积分 <Delta n={data.net} className="ml-1" />
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            加 +{data.bonus} · 扣 {data.minus}
          </span>
        </div>
        {data.events.length === 0 ? (
          <Empty
            action={
              <Button asChild size="sm" variant="outline">
                <Link to="/points">去记分</Link>
              </Button>
            }
          >
            还没有积分记录，可以在「积分」给学生加分或扣分。
          </Empty>
        ) : (
          <ul className="divide-y rounded-md border bg-card">
            {(showAll ? data.events : data.events.slice(0, 30)).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="w-20 shrink-0 text-xs text-muted-foreground tabular-nums">
                  {new Date(e.createdAt).toLocaleDateString("zh-CN")}
                </span>
                <Delta n={e.delta} className="min-w-8 shrink-0 text-right font-medium" />
                <div className="min-w-36 flex-1 wrap-anywhere">
                  <span>{e.sourceType ? e.ruleName : manualReason(e)}</span>
                  {e.sourceType && (
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {e.source?.href ? (
                        <a
                          href={e.source.href}
                          className="text-brand underline decoration-brand/40 underline-offset-2 hover:decoration-brand"
                        >
                          来自「{e.source.label}」→
                        </a>
                      ) : e.source ? (
                        `来自「${e.source.label}」`
                      ) : (
                        "自动积分"
                      )}
                    </div>
                  )}
                </div>
                {!e.sourceType && (
                  <div className="ml-auto shrink-0">
                    <PointEntryActions entry={e} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {data.events.length > 30 && (
          <Button className="no-print mt-2" variant="outline" size="sm" onClick={() => setShowAll(!showAll)}>
            {showAll ? "收起较早记录" : `显示全部 ${data.events.length} 条`}
          </Button>
        )}
      </section>
    )
  },
}
