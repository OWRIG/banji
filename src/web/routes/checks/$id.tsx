import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { cn } from "cn"
import { type ClipboardEvent, type KeyboardEvent, useRef, useState } from "react"
import { toast } from "sonner"
import {
  type CheckKind,
  type CheckMode,
  checkKinds,
  checkModes,
  isReciteDone,
  levels,
  marks,
  modeMarks,
  parseResultValue,
  reciteTickValue,
  resultText,
} from "@/modules/checks/shared"
import type { OpData } from "@/server/registry"
import { fmt, pct } from "@/shared/format"
import { ActionMenu } from "@/web/components/action-menu"
import { ChoiceGroup, Empty, PageHeader, QueryState, Stat } from "@/web/components/common"
import { useDangerOp } from "@/web/components/danger"
import { EntrySaveStatus } from "@/web/components/entry-save-status"
import { SubjectField } from "@/web/components/subject-field"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Card } from "@/web/components/ui/card"
import { Checkbox } from "@/web/components/ui/checkbox"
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
import { Label } from "@/web/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { downloadCsv } from "@/web/lib/csv"
import { useOp, useOpMutation } from "@/web/lib/ops"
import { useEntryAutosave } from "@/web/lib/use-entry-autosave"

export const Route = createFileRoute("/checks/$id")({ component: CheckPage })

type Detail = OpData<"checks.get">
type Row = Detail["rows"][number]

function CheckPage() {
  const { id } = Route.useParams()
  const detail = useOp("checks.get", { check: Number(id) })
  // key：切换到另一场检查时重新挂载，清空输入草稿
  return <QueryState query={detail}>{(d) => <CheckEditor key={d.check.id} detail={d} />}</QueryState>
}

const display = resultText
const entryText = (r: Parameters<typeof resultText>[0]) => (r?.score != null ? String(r.score) : display(r))

