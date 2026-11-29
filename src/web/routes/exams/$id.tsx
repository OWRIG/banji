import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { cn } from "cn"
import { ArrowLeft, Award, Download, Pencil, Printer } from "lucide-react"
import { type ClipboardEvent, type KeyboardEvent, useRef, useState } from "react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { toast } from "sonner"
import { z } from "zod"
import {
  type ExamType,
  examTypes,
  fullOf,
  parseScoreValue,
  type ScoreStatus,
  scoreLevel,
  scoreStatuses,
  TOTAL,
} from "@/modules/exams/shared"
import { draftOf, ExamSubjectFields } from "@/modules/exams/subject-fields"
import type { OpData } from "@/server/registry"
import { fmt, pct } from "@/shared/format"
import { ActionMenu } from "@/web/components/action-menu"
import { Empty, Picker, QueryState, SectionCard } from "@/web/components/common"
import { useDangerOp } from "@/web/components/danger"
import { EntrySaveStatus } from "@/web/components/entry-save-status"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Card } from "@/web/components/ui/card"
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/web/components/ui/chart"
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
import { Label } from "@/web/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/ui/tabs"
import { downloadCsv } from "@/web/lib/csv"
import { useOp, useOpMutation } from "@/web/lib/ops"
import { useEntryAutosave } from "@/web/lib/use-entry-autosave"
import { useWorkspace } from "@/web/lib/workspace-context"

export const Route = createFileRoute("/exams/$id")({
  component: ExamPage,
  validateSearch: z.object({ tab: z.enum(["scores", "analysis"]).optional() }),
})

type Detail = OpData<"exams.get">
type Cell = Detail["rows"][number]["cells"][string]

function ExamPage() {
  const { id } = Route.useParams()
  const { tab = "scores" } = Route.useSearch()
  const navigate = useNavigate({ from: "/exams/$id" })
  const detail = useOp("exams.get", { exam: Number(id) })
  return (
    <div className="mx-auto max-w-6xl px-4 py-5 lg:px-6 lg:py-6">
      <QueryState query={detail}>
        {(d) => (
          <div className="space-y-4">
            <Header detail={d} />
            <Tabs
              value={tab}
              onValueChange={(value) => {
                if (value === "scores" || value === "analysis") void navigate({ search: { tab: value } })
              }}
            >
              <TabsList aria-label="考试视图" className="no-print mb-3">
                <TabsTrigger value="scores" className="px-3.5 text-xs">
                  成绩录入
                </TabsTrigger>
                <TabsTrigger value="analysis" className="px-3.5 text-xs">
                  考后分析
                </TabsTrigger>
              </TabsList>
              <TabsContent value="scores">
                <ScoreEditor key={d.exam.id} detail={d} />
              </TabsContent>
              <TabsContent value="analysis">
                <Analysis detail={d} />
              </TabsContent>
            </Tabs>
          </div>
        )}
      </QueryState>
    </div>
  )
}

