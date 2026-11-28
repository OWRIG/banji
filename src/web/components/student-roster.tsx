import { Link, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { Delta, Empty, Picker, QueryState, SectionCard, StudentSearch } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import type { ClassSummary } from "@/web/lib/class"
import { useOp } from "@/web/lib/ops"

export function StudentRoster({ current }: { current?: ClassSummary }) {
  const code = current?.code
  const [q, setQ] = useState("")
  const [groupId, setGroupId] = useState<number | undefined>()
  const navigate = useNavigate()
  const list = useOp("students.list", { class: code, q: q || undefined, groupId })
  const modules = useOp("modules.list", {})
  const checksEnabled = modules.data?.some((m) => m.id === "checks" && m.enabled)
  const pending = useOp("pending.list", { class: code }, { enabled: !!code && !!checksEnabled })
  const pendingByStudent = new Map<number, Map<string, number>>()
  for (const p of pending.data ?? []) {
    const subjects = pendingByStudent.get(p.student.id) ?? new Map()
    subjects.set(p.check.subject, (subjects.get(p.check.subject) ?? 0) + 1)
    pendingByStudent.set(p.student.id, subjects)
  }
  const hasFilter = !!q.trim() || groupId != null

  return (
    <SectionCard title={current ? "班级名册" : "全校名册"} className={current ? "max-w-3xl" : "max-w-4xl"}>
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <StudentSearch value={q} onChange={setQ} />
        {current && (
          <Picker
            label="小组"
            value={groupId ? String(groupId) : ""}
            onChange={(v) => setGroupId(v ? Number(v) : undefined)}
            options={[
              { value: "", label: "全部小组" },
              ...current.groups.map((g) => ({ value: String(g.id), label: `${g.name}组` })),
            ]}
          />
        )}
      </div>
      <QueryState query={list}>
        {({ rows, facts }) =>
          rows.length === 0 ? (
            hasFilter ? (
              <Empty
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQ("")
                      setGroupId(undefined)
                    }}
                  >
                    清空筛选
                  </Button>
                }
              >
                没有找到符合条件的学生。
              </Empty>
            ) : (
              <Empty
                action={
                  <Button asChild size="sm" variant="outline">
                    <Link to="/settings" hash="import-roster" hashScrollIntoView>
                      去导入名册
                    </Link>
                  </Button>
                }
              >
                还没有学生，请先导入名册。
              </Empty>
            )
          ) : (
            <>
              <div className="divide-y rounded-lg border bg-card sm:hidden">
                {rows.map((s) => {
                  const points = s.facts.积分 ?? 0
                  const studentPending = [...(pendingByStudent.get(s.id) ?? [])]
                  const totalPending = s.facts.待过关 ?? 0
                  return (
                    <Link
                      key={s.id}
                      to="/students/$id"
                      params={{ id: String(s.id) }}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 transition-colors hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span className="font-medium whitespace-nowrap">{s.name}</span>
                          <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                            {s.studentNo}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                          {!current && <span className="whitespace-nowrap">{s.className}</span>}
                          {s.groupName && <span className="whitespace-nowrap">{s.groupName}组</span>}
                          {s.gender && <span className="whitespace-nowrap">{s.gender}</span>}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                        {current && pending.data ? (
                          studentPending.map(([subject, count]) => (
                            <Badge key={subject} variant="warning">
                              {subject} {count}
                            </Badge>
                          ))
                        ) : totalPending > 0 ? (
                          <Badge variant="warning">待过关 {totalPending}</Badge>
                        ) : null}
                        {points !== 0 && <Delta n={points} className="text-sm font-medium" />}
                      </div>
                    </Link>
                  )
                })}
              </div>

              <div className="hidden overflow-hidden rounded-lg border bg-card sm:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-24">学号</TableHead>
                      <TableHead className="w-28">姓名</TableHead>
                      {!current && <TableHead className="w-24">班级</TableHead>}
                      <TableHead className="w-14">性别</TableHead>
                      <TableHead className="w-20">小组</TableHead>
                      {facts.map((f) => (
                        <TableHead key={f.label} className={f.label === "待过关" ? "text-right" : "w-20 text-right"}>
                          {f.label}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((s) => (
                      <TableRow
                        key={s.id}
                        className="cursor-pointer"
                        onClick={() => navigate({ to: "/students/$id", params: { id: String(s.id) } })}
                      >
                        <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">
                          {s.studentNo}
                        </TableCell>
                        <TableCell className="font-medium whitespace-nowrap">
                          <Link
                            to="/students/$id"
                            params={{ id: String(s.id) }}
                            onClick={(e) => e.stopPropagation()}
                            className="underline-offset-4 hover:underline"
                          >
                            {s.name}
                          </Link>
                        </TableCell>
                        {!current && <TableCell className="whitespace-nowrap">{s.className}</TableCell>}
                        <TableCell className="whitespace-nowrap text-muted-foreground">{s.gender}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {s.groupName ? `${s.groupName}组` : ""}
                        </TableCell>
                        {facts.map((f) => (
                          <TableCell key={f.label} className="text-right tabular-nums">
                            {current && f.label === "待过关" && pending.data ? (
                              <div className="flex flex-wrap justify-end gap-1">
                                {[...(pendingByStudent.get(s.id) ?? [])].map(([subject, count]) => (
                                  <Badge key={subject} variant="warning" className="max-w-28 truncate">
                                    {subject} {count}
                                  </Badge>
                                ))}
                              </div>
                            ) : (
                              <FactValue n={s.facts[f.label] ?? 0} tone={f.tone} />
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )
        }
      </QueryState>
    </SectionCard>
  )
}

/** 模块提供的统计数字：待过关用提醒标签，积分按正负着色 */
function FactValue({ n, tone }: { n: number; tone: "bad" | "good" | null }) {
  if (tone === "bad") return n > 0 ? <Badge variant="warning">{n}</Badge> : null
  if (tone === "good") return n > 0 ? <Badge variant="secondary">{n}</Badge> : null
  return <Delta n={n} />
}
