import { Link } from "@tanstack/react-router"
import { useRef, useState } from "react"
import { ActionMenu } from "@/web/components/action-menu"
import { Delta, Empty, PointDirection, SectionCard } from "@/web/components/common"
import { Button } from "@/web/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/web/components/ui/dialog"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { useOpMutation } from "@/web/lib/ops"
import type { WebModule } from "@/web/modules"

type Entry = { id: number; delta: number; ruleName: string; note: string }

export function manualReason({ ruleName, note, delta }: Entry) {
  if (!note) return ruleName
  if (!ruleName || ruleName === (delta > 0 ? "加分" : "扣分")) return note
  return `${ruleName} · ${note}`
}

export function PointEntryActions({ entry }: { entry: Entry }) {
  const menu = useRef<HTMLButtonElement>(null)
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
      <ActionMenu
        iconOnly
        label="积分记录操作"
        triggerRef={menu}
        items={[{ label: "编辑", onSelect: () => handleOpenChange(true) }]}
        danger={{ label: "删除", disabled: revoke.isPending, onSelect: () => revoke.mutate({ eventIds: [entry.id] }) }}
      />
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            menu.current?.focus()
          }}
        >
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
                <PointDirection value={direction} onChange={setDirection} />
              </div>
              <Field className="w-24 gap-2">
                <FieldLabel htmlFor="edit-point-value">分值</FieldLabel>
                <Input
                  id="edit-point-value"
                  type="number"
                  min={1}
                  max={100}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </Field>
            </div>
            <Field className="gap-2">
              <FieldLabel htmlFor="edit-point-reason">原因</FieldLabel>
              <Input
                id="edit-point-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={233}
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                required
              />
            </Field>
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
    </div>
  )
}

export const pointsWeb: WebModule = {
  id: "points",
  ProfileCard: ({ profile, compact }) => {
    const [showAll, setShowAll] = useState(false)
    const data = profile.sections.points
    if (!data) return null

    const list = (
      <ul className="divide-y">
        {(showAll ? data.events : data.events.slice(0, compact ? 5 : 30)).map((e) => (
          <li key={e.id} className="flex items-start gap-2.5 py-2 text-sm first:pt-0 last:pb-0">
            <span className="shrink-0 pt-0.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {new Date(e.createdAt).toLocaleDateString(
                "zh-CN",
                compact ? { month: "numeric", day: "numeric" } : undefined,
              )}
            </span>
            <Delta n={e.delta} className="min-w-8 shrink-0 text-right font-medium" />
            <div className="min-w-0 flex-1 wrap-anywhere">
              <span>{e.sourceType ? e.ruleName : manualReason(e)}</span>
              {e.sourceType && (
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {e.source?.href ? (
                    <a href={e.source.href} className="underline-offset-4 hover:underline">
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
            {!compact && !e.sourceType && (
              <div className="ml-auto shrink-0">
                <PointEntryActions entry={e} />
              </div>
            )}
          </li>
        ))}
      </ul>
    )

    if (compact) {
      return (
        <section className="min-w-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium">最近积分</h3>
            <span className="inline-flex items-center gap-2.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              <span>
                加 <Delta n={data.bonus} />
              </span>
              <span>
                扣 <Delta n={data.minus} />
              </span>
            </span>
          </div>
          {data.events.length === 0 ? <p className="text-sm text-muted-foreground">还没有积分记录。</p> : list}
        </section>
      )
    }

    return (
      <SectionCard
        title={
          <>
            积分 <Delta n={data.net} className="ml-1" />
          </>
        }
        description={
          <span className="inline-flex items-center gap-2.5 tabular-nums">
            <span>
              加 <Delta n={data.bonus} />
            </span>
            <span>
              扣 <Delta n={data.minus} />
            </span>
          </span>
        }
      >
        {data.events.length === 0 ? (
          <Empty
            action={
              <Button asChild size="sm" variant="outline">
                <Link to="/classes/$code" params={{ code: profile.student.classCode }} search={{ tab: "points" }}>
                  去记分
                </Link>
              </Button>
            }
          >
            还没有积分记录，可以在「积分」给学生加分或扣分。
          </Empty>
        ) : (
          list
        )}
        {data.events.length > 30 && (
          <Button className="no-print mt-3" variant="outline" size="sm" onClick={() => setShowAll(!showAll)}>
            {showAll ? "收起较早记录" : `显示全部 ${data.events.length} 条`}
          </Button>
        )}
      </SectionCard>
    )
  },
}