function Header({ detail }: { detail: Detail }) {
  const { exam } = detail
  const navigate = useNavigate()
  const del = useDangerOp("exams.delete", {
    title: "删除这场考试？",
    confirmLabel: "确认删除",
    describe: (p) => (
      <p>
        将删除「{p.title}」和 {p.students} 名学生的成绩
        {p.awards > 0 && `，以及 ${p.awards} 条进步奖励加分`}。
      </p>
    ),
    onDone: () => navigate({ to: "/classes/$code", params: { code: exam.classCode }, search: { tab: "exams" } }),
  })

  function exportCsv() {
    const subjects = detail.subjects
    downloadCsv(`${exam.className}-${exam.title}`, [
      ["学号", "姓名", ...subjects, `${TOTAL}班排`, `${TOTAL}校排`, "备注"],
      ...detail.rows.map((r) => [
        r.student.studentNo,
        r.student.name,
        ...subjects.map((s) => cellText(r.cells[s])),
        r.cells[TOTAL]?.classRank ?? "",
        r.cells[TOTAL]?.schoolRank ?? "",
        r.note,
      ]),
    ])
  }

  return (
    <div className="space-y-2">
      <Link
        to="/classes/$code"
        params={{ code: exam.classCode }}
        search={{ tab: "exams" }}
        className="no-print inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        返回{exam.className}考试
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{exam.title}</h1>
            <Badge variant="secondary" className="font-normal">
              {examTypes[exam.type as ExamType] ?? exam.type}
            </Badge>
            {detail.peers.length > 0 && (
              <Badge variant="outline" className="font-normal">
                同卷：{detail.peers.map((p) => p.className).join("、")}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {exam.className} · {exam.date ?? "无日期"} ·{" "}
            {exam.subjects.map((s) => `${s.name} ${fmt(s.full)}${s.inTotal ? "" : "（不计总分）"}`).join(" / ")} ·
            排名仅老师本人可见
          </p>
        </div>

        <div className="no-print flex items-center gap-1.5">
          <EditExamDialog exam={exam} />
          <Button
            size="sm"
            variant="outline"
            onClick={exportCsv}
            disabled={detail.rows.length === 0}
            className="h-8 gap-1 text-xs"
          >
            <Download className="size-3.5" />
            导出 CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()} className="h-8 gap-1 text-xs">
            <Printer className="size-3.5" />
            打印
          </Button>
          <ActionMenu
            iconOnly
            label="考试更多操作"
            items={[]}
            danger={{ label: "删除考试", onSelect: () => void del.start({ exam: exam.id }) }}
          />
        </div>
      </div>
      {del.dialog}
    </div>
  )
}

function EditExamDialog({ exam }: { exam: Detail["exam"] }) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<ExamType>(exam.type as ExamType)
  const [subjects, setSubjects] = useState(() => exam.subjects.map((s) => draftOf(s.name, String(s.full), s.inTotal)))
  const update = useOpMutation("exams.update")
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setType(exam.type as ExamType)
          setSubjects(exam.subjects.map((s) => draftOf(s.name, String(s.full), s.inTotal)))
        }
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-8 gap-1 text-xs">
          <Pencil className="size-3.5" />
          编辑
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>编辑考试</DialogTitle>
          <DialogDescription>已有成绩的科目保留原名称。可修改满分、是否计入总分，或添加科目。</DialogDescription>
        </DialogHeader>
        <form
          key={`${exam.id}-${open}`}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            const fields = new FormData(event.currentTarget)
            update.mutate(
              {
                exam: exam.id,
                title: String(fields.get("title")),
                date: String(fields.get("date")) || null,
                type,
                paperGroup: String(fields.get("paperGroup")).trim() || null,
                subjects: subjects.map((s) => ({ name: s.name, full: Number(s.full), inTotal: s.inTotal })),
              },
              { onSuccess: () => setOpen(false) },
            )
          }}
        >
          <Field className="gap-2">
            <FieldLabel htmlFor="edit-exam-title">考试名称</FieldLabel>
            <Input id="edit-exam-title" name="title" defaultValue={exam.title} maxLength={100} autoFocus required />
          </Field>
          <div className="space-y-1.5">
            <span className="block text-sm font-medium">类型</span>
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
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field className="gap-2">
              <FieldLabel htmlFor="edit-exam-date">日期（可空）</FieldLabel>
              <Input id="edit-exam-date" name="date" type="date" defaultValue={exam.date ?? ""} />
            </Field>
            <Label className="grid gap-1.5">
              同卷标记（可空）
              <Input
                name="paperGroup"
                defaultValue={exam.paperGroup ?? ""}
                maxLength={100}
                placeholder="用于跨班对比"
              />
            </Label>
          </div>
          <ExamSubjectFields subjects={subjects} setSubjects={setSubjects} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" size="sm">
                取消
              </Button>
            </DialogClose>
            <Button type="submit" size="sm" disabled={update.isPending}>
              保存修改
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function cellText(c: Cell | undefined) {
  if (!c) return ""
  if (c.status) return scoreStatuses[c.status as ScoreStatus] ?? c.status
  return c.score == null ? "" : String(c.score)
}

function levelClass(score: number | null | undefined, full: number) {
  const level = scoreLevel(score, full)
  return level === "low" ? "text-destructive" : level === "high" ? "text-success" : ""
}

