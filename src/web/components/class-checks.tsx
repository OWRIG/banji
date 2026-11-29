import { Link } from "@tanstack/react-router"
import { cn } from "cn"
import { Check, Download, PenLine, Plus } from "lucide-react"
import { useEffect, useMemo } from "react"
import { type CheckKind, checkKinds, type Mark, marks } from "@/modules/checks/shared"
import { fmt, pct } from "@/shared/format"
import { ActionMenu } from "@/web/components/action-menu"
import { Empty, QueryState } from "@/web/components/common"
import { useDangerOp } from "@/web/components/danger"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Card } from "@/web/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/web/components/ui/toggle-group"
import type { ClassSummary } from "@/web/lib/class"
import { downloadCsv } from "@/web/lib/csv"
import { callOp, useOp, useOpMutation } from "@/web/lib/ops"
import { useWorkspace } from "@/web/lib/workspace-context"

export function ClassChecks({
  current,
  subjectFilter,
  creating,
  view,
  onCreatingChange,
  onViewChange,
}: {
  current: ClassSummary
  subjectFilter?: string
  creating?: boolean
  view: "list" | "pending" | "sheet"
  onCreatingChange: (open: boolean) => void
  onViewChange: (view: "list" | "pending" | "sheet") => void
}) {
  const { openNewCheck, openStudentSheet } = useWorkspace()
  const checks = useOp("checks.list", { class: current.code, subject: subjectFilter || undefined })
  const pending = useOp("pending.list", { class: current.code, subject: subjectFilter || undefined })
  const sheet = useOp(
    "checks.sheet",
    { class: current.code, subject: subjectFilter || undefined },
    { enabled: view === "sheet" },
  )
  const clear = useOpMutation("pending.clear")
  const del = useDangerOp("checks.delete", {
    title: "删除这场检查？",
    confirmLabel: "确认删除",
    describe: (p) => (
      <p>
        将删除「{p.title}」以及 {p.removedResults} 条登记结果，自动积分会一起撤销。
      </p>
    ),
  })

  // 如果 URL 带 ?new=true，弹出全局新建检查框并清掉标记
  useEffect(() => {
    if (creating) {
      openNewCheck({ classCode: current.code, subject: subjectFilter || undefined })
      onCreatingChange(false)
    }
  }, [creating, current.code, subjectFilter, openNewCheck, onCreatingChange])

  async function exportSheet() {
    const out = await callOp("checks.sheet", { class: current.code, subject: subjectFilter || undefined })
    const data = out.data
    downloadCsv(`${data.className}${subjectFilter ? `-${subjectFilter}` : ""}-检查总表`, [
      ["学号", "姓名", ...data.checks.map((c) => `${c.title}${c.date ? `(${c.date})` : ""}`)],
      ...data.rows.map((r) => [r.student.studentNo, r.student.name, ...r.values]),
    ])
  }

  const groupedPending = useMemo(() => {
    const map = new Map<
      number,
      {
        student: { id: number; name: string; studentNo: string }
        items: NonNullable<typeof pending.data>
      }
    >()
    for (const item of pending.data ?? []) {
      const existing = map.get(item.student.id)
      if (existing) existing.items.push(item)
      else map.set(item.student.id, { student: item.student, items: [item] })
    }
    return [...map.values()]
  }, [pending.data])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <ToggleGroup
          type="single"
          aria-label="检查视图"
          value={view}
          onValueChange={(v) => {
            if (v === "list" || v === "pending" || v === "sheet") onViewChange(v)
          }}
          variant="outline"
          spacing={0}
          className="bg-card"
        >
          <ToggleGroupItem value="list" className="px-3 text-xs data-on:bg-primary data-on:text-primary-foreground">
            检查场次（{checks.data?.length ?? 0}）
          </ToggleGroupItem>
          <ToggleGroupItem value="pending" className="px-3 text-xs data-on:bg-primary data-on:text-primary-foreground">
            待过关（{groupedPending.length}人）
          </ToggleGroupItem>
          <ToggleGroupItem value="sheet" className="px-3 text-xs data-on:bg-primary data-on:text-primary-foreground">
            检查总表
          </ToggleGroupItem>
        </ToggleGroup>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void exportSheet()} className="h-8 gap-1.5 text-xs">
            <Download className="size-3.5" aria-hidden />
            导出总表
          </Button>
          <Button
            size="sm"
            onClick={() => openNewCheck({ classCode: current.code, subject: subjectFilter || undefined })}
            className="h-8 gap-1.5 text-xs"
          >
            <Plus className="size-3.5" aria-hidden />
            新建检查
          </Button>
        </div>
      </div>

      {view === "list" && (
        <QueryState query={checks}>
          {(rows) =>
            rows.length === 0 ? (
              <Empty
                action={
                  <Button
                    size="sm"
                    onClick={() => openNewCheck({ classCode: current.code, subject: subjectFilter || undefined })}
                  >
                    新建第一场检查
                  </Button>
                }
              >
                还没有检查记录，点下方按钮创建默写或背书。
              </Empty>
            ) : (
              <Card className="overflow-hidden p-0">
                <div className="divide-y">
                  {rows.map((c) => {
                    const total = Math.max(current.studentCount, c.stats.entered)
                    const pctDone = total > 0 ? Math.min(100, Math.round((c.stats.entered / total) * 100)) : 0
                    const finished = total > 0 && c.stats.entered >= total
                    return (
                      <div
                        key={c.id}
                        className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to="/checks/$id"
                              params={{ id: String(c.id) }}
                              className="text-sm font-semibold underline-offset-4 hover:underline"
                            >
                              {c.title}
                            </Link>
                            <Badge variant="outline" className="text-xs font-normal">
                              {c.subject}
                            </Badge>
                            <Badge variant="secondary" className="text-xs font-normal">
                              {checkKinds[c.kind as CheckKind]}
                            </Badge>
                            {c.date && <span className="text-xs text-muted-foreground tabular-nums">{c.date}</span>}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
                            <span className="inline-flex items-center gap-2">
                              <span className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                                <span
                                  className={cn("block h-full rounded-full", finished ? "bg-success" : "bg-primary")}
                                  style={{ width: `${pctDone}%` }}
                                />
                              </span>
                              已录 {c.stats.entered}/{total}
                            </span>
                            {c.mode === "score" && c.stats.avg != null && <span>均分 {fmt(c.stats.avg)}</span>}
                            {c.requirePass && <span>达标率 {pct(c.stats.passRate)}</span>}
                            {c.pending > 0 && <span className="font-medium text-warning">待过关 {c.pending} 人</span>}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            asChild
                            size="sm"
                            variant={finished ? "outline" : "default"}
                            className="h-8 gap-1 text-xs"
                          >
                            <Link to="/checks/$id" params={{ id: String(c.id) }}>
                              <PenLine className="size-3.5" aria-hidden />
                              {finished ? "查看 / 修改" : "继续登记"}
                            </Link>
                          </Button>
                          <ActionMenu
                            iconOnly
                            label={`${c.title}操作`}
                            items={[]}
                            danger={{ label: "删除检查", onSelect: () => void del.start({ check: c.id }) }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </Card>
            )
          }
        </QueryState>
      )}

      {view === "pending" && (
        <QueryState query={pending}>
          {() =>
            groupedPending.length === 0 ? (
              <Empty>本班当前没有待过关记录。</Empty>
            ) : (
              <Card className="overflow-hidden p-0">
                <ul className="divide-y">
                  {groupedPending.map((g) => (
                    <li
                      key={g.student.id}
                      className="flex flex-col gap-2.5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-baseline gap-2">
                          <button
                            type="button"
                            onClick={() => openStudentSheet({ id: g.student.id, name: g.student.name })}
                            className="text-sm font-semibold underline-offset-4 hover:underline"
                          >
                            {g.student.name}
                          </button>
                          <span className="text-xs text-muted-foreground tabular-nums">{g.student.studentNo}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {g.items.map((item) => (
                            <span
                              key={item.resultId}
                              className="inline-flex items-center gap-1.5 rounded-md border bg-muted/35 px-2 py-1 text-xs"
                            >
                              <span className="text-muted-foreground">{item.check.subject}</span>
                              <Link
                                to="/checks/$id"
                                params={{ id: String(item.check.id) }}
                                className="font-medium underline-offset-4 hover:underline"
                              >
                                {item.check.title}
                              </Link>
                              <span className="font-medium text-warning tabular-nums">
                                {item.score != null ? `${fmt(item.score)}分` : (marks[item.mark as Mark] ?? item.mark)}
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={clear.isPending}
                        onClick={() => clear.mutate({ resultIds: g.items.map((i) => i.resultId) })}
                        className="shrink-0 gap-1 text-xs"
                      >
                        <Check className="size-3.5" />
                        已过关
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>
            )
          }
        </QueryState>
      )}

      {view === "sheet" && (
        <QueryState query={sheet}>
          {(data) =>
            data.checks.length === 0 ? (
              <Empty>还没有可汇总的检查。</Empty>
            ) : (
              <Card className="overflow-hidden p-0">
                <div className="overflow-x-auto">
                  <Table className="tabular-nums">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="sticky left-0 z-10 w-24 bg-card">学生</TableHead>
                        {data.checks.map((c) => (
                          <TableHead key={c.id} className="min-w-24 whitespace-nowrap">
                            <Link
                              to="/checks/$id"
                              params={{ id: String(c.id) }}
                              className="underline-offset-4 hover:underline"
                            >
                              {c.title}
                            </Link>
                            {c.date && (
                              <div className="text-[11px] font-normal text-muted-foreground">{c.date.slice(5)}</div>
                            )}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.rows.map((r) => (
                        <TableRow key={r.student.id}>
                          <TableCell className="sticky left-0 z-10 bg-card font-medium whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openStudentSheet({ id: r.student.id, name: r.student.name })}
                              className="underline-offset-4 hover:underline"
                            >
                              {r.student.name}
                            </button>
                          </TableCell>
                          {r.values.map((v, i) => (
                            <TableCell key={data.checks[i].id} className="whitespace-nowrap text-xs">
                              {v || <span className="text-muted-foreground/50">—</span>}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            )
          }
        </QueryState>
      )}

      {del.dialog}
    </div>
  )
}