function CheckEditor({ detail }: { detail: Detail }) {
  const { check, rows, stats } = detail
  const navigate = useNavigate()
  const record = useOpMutation("checks.record", { silent: true })
  const clear = useOpMutation("pending.clear")
  const del = useDangerOp("checks.delete", {
    title: "删除这场检查？",
    confirmLabel: "确认删除",
    describe: (p) => (
      <p>
        将删除「{p.title}」以及 {p.removedResults} 条登记结果，由它产生的自动积分会一起撤销。
      </p>
    ),
    onDone: () => navigate({ to: "/classes/$code", params: { code: check.classCode }, search: { tab: "checks" } }),
  })

  const isMark = check.mode !== "score"
  const isReciteMark = check.kind === "recite" && isMark
  const [view, setView] = useState<"tick" | "entry" | "overview">(isReciteMark ? "tick" : "entry")
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const autosave = useEntryAutosave(
    `checks:${check.id}`,
    Object.fromEntries(
      rows.map((r) => [
        String(r.student.id),
        {
          value: entryText(r.result),
          normalize: (value: string) => {
            const parsed = parseResultValue(value)
            return parsed === "clear" ? "" : parsed ? entryText(parsed) : value.trim()
          },
          validate: (value: string) => {
            const parsed = parseResultValue(value)
            const allowed = modeMarks[check.mode as CheckMode] ?? modeMarks.score
            if (
              parsed === null ||
              (parsed !== "clear" &&
                ((check.mode !== "score" && parsed.score != null) || (parsed.mark && !allowed.includes(parsed.mark))))
            ) {
              return `${r.student.name}：请填${isMark ? "" : "分数，或 "}${allowed.map((m) => marks[m]).join("/")}`
            }
            return null
          },
        },
      ]),
    ),
    (entries) =>
      record.mutateAsync({
        check: check.id,
        results: entries.map(({ key, value }) => ({ student: Number(key), value })),
      }),
  )
  const busyIds = Object.fromEntries(Object.keys(autosave.drafts).map((id) => [id, autosave.saving]))

  const exempt = useOpMutation("checks.record")

  function save(index: number, value: string) {
    autosave.queue.edit([{ key: String(rows[index].student.id), value }], true)
  }

  function toggleReciteTick(index: number) {
    const row = rows[index]
    const done = isReciteDone(check.mode, row.result)
    const nextValue = done ? "" : reciteTickValue(check.mode)
    void save(index, nextValue)
  }

  function focusInput(targetIndex: number) {
    for (let j = targetIndex; j >= 0 && j < rows.length; j += targetIndex >= 0 ? 1 : -1) {
      const el = inputs.current[j]
      if (el && !el.disabled) {
        el.focus()
        el.select()
        return
      }
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>, index: number) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault()
      const val = e.currentTarget.value.trim()
      focusInput(index + 1)
      void save(index, val)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      const prev = inputs.current[index - 1]
      prev?.focus()
      prev?.select()
    }
  }

  // 从 Excel 复制一整列分数，粘贴到某一行：从这一行开始往下填
  function onPaste(e: ClipboardEvent<HTMLInputElement>, index: number) {
    const text = e.clipboardData.getData("text")
    const lines = text.split(/\r?\n/).map((l) => l.split("\t")[0].trim())
    if (lines.at(-1) === "") lines.pop()
    if (lines.length < 2) return
    e.preventDefault()
    const entries = lines
      .slice(0, rows.length - index)
      .map((value, i) => ({ student: rows[index + i].student.id, value }))
      .filter((x) => x.value !== "")
    const bad = entries.filter((x) => parseResultValue(x.value) === null)
    if (bad.length) {
      toast.error(`有 ${bad.length} 个格子看不懂（例如「${bad[0].value}」），没有保存`)
      return
    }
    autosave.queue.edit(
      entries.map(({ student, value }) => ({ key: String(student), value })),
      true,
    )
  }

  function quick(index: number, value: string) {
    void save(index, value)
  }

  function exportCsv() {
    downloadCsv(`${check.className}-${check.title}`, [
      ["学号", "姓名", "结果", "状态", "上回"],
      ...rows.map((r) => [r.student.studentNo, r.student.name, display(r.result), statusText(r), display(r.previous)]),
    ])
  }

  const doneCount = isReciteMark ? rows.filter((r) => isReciteDone(check.mode, r.result)).length : 0
  const unrecordedCount = rows.length - stats.entered
  const specialCount = isReciteMark ? stats.entered - doneCount : 0

  return (
    <div>
      <Link
        to="/classes/$code"
        params={{ code: check.classCode }}
        search={{ tab: "checks" }}
        className="no-print mb-2 inline-flex min-h-8 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        ← {check.className}检查
      </Link>
      <PageHeader
        title={check.title}
        subtitle={
          <>
            <Badge variant="outline" className="mr-2 max-w-full whitespace-normal wrap-anywhere">
              {check.subject}
            </Badge>
            {check.className} · {checkKinds[check.kind as CheckKind]} · {check.date ?? "无日期"}
            {` · ${checkModes[check.mode as CheckMode] ?? check.mode}`}
            {!isMark && ` · 满分 ${fmt(check.fullScore)}`}
            {check.requirePass ? (isMark ? " · 判定过关" : ` · 过关线 ${fmt(check.passLine)}`) : " · 不判定过关"}
            {detail.previousCheck && ` · 上回：${detail.previousCheck.title}`}
          </>
        }
        actions={
          <>
            <EditCheckDialog check={check} />
            <ActionMenu
              items={[
                { label: "导出 CSV", onSelect: exportCsv, disabled: rows.length === 0 },
                { label: "打印", onSelect: () => window.print() },
              ]}
              danger={{ label: "删除检查", onSelect: () => void del.start({ check: check.id }) }}
            />
          </>
        }
      />
      {del.dialog}

      {check.missingDeadline && (
        <p className="mb-2 text-xs text-muted-foreground">
          {detail.missingRule?.enabled
            ? `未登记扣分：截止 ${check.missingDeadline} 当天结束（北京时间），仍未登记每人 ${fmt(detail.missingRule.delta)} 分；补填或清空登记会退回，请假、免测不扣。`
            : "当天未登记扣分规则已停用。"}
        </p>
      )}

      <div className="mb-2.5 flex flex-wrap gap-2">
        {isReciteMark && view === "tick" ? (
          <>
            <Stat label="已背" value={`${doneCount}/${rows.length}`} />
            <Stat label="未登记" value={unrecordedCount} />
            <Stat label="已录" value={`${stats.entered}/${rows.length}`} />
            {specialCount > 0 && <Stat label="特殊/分级" value={specialCount} />}
            {check.requirePass && (
              <>
                <Stat label="达标率" value={pct(stats.passRate)} />
                <Stat label="未达标" value={stats.failed} warning={stats.failed > 0} />
              </>
            )}
            {stats.leave > 0 && <Stat label="请假" value={stats.leave} />}
          </>
        ) : (
          <>
            <Stat label="已录" value={`${stats.entered}/${rows.length}`} />
            {check.requirePass && (
              <>
                <Stat label="达标率" value={pct(stats.passRate)} />
                <Stat label="未达标" value={stats.failed} warning={stats.failed > 0} />
              </>
            )}
            {!check.requirePass && !isMark && <Stat label="平均分" value={fmt(stats.avg) || "—"} />}
            {check.mode === "level" &&
              [...levels].reverse().map((l) => <Stat key={l} label={marks[l]} value={stats.levels[l] ?? 0} />)}
            <Stat label="请假" value={stats.leave} />
            {!isMark && <Stat label="满分" value={stats.full} />}
          </>
        )}
      </div>

      <div className="no-print mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <ChoiceGroup
          label="检查视图"
          value={view}
          options={[
            ...(isReciteMark ? [{ value: "tick" as const, label: "勾选背书" }] : []),
            { value: "entry", label: isReciteMark ? "详细登记" : "录入成绩" },
            { value: "overview", label: "整班总览" },
          ]}
          onChange={setView}
        />
        <p className="text-xs text-muted-foreground">
          {view === "overview"
            ? "按学号从上到下、从左到右排列，方便整班截图与打印。"
            : view === "tick"
              ? "点击学生行勾选完成，再点一次取消清除；其他情况点「详细登记」。"
              : isMark
                ? "点按钮直接保存，再点一次取消。"
                : "输入后自动保存，回车跳到下一位；支持粘贴 Excel 整列，也可以填 请假 / 免。"}
        </p>
      </div>
      <EntrySaveStatus state={autosave} onRetry={autosave.queue.retry} onDiscard={autosave.queue.discard} />
      {rows.length === 0 && (
        <Empty
          action={
            <Button asChild size="sm" variant="outline">
              <Link to="/settings" hash="import-roster" hashScrollIntoView>
                去导入名册
              </Link>
            </Button>
          }
        >
          这个班还没有学生，先导入名册就能开始登记。
        </Empty>
      )}
      <div className={cn(view === "overview" ? "" : "hidden print:block")}>
        <CheckOverview rows={rows} requirePass={check.requirePass} />
      </div>
      {isReciteMark && view === "tick" && rows.length > 0 && (
        <div className="no-print">
          <ReciteChecklist
            rows={rows}
            mode={check.mode}
            requirePass={check.requirePass}
            tracksMissing={!!check.missingDeadline}
            busyIds={busyIds}
            onToggle={toggleReciteTick}
          />
        </div>
      )}
      <div className={cn("no-print", view !== "entry" && "hidden")}>
        <Card className={cn("min-w-0 py-0", detail.previousCheck ? "max-w-3xl" : "max-w-2xl")}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="hidden w-20 sm:table-cell">学号</TableHead>
                <TableHead className="w-20 px-2 sm:w-28 sm:px-2.5">姓名</TableHead>
                {detail.previousCheck && <TableHead className="w-20 px-2 sm:px-2.5">上回</TableHead>}
                <TableHead className="px-2 sm:px-2.5">本次</TableHead>
                {check.requirePass && <TableHead className="w-28 px-2 sm:w-32 sm:px-2.5">状态</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => {
                const value = autosave.drafts[r.student.id]?.value ?? entryText(r.result)
                const busy = !!busyIds[r.student.id]
                return (
                  <TableRow key={r.student.id}>
                    <TableCell className="hidden py-1 text-sm whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">
                      {r.student.studentNo}
                    </TableCell>
                    <TableCell className="px-2 py-1 font-medium whitespace-nowrap sm:px-2.5">
                      <Link
                        to="/students/$id"
                        params={{ id: String(r.student.id) }}
                        className="underline-offset-4 hover:underline"
                      >
                        {r.student.name}
                      </Link>
                      <div className="text-[11px] font-normal text-muted-foreground tabular-nums sm:hidden">
                        {r.student.studentNo}
                      </div>
                      {r.missingPoints < 0 && (
                        <span className="ml-1 text-xs text-destructive">未登记 {fmt(r.missingPoints)}</span>
                      )}
                      {check.missingDeadline && !r.expected && !r.result && (
                        <div className="text-xs text-muted-foreground">免未登记扣分</div>
                      )}
                    </TableCell>
                    {detail.previousCheck && (
                      <TableCell
                        className={cn(
                          "px-2 py-1 whitespace-nowrap tabular-nums sm:px-2.5",
                          r.previous?.status === "failed" && "text-warning",
                        )}
                      >
                        {display(r.previous)}
                      </TableCell>
                    )}
                    <TableCell className="px-2 py-1 sm:px-2.5">
                      {isMark ? (
                        <div className="no-print flex flex-wrap gap-1">
                          {(modeMarks[check.mode as CheckMode] ?? modeMarks.mark).map((m) => (
                            <Button
                              key={m}
                              size="xs"
                              disabled={busy}
                              className="h-8 px-2.5 md:h-6 md:px-2"
                              variant={r.result?.mark === m ? "secondary" : "outline"}
                              onClick={() => quick(i, r.result?.mark === m ? "" : marks[m])}
                            >
                              {marks[m]}
                            </Button>
                          ))}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <Input
                            ref={(el) => {
                              inputs.current[i] = el
                            }}
                            value={value}
                            aria-invalid={!!autosave.errors[r.student.id]}
                            inputMode="decimal"
                            aria-label={`${r.student.name}的本次成绩`}
                            className="h-8 w-16 tabular-nums sm:w-20 md:h-7"
                            onChange={(e) =>
                              autosave.queue.edit([{ key: String(r.student.id), value: e.target.value }])
                            }
                            onKeyDown={(e) => onKeyDown(e, i)}
                            onBlur={(e) => void save(i, e.currentTarget.value.trim())}
                            onPaste={(e) => void onPaste(e, i)}
                            onFocus={(e) => e.currentTarget.select()}
                          />
                          <span className="no-print flex gap-0.5">
                            <Button
                              size="xs"
                              variant="ghost"
                              className="h-8 px-1.5 text-muted-foreground md:h-6"
                              disabled={busy}
                              tabIndex={-1}
                              onClick={() => quick(i, String(check.fullScore))}
                            >
                              满分
                            </Button>
                            <Button
                              size="xs"
                              variant="ghost"
                              className="h-8 px-1.5 text-muted-foreground md:h-6"
                              disabled={busy}
                              tabIndex={-1}
                              onClick={() => quick(i, "请假")}
                            >
                              请假
                            </Button>
                          </span>
                        </div>
                      )}
                      {!r.result && r.missingPoints < 0 && (
                        <Button
                          size="xs"
                          variant="outline"
                          className="mt-1"
                          disabled={!!autosave.drafts[r.student.id] || exempt.isPending}
                          onClick={() =>
                            exempt.mutate({ check: check.id, results: [{ student: r.student.id, value: null }] })
                          }
                        >
                          免未登记扣分
                        </Button>
                      )}
                    </TableCell>
                    {check.requirePass && (
                      <TableCell className="px-2 py-1 whitespace-nowrap sm:px-2.5">
                        <StatusCell row={r} onClear={() => r.result && clear.mutate({ resultIds: [r.result.id] })} />
                      </TableCell>
                    )}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      </div>
    </div>
  )
}

function EditCheckDialog({ check }: { check: Detail["check"] }) {
  const [open, setOpen] = useState(false)
  const [requirePass, setRequirePass] = useState(check.requirePass)
  const update = useOpMutation("checks.update")
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setRequirePass(check.requirePass)
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          编辑检查
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>编辑检查</DialogTitle>
        </DialogHeader>
        <form
          key={`${check.id}-${open}`}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            const fields = new FormData(event.currentTarget)
            update.mutate(
              {
                check: check.id,
                title: String(fields.get("title")),
                subject: String(fields.get("subject")),
                date: String(fields.get("date")) || null,
                requirePass,
                passLine: requirePass && check.mode === "score" ? Number(fields.get("passLine")) : undefined,
                fullScore: check.mode === "score" ? Number(fields.get("fullScore")) : undefined,
              },
              { onSuccess: () => setOpen(false) },
            )
          }}
        >
          <Field className="gap-2">
            <FieldLabel htmlFor="edit-check-title">标题 / 检查内容</FieldLabel>
            <Input id="edit-check-title" name="title" defaultValue={check.title} maxLength={100} autoFocus required />
          </Field>
          <SubjectField defaultValue={check.subject} />
          <Field className="gap-2">
            <FieldLabel htmlFor="edit-check-date">日期（可空）</FieldLabel>
            <Input id="edit-check-date" name="date" type="date" defaultValue={check.date ?? ""} />
          </Field>
          <Label>
            <Checkbox checked={requirePass} onCheckedChange={(checked) => setRequirePass(checked === true)} />
            判定过关
          </Label>
          {check.mode === "score" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field className="gap-2">
                <FieldLabel htmlFor="edit-check-full">满分</FieldLabel>
                <Input
                  id="edit-check-full"
                  name="fullScore"
                  type="number"
                  min={0.01}
                  step="any"
                  defaultValue={check.fullScore}
                  className="tabular-nums"
                  required
                />
              </Field>
              {requirePass && (
                <Field className="gap-2">
                  <FieldLabel htmlFor="edit-check-pass">过关线</FieldLabel>
                  <Input
                    id="edit-check-pass"
                    name="passLine"
                    type="number"
                    min={0}
                    step="any"
                    defaultValue={check.passLine}
                    className="tabular-nums"
                    required
                  />
                </Field>
              )}
            </div>
          )}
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