function ScoreEditor({ detail }: { detail: Detail }) {
  const { exam, rows } = detail
  const { openStudentSheet } = useWorkspace()
  const subjects = exam.subjects.map((s) => s.name)
  const hasTotal = detail.subjects.includes(TOTAL)
  const record = useOpMutation("exams.record", { silent: true })
  const inputs = useRef<Record<string, HTMLInputElement | null>>({})
  const key = (i: number, subject: string) => `${rows[i]?.student.id}:${subject}`
  const autosave = useEntryAutosave(
    `exams:${exam.id}`,
    Object.fromEntries(
      rows.flatMap((r, i) =>
        exam.subjects.map((s) => [
          key(i, s.name),
          {
            value: cellText(r.cells[s.name]),
            normalize: (value: string) => {
              const parsed = parseScoreValue(value)
              return parsed === "clear"
                ? ""
                : parsed
                  ? parsed.status
                    ? scoreStatuses[parsed.status]
                    : String(parsed.score)
                  : value.trim()
            },
            validate: (value: string) => {
              const parsed = parseScoreValue(value)
              if (parsed === null) return `${r.student.name} ${s.name}：可以填分数，或 请假/缺考`
              if (parsed !== "clear" && parsed.score != null && parsed.score > s.full)
                return `${r.student.name} ${s.name}：分数超过满分 ${s.full}`
              return null
            },
          },
        ]),
      ),
    ),
    (entries) =>
      record.mutateAsync({
        exam: exam.id,
        results: entries.map(({ key: k, value }) => {
          const separator = k.indexOf(":")
          return { student: Number(k.slice(0, separator)), subject: k.slice(separator + 1), value }
        }),
      }),
  )

  function save(i: number, subject: string, value: string) {
    if (!rows[i].current) return
    autosave.queue.edit([{ key: key(i, subject), value }], true)
  }

  function focus(i: number, subject: string, step: number) {
    for (let j = i; j >= 0 && j < rows.length; j += step) {
      const el = inputs.current[key(j, subject)]
      if (el) {
        el.focus()
        el.select()
        return
      }
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>, i: number, subject: string) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault()
      const val = e.currentTarget.value.trim()
      focus(i + 1, subject, 1)
      void save(i, subject, val)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      focus(i - 1, subject, -1)
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>, i: number, subject: string) {
    const lines = e.clipboardData.getData("text").split(/\r?\n/)
    if (lines.at(-1) === "") lines.pop()
    const grid = lines.map((l) => l.split("\t").map((x) => x.trim()))
    if (grid.length < 2 && (grid[0]?.length ?? 0) < 2) return
    e.preventDefault()
    const start = subjects.indexOf(subject)
    if (grid.slice(0, rows.length - i).some((cols, r) => !rows[i + r].current && cols.some(Boolean))) {
      toast.error("粘贴范围包含已转班或离班学生，请分段粘贴")
      return
    }
    const entries = grid
      .slice(0, rows.length - i)
      .flatMap((cols, r) =>
        cols
          .slice(0, subjects.length - start)
          .flatMap((value, c) =>
            value === "" ? [] : [{ student: rows[i + r].student.id, subject: subjects[start + c], value }],
          ),
      )
    const bad = entries.filter((x) => parseScoreValue(x.value) === null)
    if (bad.length) {
      toast.error(`有 ${bad.length} 个格子看不懂（例如「${bad[0].value}」），没有保存`)
      return
    }
    if (entries.length === 0) return
    autosave.queue.edit(
      entries.map(({ student, subject: sub, value }) => ({ key: `${student}:${sub}`, value })),
      true,
    )
  }

  return (
    <div className="space-y-4">
      <p className="no-print text-xs text-muted-foreground">
        输入后自动保存，按回车跳到下一位；可从 Excel 复制单列或多列分数粘贴到起始格。没考填「请假」或「缺考」。
      </p>
      <EntrySaveStatus state={autosave} onRetry={autosave.queue.retry} onDiscard={autosave.queue.discard} />
      {rows.length === 0 ? (
        <Empty>这个班还没有学生，请先在「设置 → 导入名册」导入学生。</Empty>
      ) : (
        <Card className="min-w-0 overflow-hidden p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-20">学号</TableHead>
                  <TableHead className="sticky left-0 z-10 w-24 bg-card">姓名</TableHead>
                  {exam.subjects.map((s) => (
                    <TableHead key={s.name} className="w-24 whitespace-nowrap">
                      {s.name}
                      <span className="font-normal text-muted-foreground">（{fmt(s.full)}）</span>
                    </TableHead>
                  ))}
                  {hasTotal && (
                    <>
                      <TableHead className="w-18 text-right">{TOTAL}</TableHead>
                      <TableHead className="w-14 text-right">班排</TableHead>
                    </>
                  )}
                  <TableHead>备注</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={r.student.id}>
                    <TableCell className="py-1.5 whitespace-nowrap text-muted-foreground tabular-nums">
                      {r.student.studentNo}
                    </TableCell>
                    <TableCell className="sticky left-0 z-10 bg-card py-1.5 font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openStudentSheet({ id: r.student.id, name: r.student.name })}
                        className="underline-offset-4 hover:underline"
                      >
                        {r.student.name}
                      </button>
                    </TableCell>
                    {exam.subjects.map((s) => {
                      const k = key(i, s.name)
                      const cell = r.cells[s.name]
                      return (
                        <TableCell key={s.name} className="py-1">
                          {r.current && (
                            <Input
                              ref={(el) => {
                                inputs.current[k] = el
                              }}
                              value={autosave.drafts[k]?.value ?? cellText(cell)}
                              aria-invalid={!!autosave.errors[k]}
                              inputMode="decimal"
                              aria-label={`${r.student.name} ${s.name}`}
                              className={cn(
                                "no-print h-8 w-20 tabular-nums md:h-7",
                                !(k in autosave.drafts) && levelClass(cell?.score, s.full),
                              )}
                              onChange={(e) => autosave.queue.edit([{ key: k, value: e.target.value }])}
                              onKeyDown={(e) => onKeyDown(e, i, s.name)}
                              onBlur={(e) => void save(i, s.name, e.currentTarget.value.trim())}
                              onPaste={(e) => void onPaste(e, i, s.name)}
                              onFocus={(e) => e.currentTarget.select()}
                            />
                          )}
                          <span
                            className={cn(
                              r.current && "hidden print:inline",
                              "tabular-nums",
                              levelClass(cell?.score, s.full),
                            )}
                          >
                            {cellText(cell)}
                          </span>
                        </TableCell>
                      )
                    })}
                    {hasTotal && (
                      <>
                        <TableCell
                          className={cn(
                            "py-1.5 text-right font-medium whitespace-nowrap tabular-nums",
                            levelClass(r.cells[TOTAL]?.score, fullOf(exam.subjects, TOTAL)),
                          )}
                        >
                          {fmt(r.cells[TOTAL]?.score)}
                        </TableCell>
                        <TableCell className="py-1.5 text-right whitespace-nowrap text-muted-foreground tabular-nums">
                          {r.cells[TOTAL]?.classRank ?? ""}
                        </TableCell>
                      </>
                    )}
                    <TableCell className="py-1.5 text-xs text-muted-foreground whitespace-normal">{r.note}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
      {rows.length > 0 && <StatsTable stats={detail.stats} />}
    </div>
  )
}

function StatsTable({ stats }: { stats: Detail["stats"] }) {
  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <div className="overflow-x-auto">
        <Table className="tabular-nums">
          <TableHeader>
            <TableRow>
              {["科目", "人数", "均分", "中位数", "最高", "最低", "及格率", "优秀率"].map((h, i) => (
                <TableHead key={h} className={cn(i > 0 && "w-20 text-right")}>
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {stats.map((s) => (
              <TableRow key={s.subject}>
                <TableCell className="font-medium whitespace-nowrap">
                  {s.subject}
                  <span className="text-xs font-normal text-muted-foreground">（{fmt(s.full)}）</span>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">{s.count}</TableCell>
                <TableCell className="text-right whitespace-nowrap font-medium">{fmt(s.avg)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">{fmt(s.median)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">{fmt(s.max)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">{fmt(s.min)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">{pct(s.passRate)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">{pct(s.excellentRate)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  )
}

const rateChartConfig = {
  passRate: { label: "及格率", color: "var(--chart-1)" },
  excellentRate: { label: "优秀率", color: "var(--chart-2)" },
} satisfies ChartConfig

function Analysis({ detail }: { detail: Detail }) {
  const { exam } = detail
  const { openStudentSheet } = useWorkspace()
  const [subject, setSubject] = useState(detail.subjects.includes(TOTAL) ? TOTAL : detail.subjects[0])
  const [by, setBy] = useState<"rank" | "score">("rank")
  const [compareTo, setCompareTo] = useState<number | undefined>()
  const others = useOp("exams.list", { class: exam.classCode, limit: 200 })
  const analysis = useOp("exams.analyze", { exam: exam.id, subject, by, compareTo })
  const award = useOpMutation("exams.awardProgress")

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-xs text-muted-foreground">科目</span>
          <Picker
            label="科目"
            value={subject}
            onChange={setSubject}
            options={detail.subjects.map((s) => ({ value: s, label: s }))}
          />
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-xs text-muted-foreground">对比</span>
          <Picker
            label="对比的考试"
            value={compareTo ? String(compareTo) : ""}
            onChange={(v) => setCompareTo(v ? Number(v) : undefined)}
            options={[
              { value: "", label: "上一场考试" },
              ...(others.data ?? [])
                .filter((e) => e.id !== exam.id)
                .map((e) => ({ value: String(e.id), label: e.title })),
            ]}
          />
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-xs text-muted-foreground">按</span>
          <Picker
            label="比较方式"
            value={by}
            onChange={(v) => setBy(v as "rank" | "score")}
            options={[
              { value: "rank", label: "名次变化" },
              { value: "score", label: "分数变化" },
            ]}
          />
        </div>
      </div>

      <QueryState query={analysis}>
        {(a) => {
          const chartRows = a.stats
            .filter((s) => s.count > 0)
            .map((s) => ({
              subject: s.subject,
              passRate: Math.round((s.passRate ?? 0) * 100),
              excellentRate: Math.round((s.excellentRate ?? 0) * 100),
            }))

          return (
            <div className="space-y-5">
              <StatsTable stats={a.stats} />

              {chartRows.length > 0 && (
                <SectionCard title="各科及格率与优秀率">
                  <ChartContainer config={rateChartConfig} className="aspect-auto h-52 w-full">
                    <BarChart data={chartRows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="subject" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis
                        domain={[0, 100]}
                        tickLine={false}
                        axisLine={false}
                        fontSize={11}
                        tickFormatter={(v) => `${v}%`}
                      />
                      <ChartTooltip content={<ChartTooltipContent formatter={(v) => `${v}%`} />} />
                      <Bar
                        dataKey="passRate"
                        fill="var(--color-passRate)"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={32}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="excellentRate"
                        fill="var(--color-excellentRate)"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={32}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ChartContainer>
                </SectionCard>
              )}

              <SectionCard
                title="进步与退步"
                description={
                  a.progress && (
                    <>
                      {a.progress.subject} · 对比「{a.progress.compareExam.title}」 ·{" "}
                      {a.progress.by === "rank" ? "按班级名次" : "按分数（满分不同时折算）"}
                    </>
                  )
                }
                actions={
                  a.progress &&
                  a.progress.improved.length > 0 && (
                    <Button
                      size="sm"
                      disabled={award.isPending}
                      onClick={() =>
                        award.mutate({
                          exam: exam.id,
                          subject,
                          by,
                          compareTo: a.progress?.compareExam.id,
                          top: 5,
                        })
                      }
                      className="no-print h-8 gap-1.5 text-xs"
                    >
                      <Award className="size-3.5" aria-hidden />
                      进步前 5 名加分
                    </Button>
                  )
                }
              >
                {!a.progress ? (
                  <Empty>这个班在这场之前没有别的考试，暂时没法比较进退步。</Empty>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    <ProgressList
                      title="进步前列"
                      rows={a.progress.improved}
                      by={a.progress.by}
                      tone="good"
                      onPick={openStudentSheet}
                    />
                    <ProgressList
                      title="需关注退步"
                      rows={a.progress.declined}
                      by={a.progress.by}
                      tone="bad"
                      onPick={openStudentSheet}
                    />
                  </div>
                )}
              </SectionCard>

              <SectionCard
                title="临界生"
                description={`离及格线（${fmt(a.borderline.passLine)}）、优秀线（${fmt(a.borderline.excellentLine)}）差满分 10% 以内的学生。`}
              >
                <div className="grid gap-3 md:grid-cols-2">
                  <BorderList title="接近及格" rows={a.borderline.pass} onPick={openStudentSheet} />
                  <BorderList title="接近优秀" rows={a.borderline.excellent} onPick={openStudentSheet} />
                </div>
              </SectionCard>

              {a.peers.length > 0 && (
                <SectionCard title="同卷班级对比">
                  <div className="overflow-x-auto rounded-lg border bg-card">
                    <Table className="tabular-nums">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-24">科目</TableHead>
                          <TableHead>班级</TableHead>
                          <TableHead className="w-20 text-right">均分</TableHead>
                          <TableHead className="w-20 text-right">及格率</TableHead>
                          <TableHead className="w-20 text-right">优秀率</TableHead>
                          <TableHead className="w-24 text-right">本班均分差</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {a.peers.flatMap((p) =>
                          p.subjects.flatMap((s) => [
                            <TableRow key={`${p.exam.id}-${s.subject}-mine`}>
                              <TableCell className="font-medium whitespace-nowrap">{s.subject}</TableCell>
                              <TableCell className="whitespace-nowrap">{exam.className}</TableCell>
                              <TableCell className="text-right whitespace-nowrap">{fmt(s.mine.avg)}</TableCell>
                              <TableCell className="text-right whitespace-nowrap">{pct(s.mine.passRate)}</TableCell>
                              <TableCell className="text-right whitespace-nowrap">
                                {pct(s.mine.excellentRate)}
                              </TableCell>
                              <TableCell
                                rowSpan={2}
                                className={cn(
                                  "text-right font-medium whitespace-nowrap",
                                  (s.avgDiff ?? 0) > 0 && "text-success",
                                  (s.avgDiff ?? 0) < 0 && "text-destructive",
                                )}
                              >
                                {s.avgDiff == null ? "—" : `${s.avgDiff > 0 ? "+" : ""}${fmt(s.avgDiff)}`}
                              </TableCell>
                            </TableRow>,
                            <TableRow key={`${p.exam.id}-${s.subject}-theirs`} className="text-muted-foreground">
                              <TableCell />
                              <TableCell className="whitespace-nowrap">
                                <Link
                                  to="/exams/$id"
                                  params={{ id: String(p.exam.id) }}
                                  search={{ tab: "analysis" }}
                                  className="underline-offset-4 hover:underline"
                                >
                                  {p.className}
                                </Link>
                              </TableCell>
                              <TableCell className="text-right whitespace-nowrap">{fmt(s.theirs.avg)}</TableCell>
                              <TableCell className="text-right whitespace-nowrap">{pct(s.theirs.passRate)}</TableCell>
                              <TableCell className="text-right whitespace-nowrap">
                                {pct(s.theirs.excellentRate)}
                              </TableCell>
                            </TableRow>,
                          ]),
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </SectionCard>
              )}
            </div>
          )
        }}
      </QueryState>
    </div>
  )
}

type Progress = NonNullable<OpData<"exams.analyze">["progress"]>

function ProgressList({
  title,
  rows,
  by,
  tone,
  onPick,
}: {
  title: string
  rows: Progress["improved"]
  by: "rank" | "score"
  tone: "good" | "bad"
  onPick: (s: { id: number; name: string }) => void
}) {
  return (
    <div className="rounded-lg border bg-background/60 p-3.5">
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">暂无</p>
      ) : (
        <ul className="divide-y text-sm tabular-nums">
          {rows.map((r) => (
            <li key={r.student.id} className="flex items-center gap-3 py-1.5 first:pt-0 last:pb-0">
              <button
                type="button"
                onClick={() => onPick({ id: r.student.id, name: r.student.name })}
                className="w-16 shrink-0 truncate text-left font-medium underline-offset-4 hover:underline"
              >
                {r.student.name}
              </button>
              <span className="text-xs whitespace-nowrap text-muted-foreground">
                {by === "rank"
                  ? `第 ${r.rankBefore ?? "—"} → ${r.rankAfter ?? "—"} 名`
                  : `${fmt(r.before)} → ${fmt(r.after)}`}
              </span>
              <span
                className={cn(
                  "ml-auto shrink-0 font-medium whitespace-nowrap",
                  tone === "good" ? "text-success" : "text-destructive",
                )}
              >
                {tone === "good" ? "↑" : "↓"} {fmt(Math.abs(r.gain))}
                {by === "rank" ? " 名" : " 分"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function BorderList({
  title,
  rows,
  onPick,
}: {
  title: string
  rows: OpData<"exams.analyze">["borderline"]["pass"]
  onPick: (s: { id: number; name: string }) => void
}) {
  return (
    <div className="rounded-lg border bg-background/60 p-3.5">
      <h3 className="mb-2 text-sm font-medium">
        {title}（{rows.length}）
      </h3>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">暂无</p>
      ) : (
        <ul className="divide-y text-sm tabular-nums">
          {rows.map((r) => (
            <li key={r.student.id} className="flex items-center gap-3 py-1.5 first:pt-0 last:pb-0">
              <button
                type="button"
                onClick={() => onPick({ id: r.student.id, name: r.student.name })}
                className="w-16 shrink-0 truncate text-left font-medium underline-offset-4 hover:underline"
              >
                {r.student.name}
              </button>
              <span className="whitespace-nowrap">{fmt(r.score)}</span>
              <span className="ml-auto shrink-0 text-xs whitespace-nowrap text-muted-foreground">差 {fmt(r.gap)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
