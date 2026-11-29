import { Plus } from "lucide-react"
import { useState } from "react"
import { RuleManager } from "@/modules/points/rule-manager"
import { manualReason, PointEntryActions } from "@/modules/points/web"
import { Delta, Empty, QueryState } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Card } from "@/web/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/web/components/ui/toggle-group"
import type { ClassSummary } from "@/web/lib/class"
import { useOp } from "@/web/lib/ops"
import { useWorkspace } from "@/web/lib/workspace-context"

type Period = "week" | "month" | "all"
type View = "log" | "students" | "groups"

export function ClassPoints({ current }: { current: ClassSummary }) {
  const { openQuickPoints, openStudentSheet } = useWorkspace()
  const [period, setPeriod] = useState<Period>("week")
  const [view, setView] = useState<View>("log")

  const board = useOp("points.leaderboard", { class: current.code, period })
  const log = useOp("points.log", { class: current.code, limit: 150 })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            aria-label="积分视图"
            value={view}
            onValueChange={(v) => {
              if (v === "log" || v === "students" || v === "groups") setView(v)
            }}
            variant="outline"
            spacing={0}
            className="bg-card"
          >
            <ToggleGroupItem value="log" className="px-3 text-xs data-on:bg-primary data-on:text-primary-foreground">
              积分流水
            </ToggleGroupItem>
            <ToggleGroupItem
              value="students"
              className="px-3 text-xs data-on:bg-primary data-on:text-primary-foreground"
            >
              个人汇总
            </ToggleGroupItem>
            <ToggleGroupItem value="groups" className="px-3 text-xs data-on:bg-primary data-on:text-primary-foreground">
              小组汇总
            </ToggleGroupItem>
          </ToggleGroup>

          {view !== "log" && (
            <ToggleGroup
              type="single"
              aria-label="统计周期"
              value={period}
              onValueChange={(v) => {
                if (v === "week" || v === "month" || v === "all") setPeriod(v)
              }}
              variant="outline"
              spacing={0}
              className="bg-card"
            >
              <ToggleGroupItem value="week" className="px-2.5 text-xs data-on:bg-accent">
                本周
              </ToggleGroupItem>
              <ToggleGroupItem value="month" className="px-2.5 text-xs data-on:bg-accent">
                本月
              </ToggleGroupItem>
              <ToggleGroupItem value="all" className="px-2.5 text-xs data-on:bg-accent">
                全部
              </ToggleGroupItem>
            </ToggleGroup>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <RuleManager />
          <Button
            size="sm"
            onClick={() => openQuickPoints({ classCode: current.code })}
            className="h-8 gap-1.5 text-xs"
          >
            <Plus className="size-3.5" aria-hidden />
            极速记分
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">积分汇总与流水仅供老师本人查看，不对外公开。</p>

      {view === "log" && (
        <QueryState query={log}>
          {(rows) =>
            rows.length === 0 ? (
              <Empty
                action={
                  <Button size="sm" onClick={() => openQuickPoints({ classCode: current.code })}>
                    记第一笔分
                  </Button>
                }
              >
                还没有积分流水记录。
              </Empty>
            ) : (
              <Card className="overflow-hidden p-0">
                <ul className="divide-y">
                  {rows.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-muted/25"
                    >
                      <button
                        type="button"
                        onClick={() => openStudentSheet({ id: ev.studentId, name: ev.studentName })}
                        className="w-18 shrink-0 truncate text-left font-medium underline-offset-4 hover:underline"
                      >
                        {ev.studentName}
                      </button>
                      <Delta n={ev.delta} className="w-10 shrink-0 text-right font-semibold" />
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span className="truncate">{ev.auto ? ev.ruleName : manualReason(ev)}</span>
                        <Badge variant="secondary" className="h-4 shrink-0 px-1.5 text-[10px] font-normal">
                          {ev.auto ? "自动" : "手动"}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {new Date(ev.createdAt).toLocaleString("zh-CN", {
                          month: "2-digit",
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: false,
                        })}
                      </span>
                      {!ev.auto && <PointEntryActions entry={ev} />}
                    </li>
                  ))}
                </ul>
              </Card>
            )
          }
        </QueryState>
      )}

      {view === "students" && (
        <QueryState query={board}>
          {(data) =>
            data.rows.length === 0 ? (
              <Empty>还没有学生数据。</Empty>
            ) : (
              <Card className="overflow-hidden p-0">
                <div className="overflow-x-auto">
                  <Table className="tabular-nums">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-20">学号</TableHead>
                        <TableHead>姓名</TableHead>
                        <TableHead className="w-20">小组</TableHead>
                        <TableHead className="w-20 text-right">加分</TableHead>
                        <TableHead className="w-20 text-right">扣分</TableHead>
                        <TableHead className="w-20 text-right">净分</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.rows.map((r) => (
                        <TableRow key={r.studentId}>
                          <TableCell className="text-muted-foreground">{r.studentNo}</TableCell>
                          <TableCell className="font-medium">
                            <button
                              type="button"
                              onClick={() => openStudentSheet({ id: r.studentId, name: r.name })}
                              className="underline-offset-4 hover:underline"
                            >
                              {r.name}
                            </button>
                          </TableCell>
                          <TableCell className="text-muted-foreground">{r.groupName ?? "—"}</TableCell>
                          <TableCell className="text-right text-success">{r.bonus > 0 ? `+${r.bonus}` : "0"}</TableCell>
                          <TableCell className="text-right text-destructive">{r.minus < 0 ? r.minus : "0"}</TableCell>
                          <TableCell className="text-right font-semibold">
                            <Delta n={r.net} />
                          </TableCell>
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

      {view === "groups" && (
        <QueryState query={board}>
          {(data) =>
            data.groups.length === 0 ? (
              <Empty>还没有分组数据。</Empty>
            ) : (
              <Card className="overflow-hidden p-0">
                <div className="overflow-x-auto">
                  <Table className="tabular-nums">
                    <TableHeader>
                      <TableRow>
                        <TableHead>小组</TableHead>
                        <TableHead className="w-20 text-right">人数</TableHead>
                        <TableHead className="w-20 text-right">加分</TableHead>
                        <TableHead className="w-20 text-right">扣分</TableHead>
                        <TableHead className="w-24 text-right">小组净分</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.groups.map((g) => (
                        <TableRow key={`${g.classCode}-${g.name}`}>
                          <TableCell className="font-medium">{g.name}</TableCell>
                          <TableCell className="text-right text-muted-foreground">{g.members}</TableCell>
                          <TableCell className="text-right text-success">{g.bonus > 0 ? `+${g.bonus}` : "0"}</TableCell>
                          <TableCell className="text-right text-destructive">{g.minus < 0 ? g.minus : "0"}</TableCell>
                          <TableCell className="text-right font-semibold">
                            <Delta n={g.net} />
                          </TableCell>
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
    </div>
  )
}
