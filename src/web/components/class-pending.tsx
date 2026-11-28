import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { type Mark, marks } from "@/modules/checks/shared"
import { fmt } from "@/shared/format"
import { ActionMenu } from "@/web/components/action-menu"
import { Empty, QueryState, SectionCard } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Checkbox } from "@/web/components/ui/checkbox"
import { downloadCsv } from "@/web/lib/csv"
import { useOp, useOpMutation } from "@/web/lib/ops"

export function PendingPanel({ classCode, subject }: { classCode: string; subject?: string }) {
  const list = useOp("pending.list", { class: classCode, subject })
  const clear = useOpMutation("pending.clear")
  const [selected, setSelected] = useState<Set<number>>(new Set())

  function toggle(id: number) {
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function clearIds(ids: number[]) {
    try {
      await clear.mutateAsync({ resultIds: ids })
      setSelected(new Set())
    } catch {
      // useOpMutation.onError 已提示
    }
  }

  function exportCsv() {
    if (!list.data?.length) return
    downloadCsv("待过关名单", [
      ["班级", "学号", "姓名", "学科", "检查", "日期", "成绩"],
      ...list.data.map((p) => [
        p.className,
        p.student.studentNo,
        p.student.name,
        p.check.subject,
        p.check.title,
        p.check.date,
        p.score != null ? fmt(p.score) : marks[p.mark as Mark],
      ]),
    ])
  }

  return (
    <QueryState query={list}>
      {(items) => {
        if (items.length === 0)
          return <Empty>当前没有待过关的记录。判定过关的检查里，未达标的学生会自动进入这里。</Empty>
        const groups = new Map<number, { name: string; studentNo: string; items: typeof items }>()
        for (const p of items) {
          const g = groups.get(p.student.id) ?? {
            name: p.student.name,
            studentNo: p.student.studentNo,
            items: [],
          }
          g.items.push(p)
          groups.set(p.student.id, g)
        }
        return (
          <SectionCard
            className="max-w-4xl"
            title="待过关名单"
            description={`共 ${groups.size} 人、${items.length} 条 · 补过后点「已过关」销账，原始成绩保留`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {selected.size > 0 && (
                  <Button size="sm" disabled={clear.isPending} onClick={() => clearIds([...selected])}>
                    标为已过关（{selected.size} 条）
                  </Button>
                )}
                <ActionMenu
                  items={[
                    { label: "导出 CSV", onSelect: exportCsv, disabled: !items.length },
                    { label: "打印", onSelect: () => window.print() },
                  ]}
                />
              </div>
            }
          >
            <div className="divide-y">
              {[...groups.entries()].map(([sid, g]) => (
                <div key={sid} className="flex flex-col gap-2.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                  <div className="flex items-center justify-between gap-2 sm:block sm:w-24 sm:shrink-0">
                    <div className="min-w-0">
                      <Link
                        to="/students/$id"
                        params={{ id: String(sid) }}
                        className="text-sm font-medium whitespace-nowrap underline-offset-4 hover:underline"
                      >
                        {g.name}
                      </Link>
                      <div className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{g.studentNo}</div>
                    </div>
                    <Button
                      size="xs"
                      variant="outline"
                      className="no-print min-h-9 shrink-0 px-2.5 sm:hidden"
                      disabled={clear.isPending}
                      onClick={() => clearIds(g.items.map((p) => p.resultId))}
                    >
                      全部已过关
                    </Button>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                    {g.items.map((p) => (
                      <div
                        key={p.resultId}
                        className="flex max-w-full items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-sm"
                      >
                        <Checkbox
                          aria-label={`选择 ${g.name} ${p.check.title}`}
                          className="no-print shrink-0"
                          checked={selected.has(p.resultId)}
                          onCheckedChange={() => toggle(p.resultId)}
                        />
                        <Link
                          to="/checks/$id"
                          params={{ id: String(p.check.id) }}
                          className="min-w-0 truncate underline-offset-4 hover:underline"
                          title={p.check.title}
                        >
                          {p.check.title}
                        </Link>
                        <Badge variant="outline" className="max-w-20 shrink-0 truncate">
                          {p.check.subject}
                        </Badge>
                        <Badge variant="warning" className="shrink-0 tabular-nums">
                          {p.score != null ? fmt(p.score) : marks[p.mark as Mark]}
                        </Badge>
                        {p.check.date && (
                          <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                            {p.check.date.slice(5)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  <Button
                    size="xs"
                    variant="outline"
                    className="no-print hidden shrink-0 sm:inline-flex"
                    disabled={clear.isPending}
                    onClick={() => clearIds(g.items.map((p) => p.resultId))}
                  >
                    全部已过关
                  </Button>
                </div>
              ))}
            </div>
          </SectionCard>
        )
      }}
    </QueryState>
  )
}
