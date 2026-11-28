import { Link, useNavigate } from "@tanstack/react-router"
import { type FormEvent, type ReactNode, useEffect, useState } from "react"
import { type ExamType, examTypes } from "@/modules/exams/shared"
import { draftOf, ExamSubjectFields, type SubjectDraft } from "@/modules/exams/subject-fields"
import { fmt, pct, today } from "@/shared/format"
import { Empty, PageHeader, QueryState } from "@/web/components/common"
import { Button } from "@/web/components/ui/button"
import { Card } from "@/web/components/ui/card"
import { Checkbox } from "@/web/components/ui/checkbox"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/web/components/ui/dialog"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Label } from "@/web/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { type ClassSummary, useClasses } from "@/web/lib/class"
import { useOp, useOpMutation } from "@/web/lib/ops"

export function ExamsPanel({
  current,
  creating,
  onCreatingChange,
}: {
  current: ClassSummary
  creating: boolean
  onCreatingChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const list = useOp("exams.list", { class: current.code, limit: 200 })

  return (
    <div>
      <PageHeader
        title="考试成绩"
        level={2}
        actions={
          <Button size="sm" onClick={() => onCreatingChange(true)}>
            新建考试
          </Button>
        }
      />
      <QueryState query={list}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty
              action={
                <Button size="sm" onClick={() => onCreatingChange(true)}>
                  新建第一场考试
                </Button>
              }
            >
              这个班还没有考试记录，新建考试后可以录入各科成绩并查看分析。
            </Empty>
          ) : (
            <>
              <Card className="min-w-0 gap-0 divide-y py-0 lg:hidden">
                {rows.map((e) => (
                  <Link
                    key={e.id}
                    to="/exams/$id"
                    params={{ id: String(e.id) }}
                    className="block space-y-1.5 px-3.5 py-3 transition-colors hover:bg-muted/40"
                  >
                    <div className="flex min-w-0 items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate font-medium">{e.title}</span>
                      <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        {e.date ?? "无日期"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      <span className="whitespace-nowrap">{examTypes[e.type as ExamType] ?? e.type}</span>
                      <span className="truncate">{e.subjects.map((s) => s.name).join("、")}</span>
                      <span className="whitespace-nowrap">已录 {e.entered}</span>
                      {e.mainStats.avg != null && (
                        <span className="whitespace-nowrap text-foreground">
                          均分 {fmt(e.mainStats.avg)} · 及格 {pct(e.mainStats.passRate)}
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </Card>

              <Card className="hidden min-w-0 max-w-5xl py-0 lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-28">日期</TableHead>
                      <TableHead className="min-w-44">考试</TableHead>
                      <TableHead className="w-24">类型</TableHead>
                      <TableHead className="w-36">科目</TableHead>
                      <TableHead className="w-16 text-right">已录</TableHead>
                      <TableHead className="w-32 text-right">均分</TableHead>
                      <TableHead className="w-20 text-right">及格率</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((e) => (
                      <TableRow
                        key={e.id}
                        className="cursor-pointer"
                        onClick={() => navigate({ to: "/exams/$id", params: { id: String(e.id) } })}
                      >
                        <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">
                          {e.date ?? "—"}
                        </TableCell>
                        <TableCell className="font-medium whitespace-normal">
                          <Link
                            to="/exams/$id"
                            params={{ id: String(e.id) }}
                            onClick={(ev) => ev.stopPropagation()}
                            className="underline-offset-4 hover:underline"
                          >
                            {e.title}
                          </Link>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {examTypes[e.type as ExamType] ?? e.type}
                        </TableCell>
                        <TableCell className="max-w-44 truncate text-muted-foreground">
                          {e.subjects.map((s) => s.name).join("、")}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">{e.entered}</TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {fmt(e.mainStats.avg)}
                          {e.mainStats.avg != null && e.mainSubject === "总分" && (
                            <span className="text-xs text-muted-foreground">（总分）</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {pct(e.mainStats.passRate)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </>
          )
        }
      </QueryState>
      <NewExamDialog
        open={creating}
        onOpenChange={onCreatingChange}
        classCode={current.code}
        onCreated={(id) => navigate({ to: "/exams/$id", params: { id: String(id) } })}
      />
    </div>
  )
}

const presets: { label: string; subjects: SubjectDraft[] }[] = [
  { label: "英语", subjects: [draftOf("英语", "100")] },
  {
    label: "英语（卷面 + 听说）",
    subjects: [draftOf("卷面", "75"), draftOf("听说", "25")],
  },
  {
    label: "语数英",
    subjects: [draftOf("语文", "100"), draftOf("数学", "120"), draftOf("英语", "100")],
  },
]

function NewExamDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  classCode: string
  onCreated: (id: number) => void
}) {
  const { data: classes = [] } = useClasses()
  const [type, setType] = useState<ExamType>("unit")
  const [title, setTitle] = useState("")
  const [date, setDate] = useState(today())
  const [subjects, setSubjects] = useState<SubjectDraft[]>(() =>
    presets[0].subjects.map((x) => draftOf(x.name, x.full)),
  )
  const [picked, setPicked] = useState<string[]>([props.classCode])
  const create = useOpMutation("exams.create")

  useEffect(() => {
    if (props.open) {
      setPicked([props.classCode])
    }
  }, [props.open, props.classCode])

  const classList = picked

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const out = await create.mutateAsync({
        class: classList,
        type,
        title,
        date: date || null,
        subjects: subjects
          .filter((s) => s.name.trim())
          .map((s) => ({ name: s.name.trim(), full: Number(s.full) || 100, inTotal: s.inTotal })),
      })
      props.onOpenChange(false)
      setTitle("")
      const mine = out.data.find((x) => classes.find((c) => c.code === props.classCode)?.id === x.classId)
      const target = mine ?? out.data[0]
      props.onCreated(target.id)
    } catch {
      // useOpMutation.onError 已提示
    }
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>新建考试</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <ExamField label="类型">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(examTypes) as ExamType[]).map((k) => (
                <Button
                  key={k}
                  type="button"
                  size="sm"
                  variant={type === k ? "secondary" : "outline"}
                  onClick={() => setType(k)}
                >
                  {examTypes[k]}
                </Button>
              ))}
            </div>
          </ExamField>

          <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
            <ExamField label="名称" htmlFor="title">
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如 U3 单元检测"
                required
                autoFocus
              />
            </ExamField>
            <ExamField label="日期（可空）" htmlFor="date">
              <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </ExamField>
          </div>

          <ExamField label="班级" hint={`已选 ${classList.length} 个班（同一张卷子可多选，之后能做班级对比）`}>
            <div className="flex flex-wrap gap-4 text-sm">
              {classes.map((c) => (
                <Label key={c.code} className="font-normal">
                  <Checkbox
                    checked={classList.includes(c.code)}
                    onCheckedChange={(on) =>
                      setPicked((xs) => (on ? [...new Set([...xs, c.code])] : xs.filter((x) => x !== c.code)))
                    }
                  />
                  {c.name}
                </Label>
              ))}
            </div>
          </ExamField>

          <ExamField
            label="科目"
            extra={
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => (
                  <Button
                    key={p.label}
                    type="button"
                    size="xs"
                    variant="ghost"
                    className="text-muted-foreground"
                    onClick={() => setSubjects(p.subjects.map((x) => draftOf(x.name, x.full)))}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
            }
          >
            <ExamSubjectFields subjects={subjects} setSubjects={setSubjects} />
          </ExamField>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => props.onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={create.isPending || classList.length === 0}>
              创建并开始录入
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** 表单里的一项：标题（可带说明、右侧附加内容）+ 内容 */
function ExamField({
  label,
  htmlFor,
  hint,
  extra,
  children,
}: {
  label: string
  htmlFor?: string
  hint?: string
  extra?: ReactNode
  children: ReactNode
}) {
  return (
    <Field className="gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        {extra && <div className="ml-auto">{extra}</div>}
      </div>
      {children}
    </Field>
  )
}
