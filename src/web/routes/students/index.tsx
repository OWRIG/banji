import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { ClassTabs, Delta, Empty, PageHeader, Picker, QueryState } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Input } from "@/web/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { useClasses, useCurrentClass } from "@/web/lib/class"
import { useOp } from "@/web/lib/ops"

export const Route = createFileRoute("/students/")({ component: StudentsPage })

function StudentsPage() {
  const classes = useClasses()
  const { current } = useCurrentClass()
  const code = current?.code
  const [q, setQ] = useState("")
  const [groupId, setGroupId] = useState<number | undefined>()
  const [prevCode, setPrevCode] = useState(code)
  if (prevCode !== code) {
    setPrevCode(code)
    setGroupId(undefined)
  }
  const navigate = useNavigate()
  const list = useOp("students.list", { class: code, q: q || undefined, groupId }, { enabled: !!current })
  const groups = useOp("groups.list", { class: code ?? "" }, { enabled: !!current })
  const hasFilter = !!q.trim() || groupId != null

  return (
    <div>
      <PageHeader title="学生档案" subtitle="点学生姓名查看待过关、历次检查、考试和积分明细。" />
      <ClassTabs />
      <QueryState query={classes}>
        {() =>
          !current ? (
            <Empty
              action={
                <Button asChild size="sm">
                  <Link to="/settings" hash="import-roster" hashScrollIntoView>
                    去导入名册
                  </Link>
                </Button>
              }
            >
              还没有班级和学生，先导入名册就能查看学生档案。
            </Empty>
          ) : (
            <>
              <div className="no-print mb-2.5 flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="搜索姓名/学号"
                    aria-label="搜索姓名或学号"
                    className="h-9 w-48 pr-7 md:h-8"
                  />
                  {q && (
                    <button
                      type="button"
                      aria-label="清空搜索"
                      onClick={() => setQ("")}
                      className="absolute inset-y-0 right-0 flex w-7 items-center justify-center text-xs text-muted-foreground hover:text-foreground"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <Picker
                  label="小组"
                  value={groupId ? String(groupId) : ""}
                  onChange={(v) => setGroupId(v ? Number(v) : undefined)}
                  options={[
                    { value: "", label: "全部小组" },
                    ...(groups.data ?? []).map((g) => ({ value: String(g.id), label: `${g.name}组` })),
                  ]}
                />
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
                        这个班还没有学生，请先导入名册。
                      </Empty>
                    )
                  ) : (
                    <div className="rounded-md border bg-card">
                      <Table className="min-w-[26rem]">
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-24">学号</TableHead>
                            <TableHead>姓名</TableHead>
                            <TableHead className="w-16">性别</TableHead>
                            <TableHead className="w-24">小组</TableHead>
                            {facts.map((f) => (
                              <TableHead key={f.label} className="w-24 text-right">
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
                              <TableCell className="text-muted-foreground tabular-nums">{s.studentNo}</TableCell>
                              <TableCell className="font-medium">
                                <Link
                                  to="/students/$id"
                                  params={{ id: String(s.id) }}
                                  onClick={(e) => e.stopPropagation()}
                                  className="text-brand underline-offset-2 hover:underline"
                                >
                                  {s.name}
                                </Link>
                              </TableCell>
                              <TableCell className="text-muted-foreground">{s.gender}</TableCell>
                              <TableCell className="text-muted-foreground">
                                {s.groupName ? `${s.groupName}组` : ""}
                              </TableCell>
                              {facts.map((f) => (
                                <TableCell key={f.label} className="text-right tabular-nums">
                                  <FactValue n={s.facts[f.label] ?? 0} tone={f.tone} />
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )
                }
              </QueryState>
            </>
          )
        }
      </QueryState>
    </div>
  )
}

/** 模块提供的统计数字：tone=bad 时大于 0 标红（例如待过关），没有 tone 时按正负着色（例如积分） */
function FactValue({ n, tone }: { n: number; tone: "bad" | "good" | null }) {
  if (tone === "bad") return n > 0 ? <Badge variant="destructive">{n}</Badge> : null
  if (tone === "good") return n > 0 ? <span className="text-success">{n}</span> : null
  return <Delta n={n} />
}
