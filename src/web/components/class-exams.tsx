import { Link, useNavigate } from "@tanstack/react-router"
import { cn } from "cn"
import { BarChart3, PenLine, Plus } from "lucide-react"
import { type FormEvent, useState } from "react"
import { type ExamType, examTypes } from "@/modules/exams/shared"
import { draftOf, ExamSubjectFields, type SubjectDraft } from "@/modules/exams/subject-fields"
import { fmt, pct, today } from "@/shared/format"
import { ActionMenu } from "@/web/components/action-menu"
import { Empty, QueryState } from "@/web/components/common"
import { useDangerOp } from "@/web/components/danger"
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
import { type ClassSummary, useClasses } from "@/web/lib/class"
import { useOp, useOpMutation } from "@/web/lib/ops"

const PRESETS: { label: string; subjects: () => SubjectDraft[] }[] = [
  {
    label: "五科（语/数120/英/道/史）",
    subjects: () => [
      draftOf("语文", "100"),
      draftOf("数学", "120"),
      draftOf("英语", "100"),
      draftOf("道德与法治", "100"),
      draftOf("历史", "100"),
    ],
  },
  {
    label: "语数英三科",
    subjects: () => [draftOf("语文", "100"), draftOf("数学", "120"), draftOf("英语", "100")],
  },
  {
    label: "单科英语",
    subjects: () => [draftOf("英语", "100")],
  },
]

