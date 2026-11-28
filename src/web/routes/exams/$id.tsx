import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { cn } from "cn"
import { type ClipboardEvent, type KeyboardEvent, useRef, useState } from "react"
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
import { Empty, PageHeader, Picker, QueryState, SectionCard } from "@/web/components/common"
import { useDangerOp } from "@/web/components/danger"
import { EntrySaveStatus } from "@/web/components/entry-save-status"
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
import { Label } from "@/web/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/ui/tabs"
import { downloadCsv } from "@/web/lib/csv"
import { useOp, useOpMutation } from "@/web/lib/ops"
import { useEntryAutosave } from "@/web/lib/use-entry-autosave"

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
    <QueryState query={detail}>
      {(d) => (
        <div>
          <Header detail={d} />
          <Tabs
            value={tab}
            onValueChange={(value) => {
              if (value === "scores" || value === "analysis") void navigate({ search: { tab: value } })
            }}
          >
            <TabsList aria-label="考试视图" className="no-print mb-3 max-md:h-10!">
              <TabsTrigger value="scores" className="px-3">
                成绩录入
              </TabsTrigger>
              <TabsTrigger value="analysis" className="px-3">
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
    <>
      <Link
        to="/classes/$code"
        params={{ code: exam.classCode }}
        search={{ tab: "exams" }}
        className="no-print mb-2 inline-flex min-h-8 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        ← {exam.className}考试
      </Link>
      <PageHeader
        title={exam.title}
        subtitle={
          <>
            {exam.className} · {examTypes[exam.type as ExamType] ?? exam.type} · {exam.date ?? "无日期"} ·{" "}
            {exam.subjects.map((s) => `${s.name} ${fmt(s.full)}${s.inTotal ? "" : "（不计总分）"}`).join("、")}
            {detail.peers.length > 0 && ` · 同卷：${detail.peers.map((p) => p.className).join("、")}`}
          </>
        }
        actions={
          <>
            <EditExamDialog exam={exam} />
            <ActionMenu
              items={[
                { label: "导出 CSV", onSelect: exportCsv, disabled: detail.rows.length === 0 },
                { label: "打印", onSelect: () => window.print() },
              ]}
              danger={{ label: "删除考试", onSelect: () => void del.start({ exam: exam.id }) }}
            />
          </>
        }
      />
      {del.dialog}
    </>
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
        <Button size="sm" variant="outline">
          编辑考试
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
              <Button type="button" variant="outline">
                取消
              </Button>
            </DialogClose>
            <Button type="submit" disabled={update.isPending}>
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

/** 分数着色：低于满分 60% 红色，达到 85% 绿色 */
function levelClass(score: number | null | undefined, full: number) {
  const level = scoreLevel(score, full)
  return level === "low" ? "text-destructive" : level === "high" ? "text-success" : ""
}

// ---- 成绩录入：回车往下走、整列粘贴，和默写登记一样 ----

function ScoreEditor({ detail }: { detail: Detail }) {
  const { exam, rows } = detail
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
    autosave.queue.edit([{ key: key(i, subject), value }], true)
  }

  function focus(i: number, subject: string) {
    const el = inputs.current[key(i, subject)]
    el?.focus()
    el?.select()
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>, i: number, subject: string) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault()
      const val = e.currentTarget.value.trim()
      focus(i + 1, subject)
      void save(i, subject, val)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      focus(i - 1, subject)
    }
  }

  // 从 Excel 复制一列（或相邻几列）分数，从这一格开始往下、往右填
  function onPaste(e: ClipboardEvent<HTMLInputElement>, i: number, subject: string) {
    const lines = e.clipboardData.getData("text").split(/\r?\n/)
    if (lines.at(-1) === "") lines.pop()
    const grid = lines.map((l) => l.split("\t").map((x) => x.trim()))
    if (grid.length < 2 && (grid[0]?.length ?? 0) < 2) return
    e.preventDefault()
    const start = subjects.indexOf(subject)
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
      entries.map(({ student, subject, value }) => ({ key: `${student}:${subject}`, value })),
      true,
    )
  }

  return (
    <div>
      <p className="no-print mb-2.5 text-xs text-muted-foreground">
        输入后自动保存，按回车跳到下一位；可以从 Excel
        复制一列或几列分数，粘贴到起始格。没来考的填「请假」或「缺考」，不计入统计。
        {hasTotal && " 总分自动相加，名次按本班总分计算（有导入的班排时用导入的）。"}
      </p>
      <EntrySaveStatus state={autosave} onRetry={autosave.queue.retry} onDiscard={autosave.queue.discard} />
      {rows.length === 0 ? (
        <Empty
          action={
            <Button asChild size="sm" variant="outline">
              <Link to="/settings" hash="import-roster" hashScrollIntoView>
                去导入名册
              </Link>
            </Button>
          }
        >
          这个班还没有学生，先导入名册就能录入成绩。
        </Empty>
      ) : (
        <Card className={cn("min-w-0 py-0", exam.subjects.length <= 3 && "max-w-4xl")}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-20">学号</TableHead>
                <TableHead className="w-24">姓名</TableHead>
                {exam.subjects.map((s) => (
                  <TableHead key={s.name} className="w-26">
                    {s.name}
                    <span className="font-normal">（{fmt(s.full)}）</span>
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
                  <TableCell className="py-1 whitespace-nowrap text-muted-foreground tabular-nums">
                    {r.student.studentNo}
                  </TableCell>
                  <TableCell className="py-1 font-medium whitespace-nowrap">
                    <Link
                      to="/students/$id"
                      params={{ id: String(r.student.id) }}
                      className="underline-offset-4 hover:underline"
                    >
                      {r.student.name}
                    </Link>
                  </TableCell>
                  {exam.subjects.map((s) => {
                    const k = key(i, s.name)
                    const cell = r.cells[s.name]
                    return (
                      <TableCell key={s.name} className="py-1">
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
                        <span className={cn("hidden tabular-nums print:inline", levelClass(cell?.score, s.full))}>
                          {cellText(cell)}
                        </span>
                      </TableCell>
                    )
                  })}
                  {hasTotal && (
                    <>
                      <TableCell
                        className={cn(
                          "py-1 text-right font-medium whitespace-nowrap tabular-nums",
                          levelClass(r.cells[TOTAL]?.score, fullOf(exam.subjects, TOTAL)),
                        )}
                      >
                        {fmt(r.cells[TOTAL]?.score)}
                      </TableCell>
                      <TableCell className="py-1 text-right whitespace-nowrap text-muted-foreground tabular-nums">
                        {r.cells[TOTAL]?.classRank ?? ""}
                      </TableCell>
                    </>
                  )}
                  <TableCell className="py-1 text-xs text-muted-foreground whitespace-normal">{r.note}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      {rows.length > 0 && <StatsTable stats={detail.stats} />}
    </div>
  )
}

function StatsTable({ stats }: { stats: Detail["stats"] }) {
  return (
    <Card className="mt-4 min-w-0 max-w-4xl py-0">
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
              <TableCell className="text-right whitespace-nowrap">{fmt(s.avg)}</TableCell>
              <TableCell className="text-right whitespace-nowrap">{fmt(s.median)}</TableCell>
              <TableCell className="text-right whitespace-nowrap">{fmt(s.max)}</TableCell>
              <TableCell className="text-right whitespace-nowrap">{fmt(s.min)}</TableCell>
              <TableCell className="text-right whitespace-nowrap">{pct(s.passRate)}</TableCell>
              <TableCell className="text-right whitespace-nowrap">{pct(s.excellentRate)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  )
}

// ---- 考后分析 ----

function Analysis({ detail }: { detail: Detail }) {
  const { exam } = detail
  const [subject, setSubject] = useState(detail.subjects.includes(TOTAL) ? TOTAL : detail.subjects[0])
  const [by, setBy] = useState<"rank" | "score">("rank")
  const [compareTo, setCompareTo] = useState<number | undefined>()
  const others = useOp("exams.list", { class: exam.classCode, limit: 200 })
  const analysis = useOp("exams.analyze", { exam: exam.id, subject, by, compareTo })
  const award = useOpMutation("exams.awardProgress")

  return (
    <div className="max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-muted-foreground">科目</span>
          <Picker
            label="科目"
            value={subject}
            onChange={setSubject}
            options={detail.subjects.map((s) => ({ value: s, label: s }))}
          />
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-muted-foreground">对比</span>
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
          <span className="text-muted-foreground">按</span>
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
        {(a) => (
          <>
            <StatsTable stats={a.stats} />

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
                    variant="outline"
                    className="no-print ml-auto"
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
                  >
                    进步前 5 名加分
                  </Button>
                )
              }
            >
              {!a.progress ? (
                <Empty>这个班在这场之前没有别的考试，暂时没法比较进退步。</Empty>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  <ProgressList title="进步" rows={a.progress.improved} by={a.progress.by} tone="good" />
                  <ProgressList title="退步" rows={a.progress.declined} by={a.progress.by} tone="bad" />
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="临界生"
              description={`离及格线（${fmt(a.borderline.passLine)}）、优秀线（${fmt(a.borderline.excellentLine)}）差满分 10% 以内的学生。`}
            >
              <div className="grid gap-3 md:grid-cols-2">
                <BorderList title="接近及格" rows={a.borderline.pass} />
                <BorderList title="接近优秀" rows={a.borderline.excellent} />
              </div>
            </SectionCard>

            {a.peers.length > 0 && (
              <SectionCard title="同卷班级对比">
                <div className="overflow-hidden rounded-lg border bg-card">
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
                            <TableCell className="text-right whitespace-nowrap">{pct(s.mine.excellentRate)}</TableCell>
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
          </>
        )}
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
}: {
  title: string
  rows: Progress["improved"]
  by: "rank" | "score"
  tone: "good" | "bad"
}) {
  return (
    <div className="rounded-lg border bg-background/50 p-3.5">
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">没有</p>
      ) : (
        <ul className="divide-y text-sm tabular-nums">
          {rows.map((r) => (
            <li key={r.student.id} className="flex items-center gap-3 py-1.5 first:pt-0 last:pb-0">
              <Link
                to="/students/$id"
                params={{ id: String(r.student.id) }}
                className="w-16 shrink-0 truncate font-medium whitespace-nowrap underline-offset-4 hover:underline"
              >
                {r.student.name}
              </Link>
              <span className="whitespace-nowrap text-muted-foreground">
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

function BorderList({ title, rows }: { title: string; rows: OpData<"exams.analyze">["borderline"]["pass"] }) {
  return (
    <div className="rounded-lg border bg-background/50 p-3.5">
      <h3 className="mb-2 text-sm font-medium">
        {title}（{rows.length}）
      </h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">没有</p>
      ) : (
        <ul className="divide-y text-sm tabular-nums">
          {rows.map((r) => (
            <li key={r.student.id} className="flex items-center gap-3 py-1.5 first:pt-0 last:pb-0">
              <Link
                to="/students/$id"
                params={{ id: String(r.student.id) }}
                className="w-16 shrink-0 truncate font-medium whitespace-nowrap underline-offset-4 hover:underline"
              >
                {r.student.name}
              </Link>
              <span className="whitespace-nowrap">{fmt(r.score)}</span>
              <span className="ml-auto shrink-0 whitespace-nowrap text-muted-foreground">差 {fmt(r.gap)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
