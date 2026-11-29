import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { cn } from "cn"
import { AlertCircle, ArrowLeft, Check, ClipboardPaste, Eye, Pencil, Search, Sparkles } from "lucide-react"
import { type ClipboardEvent, type KeyboardEvent, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import {
  type CheckKind,
  type CheckMode,
  checkKinds,
  checkModes,
  isReciteDone,
  marks,
  modeMarks,
  parseResultValue,
  reciteTickValue,
  resultText,
} from "@/modules/checks/shared"
import type { OpData } from "@/server/registry"
import { fmt, pct } from "@/shared/format"
import { ActionMenu } from "@/web/components/action-menu"
import { Empty, QueryState } from "@/web/components/common"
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/web/components/ui/dialog"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Label } from "@/web/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/web/components/ui/select"
import { Textarea } from "@/web/components/ui/textarea"
import { downloadCsv } from "@/web/lib/csv"
import { useOp, useOpMutation } from "@/web/lib/ops"
import { useEntryAutosave } from "@/web/lib/use-entry-autosave"

export const Route = createFileRoute("/checks/$id")({ component: CheckFocusPage })

type Detail = OpData<"checks.get">
type Row = Detail["rows"][number]
type RowFilter = "all" | "unrecorded" | "failed"

function CheckFocusPage() {
  const { id } = Route.useParams()
  const detail = useOp("checks.get", { check: Number(id) })
  return <QueryState query={detail}>{(d) => <FocusEntryWorkspace key={d.check.id} detail={d} />}</QueryState>
}

const display = resultText
const entryText = (r: Parameters<typeof resultText>[0]) => (r?.score != null ? String(r.score) : display(r))

function FocusEntryWorkspace({ detail }: { detail: Detail }) {
  const { check, rows, stats } = detail
  const navigate = useNavigate()
  const siblingChecks = useOp("checks.list", { class: check.classCode, limit: 20 })
  const record = useOpMutation("checks.record", { silent: true })
  const recordWithToast = useOpMutation("checks.record")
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
  const [filter, setFilter] = useState<RowFilter>("all")
  const [query, setQuery] = useState("")
  const [showOverview, setShowOverview] = useState(false)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState("")
  const inputs = useRef<Map<number, HTMLInputElement>>(new Map())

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

  const unrecordedCount = rows.filter((r) => !r.result).length
  const failedCount = rows.filter((r) => r.status === "failed" && !r.result?.clearedAt).length
  const progressPct = rows.length > 0 ? Math.round((stats.entered / rows.length) * 100) : 0
  const hasDrafts = Object.keys(autosave.drafts).length > 0

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((r) => {
      if (filter === "unrecorded" && r.result != null) return false
      if (filter === "failed" && !(r.status === "failed" && !r.result?.clearedAt)) return false
      if (q && !r.student.name.toLowerCase().includes(q) && !r.student.studentNo.toLowerCase().includes(q)) return false
      return true
    })
  }, [rows, filter, query])

  function saveRow(studentId: number, current: boolean, value: string) {
    if (!current) return
    autosave.queue.edit([{ key: String(studentId), value }], true)
  }

  function focusFiltered(idx: number, step = 1) {
    for (let j = idx; j >= 0 && j < filteredRows.length; j += step) {
      const el = inputs.current.get(filteredRows[j].student.id)
      if (el && !el.disabled) {
        el.focus()
        el.select()
        return
      }
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>, filteredIdx: number, row: Row) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault()
      const val = e.currentTarget.value.trim()
      focusFiltered(filteredIdx + 1, 1)
      saveRow(row.student.id, row.current, val)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      focusFiltered(filteredIdx - 1, -1)
    }
  }

  function applyBulkLines(lines: string[], startIndex: number) {
    const slice = lines.slice(0, rows.length - startIndex)
    if (slice.some((value, i) => value && !rows[startIndex + i].current)) {
      toast.error("粘贴范围包含已转班或离班学生，请分段粘贴")
      return false
    }
    const entries = slice
      .map((value, i) => ({ student: rows[startIndex + i].student.id, value }))
      .filter((x) => x.value !== "")
    const bad = entries.filter((x) => parseResultValue(x.value) === null)
    if (bad.length) {
      toast.error(`有 ${bad.length} 个格子看不懂（例如「${bad[0].value}」），没有保存`)
      return false
    }
    if (entries.length === 0) return false
    autosave.queue.edit(
      entries.map(({ student, value }) => ({ key: String(student), value })),
      true,
    )
    return true
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>, row: Row) {
    const text = e.clipboardData.getData("text")
    const lines = text.split(/\r?\n/).map((l) => l.split("\t")[0].trim())
    if (lines.at(-1) === "") lines.pop()
    if (lines.length < 2) return
    e.preventDefault()
    const idx = rows.findIndex((r) => r.student.id === row.student.id)
    if (idx !== -1) applyBulkLines(lines, idx)
  }

  function submitPasteDialog() {
    const lines = pasteText.split(/\r?\n/).map((l) => l.split("\t")[0].trim())
    if (lines.at(-1) === "") lines.pop()
    if (lines.length === 0) return
    if (applyBulkLines(lines, 0)) {
      setPasteText("")
      setPasteOpen(false)
    }
  }

  function exportCsv() {
    downloadCsv(`${check.className}-${check.title}`, [
      ["学号", "姓名", "结果", "状态", "上回"],
      ...rows.map((r) => [r.student.studentNo, r.student.name, display(r.result), statusText(r), display(r.previous)]),
    ])
  }

  return (
    <div className="min-h-svh bg-background">
      {/* 极简专注顶栏 */}
      <header className="no-print sticky top-0 z-30 border-b bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex min-h-13 max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="outline" className="h-8 gap-1 px-2.5 text-xs">
              <Link to="/">
                <ArrowLeft className="size-3.5" aria-hidden />
                返回今天
              </Link>
            </Button>

            {(siblingChecks.data?.length ?? 0) > 1 ? (
              <Select
                value={String(check.id)}
                onValueChange={(val) => void navigate({ to: "/checks/$id", params: { id: val } })}
              >
                <SelectTrigger aria-label="切换检查场次" className="h-8 max-w-60 text-xs font-medium">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {(siblingChecks.data ?? []).map((item) => (
                    <SelectItem key={item.id} value={String(item.id)}>
                      {item.className} · {item.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="truncate text-sm font-semibold">
                {check.className} · {check.title}
              </span>
            )}

            <Badge variant="outline" className="hidden text-xs font-normal sm:inline-flex">
              {check.subject}
            </Badge>
            <span className="hidden text-xs text-muted-foreground lg:inline">
              {!isMark ? `满分 ${fmt(check.fullScore)}` : checkModes[check.mode as CheckMode]}
              {check.requirePass ? (isMark ? " · 判定过关" : ` · 过关线 ${fmt(check.passLine)}`) : ""}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-2 sm:flex">
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progressPct}%` }} />
              </div>
              <span className="text-xs font-medium tabular-nums">
                {stats.entered}/{rows.length}
              </span>
            </div>

            <Badge
              variant="secondary"
              className={cn(
                "text-xs font-normal",
                autosave.saving
                  ? "bg-primary/10 text-primary"
                  : hasDrafts
                    ? "bg-warning/10 text-warning"
                    : "bg-success/10 text-success",
              )}
            >
              {autosave.saving ? "保存中…" : hasDrafts ? "待保存" : "已自动保存"}
            </Badge>

            <EditCheckDialog check={check} />
            <ActionMenu
              iconOnly
              label="检查更多操作"
              items={[
                {
                  label: showOverview ? "返回录入视图" : "整班总览（打印）",
                  onSelect: () => setShowOverview((v) => !v),
                },
                { label: "导出 CSV", onSelect: exportCsv, disabled: rows.length === 0 },
                { label: "打印", onSelect: () => window.print() },
              ]}
              danger={{ label: "删除检查", onSelect: () => void del.start({ check: check.id }) }}
            />
          </div>
        </div>
      </header>
      {del.dialog}

      <div className="mx-auto max-w-6xl px-3 py-4 sm:px-5 lg:py-6">
        <EntrySaveStatus state={autosave} onRetry={autosave.queue.retry} onDiscard={autosave.queue.discard} />

        {/* 打印/总览视图 */}
        <div className={cn(showOverview ? "block" : "hidden print:block")}>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h1 className="text-lg font-semibold">
                {check.className} · {check.title}
              </h1>
              <p className="text-xs text-muted-foreground">
                {check.subject} · {checkKinds[check.kind as CheckKind]} · {check.date ?? "无日期"} · 已录{" "}
                {stats.entered}/{rows.length}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setShowOverview(false)} className="no-print">
              返回录入
            </Button>
          </div>
          <CheckOverview rows={rows} requirePass={check.requirePass} />
        </div>

        {/* 主录入视图 */}
        <div className={cn("no-print grid gap-5 lg:grid-cols-[1fr_18rem]", showOverview && "hidden")}>
          <Card className="min-w-0 overflow-hidden p-0">
            {/* 筛选与工具条 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/20 px-3.5 py-2.5 sm:px-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all", label: `全部 (${rows.length})` },
                    { id: "unrecorded", label: `未录 (${unrecordedCount})` },
                    ...(check.requirePass ? [{ id: "failed" as const, label: `未过关 (${failedCount})` }] : []),
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setFilter(chip.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors tabular-nums",
                      filter === chip.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-36 sm:w-44">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜姓名/学号…"
                    aria-label="搜索学生"
                    className="h-8 pl-8 text-xs"
                  />
                </div>

                {!isMark && (
                  <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
                    <DialogTrigger asChild>
                      <Button size="sm" variant="outline" className="h-8 gap-1.5 px-2.5 text-xs">
                        <ClipboardPaste className="size-3.5" aria-hidden />
                        <span className="hidden sm:inline">从 Excel 整列粘贴</span>
                        <span className="sm:hidden">粘贴</span>
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-md">
                      <DialogHeader>
                        <DialogTitle>从 Excel 整列粘贴</DialogTitle>
                        <DialogDescription>
                          按学号顺序每行一个分数（或「请假」「免」），从第一位学生开始自动填入。
                        </DialogDescription>
                      </DialogHeader>
                      <Textarea
                        value={pasteText}
                        onChange={(e) => setPasteText(e.target.value)}
                        placeholder={"98\n100\n76\n请假"}
                        className="h-44 font-mono text-xs"
                        autoFocus
                      />
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button variant="outline" size="sm">
                            取消
                          </Button>
                        </DialogClose>
                        <Button size="sm" disabled={!pasteText.trim()} onClick={submitPasteDialog}>
                          填入并保存
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                )}
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="p-6">
                <Empty>这个班还没有学生，先在「设置 → 导入名册」导入名单即可开始登记。</Empty>
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">当前筛选条件下没有学生</div>
            ) : isReciteMark ? (
              /* 背书单手一键点选列表 */
              <div className="divide-y">
                {filteredRows.map((row) => {
                  const done = isReciteDone(check.mode, row.result)
                  const busy = !row.current || (!!autosave.drafts[row.student.id] && autosave.saving)
                  const allowed = modeMarks[check.mode as CheckMode] ?? modeMarks.mark
                  return (
                    <div
                      key={row.student.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 transition-colors sm:px-4",
                        done && "bg-success/5",
                      )}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => saveRow(row.student.id, row.current, done ? "" : reciteTickValue(check.mode))}
                        className="flex min-h-10 min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={cn(
                            "flex size-6 shrink-0 items-center justify-center rounded-md border transition-colors",
                            done
                              ? "border-success bg-success text-white"
                              : "border-border bg-background text-transparent",
                          )}
                        >
                          <Check className="size-4" />
                        </span>
                        <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">
                          {row.student.studentNo}
                        </span>
                        <span className="truncate text-sm font-medium">{row.student.name}</span>
                        {row.result && !done && (
                          <Badge variant={row.status === "failed" ? "warning" : "secondary"} className="text-xs">
                            {display(row.result)}
                          </Badge>
                        )}
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        {allowed
                          .filter((m) => m !== "pass" && m !== "full")
                          .map((m) => (
                            <Button
                              key={m}
                              size="xs"
                              variant={row.result?.mark === m ? "secondary" : "ghost"}
                              disabled={busy}
                              onClick={() =>
                                saveRow(row.student.id, row.current, row.result?.mark === m ? "" : marks[m])
                              }
                              className="h-8 px-2 text-xs text-muted-foreground"
                            >
                              {marks[m]}
                            </Button>
                          ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              /* 分数 / 标记连续回车录入列表 */
              <div className="divide-y">
                {filteredRows.map((row, idx) => {
                  const val = autosave.drafts[row.student.id]?.value ?? entryText(row.result)
                  const busy = !!autosave.drafts[row.student.id] && autosave.saving
                  const isFull = !isMark && row.result?.score != null && row.result.score >= check.fullScore
                  return (
                    <div
                      key={row.student.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 transition-colors hover:bg-muted/20 sm:px-4"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                        <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">
                          {row.student.studentNo}
                        </span>
                        <span className="min-w-14 truncate text-sm font-medium">{row.student.name}</span>
                        {detail.previousCheck && row.previous && (
                          <span className="hidden text-xs text-muted-foreground tabular-nums sm:inline">
                            上次 {display(row.previous)}
                          </span>
                        )}
                        <RowStatusBadge
                          row={row}
                          requirePass={check.requirePass}
                          isFull={isFull}
                          onClear={() => row.result && clear.mutate({ resultIds: [row.result.id] })}
                        />
                        {row.missingPoints < 0 && (
                          <span className="text-xs text-destructive tabular-nums">未登记 {fmt(row.missingPoints)}</span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {!row.current ? (
                          <span className="text-sm text-muted-foreground">{display(row.result) || "—"}</span>
                        ) : isMark ? (
                          <div className="flex flex-wrap gap-1">
                            {(modeMarks[check.mode as CheckMode] ?? modeMarks.mark).map((m) => (
                              <Button
                                key={m}
                                size="xs"
                                disabled={busy}
                                variant={row.result?.mark === m ? "default" : "outline"}
                                onClick={() =>
                                  saveRow(row.student.id, row.current, row.result?.mark === m ? "" : marks[m])
                                }
                                className="h-8 px-2.5 text-xs"
                              >
                                {marks[m]}
                              </Button>
                            ))}
                          </div>
                        ) : (
                          <>
                            <Input
                              ref={(el) => {
                                if (el) inputs.current.set(row.student.id, el)
                                else inputs.current.delete(row.student.id)
                              }}
                              value={val}
                              aria-invalid={!!autosave.errors[row.student.id]}
                              aria-label={`${row.student.name}的本次成绩`}
                              inputMode="decimal"
                              placeholder="分数"
                              className="h-9 w-20 text-center text-sm font-medium tabular-nums sm:h-8"
                              onChange={(e) =>
                                autosave.queue.edit([{ key: String(row.student.id), value: e.target.value }])
                              }
                              onKeyDown={(e) => onKeyDown(e, idx, row)}
                              onBlur={(e) => saveRow(row.student.id, row.current, e.currentTarget.value.trim())}
                              onPaste={(e) => onPaste(e, row)}
                              onFocus={(e) => e.currentTarget.select()}
                            />
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              tabIndex={-1}
                              disabled={busy}
                              onClick={() => saveRow(row.student.id, row.current, String(check.fullScore))}
                              className="h-9 px-2.5 text-xs sm:h-8"
                            >
                              满分
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              tabIndex={-1}
                              disabled={busy}
                              onClick={() => saveRow(row.student.id, row.current, "请假")}
                              className="h-9 px-2 text-xs text-muted-foreground sm:h-8"
                            >
                              请假
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          {/* 右侧实时统计栏 */}
          <aside className="space-y-3 lg:sticky lg:top-18 lg:self-start">
            <Card className="space-y-3.5 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">实时统计</h2>
                <button
                  type="button"
                  onClick={() => setShowOverview(true)}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  <Eye className="size-3.5" />
                  总览
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                <div className="rounded-lg bg-muted/50 px-3 py-2.5">
                  <div className="text-[11px] text-muted-foreground">已录</div>
                  <div className="mt-0.5 text-base font-semibold">{stats.entered}</div>
                </div>
                <div className="rounded-lg bg-muted/50 px-3 py-2.5">
                  <div className="text-[11px] text-muted-foreground">未录</div>
                  <div className={cn("mt-0.5 text-base font-semibold", unrecordedCount > 0 && "text-warning")}>
                    {unrecordedCount}
                  </div>
                </div>
                <div className="rounded-lg bg-muted/50 px-3 py-2.5">
                  <div className="text-[11px] text-muted-foreground">{!isMark ? "当前均分" : "当前达标率"}</div>
                  <div className="mt-0.5 text-base font-semibold">
                    {!isMark ? fmt(stats.avg) || "—" : pct(stats.passRate)}
                  </div>
                </div>
                <div className="rounded-lg bg-muted/50 px-3 py-2.5">
                  <div className="text-[11px] text-muted-foreground">{!isMark ? "满分自动 +1" : "已达标"}</div>
                  <div className="mt-0.5 text-base font-semibold text-success">
                    {!isMark ? `${stats.full} 人` : `${stats.passed} 人`}
                  </div>
                </div>
                {check.requirePass && (
                  <div className="col-span-2 flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2.5">
                    <span className="text-xs text-muted-foreground">将进入待过关</span>
                    <span
                      className={cn("text-base font-semibold", failedCount > 0 ? "text-warning" : "text-foreground")}
                    >
                      {failedCount} 人
                    </span>
                  </div>
                )}
              </div>

              <p className="text-xs leading-relaxed text-muted-foreground">
                {check.requirePass && (
                  <>
                    当前达标率：<strong className="font-medium text-foreground">{pct(stats.passRate)}</strong> ·{" "}
                  </>
                )}
                {isMark ? "点选即自动保存。" : "输入分数按 Enter 自动跳下一位，支持从 Excel 整列粘贴。"}
              </p>

              {check.kind === "dictation" && check.mode === "score" && unrecordedCount > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={recordWithToast.isPending}
                  onClick={() => recordWithToast.mutate({ check: check.id, rest: "full" })}
                  className="w-full gap-1.5 text-xs"
                >
                  <Sparkles className="size-3.5" aria-hidden />
                  其余 {unrecordedCount} 人全部记满分
                </Button>
              )}

              {check.missingDeadline && unrecordedCount > 0 && detail.missingRule?.enabled && (
                <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/8 px-3 py-2.5 text-xs text-warning">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span>
                    截止 {check.missingDeadline} 24:00 仍有 {unrecordedCount} 人未登记将按自动规则{" "}
                    {fmt(detail.missingRule.delta)} 分。
                  </span>
                </div>
              )}

              <Button asChild size="sm" className="w-full">
                <Link to="/">完成并返回今天</Link>
              </Button>
            </Card>
          </aside>
        </div>
      </div>
    </div>
  )
}

function RowStatusBadge({
  row,
  requirePass,
  isFull,
  onClear,
}: {
  row: Row
  requirePass: boolean
  isFull: boolean
  onClear: () => void
}) {
  if (isFull) {
    return (
      <Badge variant="secondary" className="bg-success/12 text-success">
        满分 +1
      </Badge>
    )
  }
  if (!requirePass) return null
  if (row.status === "passed") {
    return (
      <Badge variant="secondary" className="bg-primary/10 text-primary">
        已过关
      </Badge>
    )
  }
  if (row.status === "leave") {
    return <Badge variant="secondary">请假</Badge>
  }
  if (row.status === "failed") {
    if (row.result?.clearedAt) {
      return <Badge variant="secondary">已补过</Badge>
    }
    return (
      <span className="inline-flex items-center gap-1.5">
        <Badge variant="warning">进待过关</Badge>
        <button type="button" onClick={onClear} className="text-xs text-primary underline-offset-4 hover:underline">
          销账
        </button>
      </span>
    )
  }
  return null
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
        <Button size="icon" variant="ghost" aria-label="编辑检查设置" className="size-8 text-muted-foreground">
          <Pencil className="size-3.5" />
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
          <span className="min-w-0 flex-1 truncate font-medium whitespace-nowrap">{row.student.name}</span>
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