export function ExamsPanel({
  current,
  creating,
  onCreatingChange,
}: {
  current: ClassSummary
  creating?: boolean
  onCreatingChange: (open: boolean) => void
}) {
  const exams = useOp("exams.list", { class: current.code })
  const del = useDangerOp("exams.delete", {
    title: "删除这场考试？",
    confirmLabel: "确认删除",
    describe: (p) => (
      <p>
        将删除「{p.title}」和 {p.students} 名学生的成绩
        {p.awards > 0 && `，以及 ${p.awards} 条进步奖励加分`}。
      </p>
    ),
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">成绩和排名仅老师本人可见，支持从 Excel 多列粘贴录入与考后分析。</p>
        <NewExamDialog current={current} open={!!creating} onOpenChange={onCreatingChange} />
      </div>

      <QueryState query={exams}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty
              action={
                <Button size="sm" onClick={() => onCreatingChange(true)}>
                  新建第一场考试
                </Button>
              }
            >
              还没有考试记录，新建一场单元测或期中考试即可录入成绩与分析。
            </Empty>
          ) : (
            <Card className="overflow-hidden p-0">
              <div className="divide-y">
                {rows.map((e) => (
                  <div
                    key={e.id}
                    className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to="/exams/$id"
                          params={{ id: String(e.id) }}
                          className="text-sm font-semibold underline-offset-4 hover:underline"
                        >
                          {e.title}
                        </Link>
                        <Badge variant="secondary" className="text-xs font-normal">
                          {examTypes[e.type as ExamType] ?? e.type}
                        </Badge>
                        {e.date && <span className="text-xs text-muted-foreground tabular-nums">{e.date}</span>}
                        {e.paperGroup && (
                          <Badge variant="outline" className="text-xs font-normal">
                            同卷
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                        <span>{e.subjects.map((s) => `${s.name}(${fmt(s.full)})`).join(" · ")}</span>
                        <span>
                          已录 {e.entered}/{current.studentCount} 人
                        </span>
                        {e.mainStats.avg != null && (
                          <span>
                            {e.mainSubject}均分 {fmt(e.mainStats.avg)} · 及格率 {pct(e.mainStats.passRate)} · 优秀率{" "}
                            {pct(e.mainStats.excellentRate)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button asChild size="sm" variant="outline" className="h-8 gap-1 text-xs">
                        <Link to="/exams/$id" params={{ id: String(e.id) }} search={{ tab: "scores" }}>
                          <PenLine className="size-3.5" aria-hidden />
                          录成绩
                        </Link>
                      </Button>
                      <Button asChild size="sm" className="h-8 gap-1 text-xs">
                        <Link to="/exams/$id" params={{ id: String(e.id) }} search={{ tab: "analysis" }}>
                          <BarChart3 className="size-3.5" aria-hidden />
                          考后分析
                        </Link>
                      </Button>
                      <ActionMenu
                        iconOnly
                        label={`${e.title}操作`}
                        items={[]}
                        danger={{ label: "删除考试", onSelect: () => void del.start({ exam: e.id }) }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )
        }
      </QueryState>
      {del.dialog}
    </div>
  )
}

function NewExamDialog({
  current,
  open,
  onOpenChange,
}: {
  current: ClassSummary
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const classes = useClasses()
  const create = useOpMutation("exams.create")
  const [selectedClasses, setSelectedClasses] = useState<string[]>([current.code])
  const [type, setType] = useState<ExamType>("unit")
  const [subjects, setSubjects] = useState<SubjectDraft[]>(() => PRESETS[0].subjects())

  function handleOpen(next: boolean) {
    if (next) {
      setSelectedClasses([current.code])
      setType("unit")
      setSubjects(PRESETS[0].subjects())
    }
    onOpenChange(next)
  }

  function toggleClass(code: string) {
    setSelectedClasses((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]))
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (selectedClasses.length === 0 || create.isPending) return
    const fd = new FormData(e.currentTarget)
    const title = String(fd.get("title") ?? "").trim()
    const date = String(fd.get("date") ?? "").trim() || null
    const validSubjects = subjects
      .filter((s) => s.name.trim())
      .map((s) => ({ name: s.name.trim(), full: Number(s.full) || 100, inTotal: s.inTotal }))
    if (!title || validSubjects.length === 0) return

    create.mutate(
      {
        class: selectedClasses.length === 1 ? selectedClasses[0] : selectedClasses,
        type,
        title,
        date,
        subjects: validSubjects,
      },
      {
        onSuccess: (out) => {
          onOpenChange(false)
          const target = out.data.find((x) => x.classId === current.id) ?? out.data[0]
          if (target) {
            void navigate({ to: "/exams/$id", params: { id: String(target.id) }, search: { tab: "scores" } })
          }
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-8 gap-1.5 text-xs">
          <Plus className="size-3.5" aria-hidden />
          新建考试
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>新建考试</DialogTitle>
          <DialogDescription>可一次给多个同卷班级创建，考后自动生成跨班对比。</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <span className="block text-sm font-medium">参加班级</span>
            <div className="flex flex-wrap gap-1.5">
              {(classes.data ?? []).map((cls) => {
                const active = selectedClasses.includes(cls.code)
                return (
                  <button
                    key={cls.code}
                    type="button"
                    onClick={() => toggleClass(cls.code)}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {cls.name}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="new-exam-title">考试名称</FieldLabel>
              <Input
                id="new-exam-title"
                name="title"
                placeholder="例如 11 月期中考试"
                maxLength={100}
                autoFocus
                required
              />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="new-exam-date">日期</FieldLabel>
              <Input id="new-exam-date" name="date" type="date" defaultValue={today()} />
            </Field>
          </div>

          <div className="space-y-1.5">
            <span className="block text-sm font-medium">考试类型</span>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(examTypes) as ExamType[]).map((k) => (
                <Button
                  key={k}
                  type="button"
                  size="xs"
                  variant={type === k ? "default" : "outline"}
                  className="h-8 px-2.5"
                  onClick={() => setType(k)}
                >
                  {examTypes[k]}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">科目与满分</span>
              <div className="flex flex-wrap gap-1">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setSubjects(p.subjects())}
                    className="rounded border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <ExamSubjectFields subjects={subjects} setSubjects={setSubjects} />
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" size="sm">
                取消
              </Button>
            </DialogClose>
            <Button type="submit" size="sm" disabled={selectedClasses.length === 0 || create.isPending}>
              {create.isPending ? "创建中…" : "创建并录成绩"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