/** 背书简洁勾选名单：桌面按学号从上到下、从左到右分 2~3 栏，手机单栏整行可点。 */
function ReciteChecklist({
  rows,
  mode,
  requirePass,
  tracksMissing,
  busyIds,
  onToggle,
}: {
  rows: Row[]
  mode: string
  requirePass: boolean
  tracksMissing: boolean
  busyIds: Record<number, boolean>
  onToggle: (index: number) => void
}) {
  return (
    <div className="columns-1 gap-3 sm:columns-2 lg:columns-3">
      {rows.map((row, index) => {
        const done = isReciteDone(mode, row.result)
        const rawText = display(row.result)
        const busy = !!busyIds[row.student.id]
        const hasOtherResult = !done && rawText !== ""
        return (
          <Label
            key={row.student.id}
            className={cn(
              "mb-1.5 flex min-h-10 break-inside-avoid items-center gap-2.5 rounded-lg border bg-card px-2.5 py-1.5 text-sm font-normal transition-colors select-none has-[:focus-visible]:bg-accent/50 md:min-h-8 md:py-1",
              done ? "bg-muted/70" : "hover:bg-muted/40",
              busy ? "cursor-wait opacity-60" : "cursor-pointer",
            )}
          >
            <Checkbox
              checked={done}
              disabled={busy}
              aria-label={`${row.student.name} 已背`}
              onCheckedChange={() => {
                if (!busy) onToggle(index)
              }}
              className="after:hidden"
            />
            <span className="w-14 shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {row.student.studentNo}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium whitespace-nowrap" title={row.student.name}>
              {row.student.name}
            </span>
            {row.missingPoints < 0 && (
              <span className="shrink-0 text-xs whitespace-nowrap text-destructive">{fmt(row.missingPoints)} 分</span>
            )}
            {done ? (
              <span className="shrink-0 text-xs font-medium whitespace-nowrap text-success">
                ✓ 已背{row.result?.mark === "pass_retry" ? "（二次过）" : ""}
              </span>
            ) : hasOtherResult ? (
              <span
                className={cn(
                  "shrink-0 rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
                  row.result?.mark === "leave" || row.result?.mark === "exempt"
                    ? "bg-muted text-muted-foreground"
                    : requirePass && row.status === "failed" && !row.result?.clearedAt
                      ? "bg-warning/10 text-warning"
                      : "bg-accent text-foreground",
                )}
              >
                {rawText}
                {row.status === "failed" && row.result?.clearedAt ? "·已补过" : ""}
              </span>
            ) : (
              <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">
                {tracksMissing && !row.expected ? "免未登记扣分" : "未登记"}
              </span>
            )}
          </Label>
        )
      })}
    </div>
  )
}

