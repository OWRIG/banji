import { Link } from "@tanstack/react-router"
import { Fragment, type ReactNode, useId, useState } from "react"
import type { OpData } from "@/server/registry"
import { fmt } from "@/shared/format"
import { Delta, PointDirection, QueryState } from "@/web/components/common"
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
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Separator } from "@/web/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/web/components/ui/sheet"
import { useOp, useOpMutation } from "@/web/lib/ops"
import { webModules } from "@/web/modules"

type Profile = OpData<"students.profile">

export function StudentDetails({ student }: { student: Profile["student"] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-0.5">
      <span className="whitespace-nowrap">{student.className}</span>
      <span className="whitespace-nowrap tabular-nums">学号 {student.studentNo}</span>
      <span className="whitespace-nowrap">{student.groupName ? `${student.groupName}组` : "未分组"}</span>
      {student.gender && <span className="whitespace-nowrap">{student.gender}</span>}
    </span>
  )
}

/** 侧栏按「先结论后细节」：先待过关（可立即销账），再看成绩走势、近期积分、谈话记录 */
const compactOrder = ["checks", "exams", "points", "notes"]

export function StudentProfileSections({ profile, compact }: { profile: Profile; compact?: boolean }) {
  if (!compact) {
    return (
      <div className="grid min-w-0 gap-6">
        {webModules.map(
          (module) => module.ProfileCard && <module.ProfileCard key={module.id} profile={profile} compact={false} />,
        )}
      </div>
    )
  }

  const ordered = [...webModules]
    .filter((m) => m.ProfileCard)
    .sort((a, b) => {
      const ia = compactOrder.indexOf(a.id)
      const ib = compactOrder.indexOf(b.id)
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
    })

  return (
    <div className="grid min-w-0 gap-5">
      <CompactSummary profile={profile} />
      {ordered.map((module, index) => {
        const CardComponent = module.ProfileCard
        if (!CardComponent) return null
        return (
          <Fragment key={module.id}>
            {index > 0 && <Separator />}
            <CardComponent profile={profile} compact />
          </Fragment>
        )
      })}
    </div>
  )
}

function CompactSummary({ profile }: { profile: Profile }) {
  const pendingCount = profile.sections.checks?.pending.length
  const points = profile.sections.points
  const latestExam = profile.sections.exams?.history.findLast((h) => h.score != null)
  const items: { label: string; value: ReactNode; sub?: string }[] = []
  if (pendingCount != null) {
    items.push({
      label: "待过关",
      value: (
        <span className={pendingCount > 0 ? "text-warning" : "text-muted-foreground"}>
          {pendingCount > 0 ? `${pendingCount} 条` : "无"}
        </span>
      ),
    })
  }
  if (points) {
    items.push({
      label: "当前积分",
      value: <Delta n={points.net} />,
    })
  }
  if (profile.sections.exams) {
    items.push({
      label: "最近考试",
      value: latestExam?.score != null ? `${fmt(latestExam.score)} / ${fmt(latestExam.full)}` : "—",
      sub: latestExam?.title,
    })
  }

  if (items.length === 0) return null
  return (
    <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-3">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <div className="text-xs whitespace-nowrap text-muted-foreground">{item.label}</div>
          <div className="mt-0.5 text-base font-semibold tracking-tight whitespace-nowrap tabular-nums">
            {item.value}
          </div>
          {item.sub && (
            <div className="truncate text-[11px] text-muted-foreground" title={item.sub}>
              {item.sub}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export function StudentPointQuickAdd({ student }: { student: Profile["student"] }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [direction, setDirection] = useState<1 | -1>(1)
  const add = useOpMutation("points.add")
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          加分 / 扣分
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>给{student.name}记分</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            const amount = Number(data.get("amount"))
            const note = String(data.get("reason") ?? "").trim()
            if (!note || !Number.isInteger(amount) || amount < 1 || amount > 100 || add.isPending) return
            add.mutate(
              { students: [student.id], class: student.classCode, delta: direction * amount, note },
              {
                onSuccess: () => setOpen(false),
              },
            )
          }}
        >
          <div>
            <PointDirection value={direction} onChange={setDirection} />
          </div>
          <Field>
            <FieldLabel htmlFor={`${id}-amount`}>分值</FieldLabel>
            <Input
              name="amount"
              id={`${id}-amount`}
              type="number"
              min={1}
              max={100}
              defaultValue={1}
              className="tabular-nums"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-reason`}>原因</FieldLabel>
            <Input name="reason" id={`${id}-reason`} maxLength={200} required />
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                取消
              </Button>
            </DialogClose>
            <Button type="submit" disabled={add.isPending}>
              保存记分
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function StudentProfileSheet({
  selected,
  close,
  restoreFocus,
}: {
  selected: { id: number; name: string } | null
  close: () => void
  restoreFocus: () => void
}) {
  const profile = useOp("students.profile", { student: selected?.id ?? 0 }, { enabled: selected !== null })
  return (
    <Sheet open={selected !== null} onOpenChange={(open) => !open && close()}>
      <SheetContent
        className="gap-0 data-[side=right]:w-full sm:data-[side=right]:max-w-xl"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          restoreFocus()
        }}
      >
        <SheetHeader className="shrink-0 border-b pr-12">
          <SheetTitle className="text-lg">{selected?.name ?? "学生档案"}</SheetTitle>
          <SheetDescription>
            {profile.data ? <StudentDetails student={profile.data.student} /> : "查看学生档案"}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {selected && (
            <QueryState query={profile}>
              {(data) => <StudentProfileSections key={data.student.id} profile={data} compact />}
            </QueryState>
          )}
        </div>
        {profile.data && (
          <SheetFooter className="mt-0 flex-row flex-wrap items-center justify-between gap-2 border-t bg-muted/20">
            <StudentPointQuickAdd student={profile.data.student} />
            <Button asChild size="sm">
              <Link to="/students/$id" params={{ id: String(profile.data.student.id) }}>
                打开完整档案
              </Link>
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