/** 分栏使用 CSS 顺序流，屏幕和打印均按学号纵向阅读。 */
function CheckOverview({ rows, requirePass }: { rows: Row[]; requirePass: boolean }) {
  if (!rows.length) return null
  return (
    <div className="columns-1 gap-3 sm:columns-2 lg:columns-3 print:columns-3">
      {rows.map((row) => (
        <div
          key={row.student.id}
          className="mb-1 flex break-inside-avoid items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 text-sm leading-4"
        >
          <span className="w-14 shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            {row.student.studentNo}
          </span>
          <span className="min-w-0 flex-1 truncate font-medium whitespace-nowrap" title={row.student.name}>
            {row.student.name}
          </span>
          <span
            className={cn(
              "shrink-0 font-semibold whitespace-nowrap tabular-nums",
              row.status === "failed" && !row.result?.clearedAt && "text-warning",
              !display(row.result) && "font-normal text-muted-foreground",
            )}
          >
            {display(row.result) || "未录"}
          </span>
          {requirePass && (
            <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{statusText(row)}</span>
          )}
        </div>
      ))}
    </div>
  )
}

function statusText(r: Row) {
  if (r.status === "passed") return "达标"
  if (r.status === "leave") return "请假"
  if (r.status === "failed") return r.result?.clearedAt ? `已补过 ${r.result.clearedAt}` : "待过关"
  return ""
}

function StatusCell({ row, onClear }: { row: Row; onClear: () => void }) {
  if (row.status === "passed") return <Badge variant="secondary">达标</Badge>
  if (row.status === "leave") return <span className="text-muted-foreground">请假</span>
  if (row.status === "failed") {
    if (row.result?.clearedAt)
      return <span className="text-muted-foreground">✓ 已补过 {row.result.clearedAt.slice(5)}</span>
    return (
      <span className="flex items-center gap-2">
        <Badge variant="warning">待过关</Badge>
        <Button size="xs" variant="outline" className="no-print h-7 px-2.5 md:h-6 md:px-2" onClick={onClear}>
          已过关
        </Button>
      </span>
    )
  }
  return null
}
