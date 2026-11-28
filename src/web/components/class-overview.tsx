import { Link } from "@tanstack/react-router"
import type { BriefSections } from "@/server/registry"
import { fmt, pct } from "@/shared/format"
import { Empty, QueryState, SectionCard } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { useOp } from "@/web/lib/ops"

const linkStyle = "font-medium underline-offset-4 hover:underline"

export function ClassActivity({ code, sections }: { code: string; sections: BriefSections }) {
  const checks = sections.checks
  const recent = sections.exams?.recent ?? []

  if (!checks && !sections.exams) return <p className="text-sm text-muted-foreground">可以在班级页查看学生和积分。</p>

  return (
    <div className="grid gap-5 text-sm lg:grid-cols-3 lg:gap-6">
      {checks && (
        <>
          <section className="min-w-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-medium whitespace-nowrap">今天的检查</h3>
              <Button asChild size="xs" variant="ghost" className="shrink-0 text-muted-foreground">
                <Link to="/classes/$code" params={{ code }} search={{ tab: "checks" }}>
                  检查记录
                </Link>
              </Button>
            </div>
            {checks.todayChecks.length === 0 ? (
              <p className="text-muted-foreground">今天还没有检查。</p>
            ) : (
              <ul className="divide-y">
                {checks.todayChecks.map((c) => (
                  <li key={c.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <Link
                        to="/checks/$id"
                        params={{ id: String(c.id) }}
                        className={`min-w-0 truncate ${linkStyle}`}
                        title={c.title}
                      >
                        {c.title}
                      </Link>
                      <Badge variant="outline" className="max-w-24 shrink-0 truncate">
                        {c.subject}
                      </Badge>
                    </div>
                    <p className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                      已登记 {c.stats.entered} 人
                      {!!c.unrecorded && <span className="ml-2 text-warning">待登记 {c.unrecorded} 人</span>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="min-w-0 space-y-2 border-t pt-4 lg:border-t-0 lg:pt-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-medium whitespace-nowrap">
                待过关{" "}
                <span className="font-normal text-muted-foreground tabular-nums">{checks.pending.length} 条</span>
              </h3>
              <Button asChild size="xs" variant="ghost" className="shrink-0 text-muted-foreground">
                <Link to="/classes/$code" params={{ code }} search={{ tab: "checks", view: "pending" }}>
                  查看名单
                </Link>
              </Button>
            </div>
            {checks.pending.length === 0 ? (
              <p className="text-muted-foreground">没有待过关的记录。</p>
            ) : (
              <ul className="divide-y">
                {checks.pending.slice(0, 4).map((p) => (
                  <li key={p.resultId} className="flex min-w-0 items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <Link
                      to="/students/$id"
                      params={{ id: String(p.student.id) }}
                      className={`shrink-0 whitespace-nowrap ${linkStyle}`}
                    >
                      {p.student.name}
                    </Link>
                    <Badge variant="outline" className="max-w-20 shrink-0 truncate">
                      {p.check.subject}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={p.check.title}>
                      {p.check.title}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      {sections.exams && (
        <section className="min-w-0 space-y-2 border-t pt-4 lg:border-t-0 lg:pt-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-medium whitespace-nowrap">最近考试</h3>
            <Button asChild size="xs" variant="ghost" className="shrink-0 text-muted-foreground">
              <Link to="/classes/$code" params={{ code }} search={{ tab: "exams" }}>
                考试记录
              </Link>
            </Button>
          </div>
          {recent.length === 0 ? (
            <p className="text-muted-foreground">还没有考试记录。</p>
          ) : (
            <ul className="divide-y">
              {recent.map((e) => (
                <li key={e.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-baseline justify-between gap-2">
                    <Link
                      to="/exams/$id"
                      params={{ id: String(e.id) }}
                      className={`min-w-0 truncate ${linkStyle}`}
                      title={e.title}
                    >
                      {e.title}
                    </Link>
                    {e.date && (
                      <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        {e.date.slice(5)}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{e.subjects.join("、")}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

export function ClassOverview({ code }: { code: string }) {
  const brief = useOp("brief.today", { class: code })
  return (
    <QueryState query={brief}>
      {({ sections }) => {
        const checks = sections.checks?.bySubject ?? []
        const exams = sections.exams?.latestBySubject ?? []
        const subjects = [...new Set([...checks.map((c) => c.subject), ...exams.map((e) => e.subject)])]
        return (
          <div className="space-y-4">
            <SectionCard title="学科概况">
              {subjects.length === 0 ? (
                <Empty
                  action={
                    <Button asChild size="sm" variant="outline">
                      <Link to="/classes/$code" params={{ code }} search={{ tab: "checks", new: true }}>
                        新建检查
                      </Link>
                    </Button>
                  }
                >
                  有检查或考试后，这里会汇总各科的待过关和考试表现。
                </Empty>
              ) : (
                <>
                  <div className="divide-y rounded-lg border bg-card lg:hidden">
                    {subjects.map((subject) => {
                      const exam = exams.find((e) => e.subject === subject)
                      const pending = checks.find((c) => c.subject === subject)?.pendingStudents ?? 0
                      return (
                        <div key={subject} className="space-y-1.5 p-3 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="outline" className="max-w-32 truncate">
                              {subject}
                            </Badge>
                            {sections.checks && (
                              <span
                                className={`text-xs whitespace-nowrap tabular-nums ${
                                  pending > 0 ? "font-medium text-warning" : "text-muted-foreground"
                                }`}
                              >
                                待过关 {pending} 人
                              </span>
                            )}
                          </div>
                          {exam ? (
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
                              <Link
                                to="/exams/$id"
                                params={{ id: String(exam.id) }}
                                search={{ tab: "analysis" }}
                                className={`min-w-0 truncate text-sm ${linkStyle}`}
                              >
                                {exam.title}
                              </Link>
                              <span className="shrink-0 whitespace-nowrap text-muted-foreground tabular-nums">
                                均分 {exam.avg == null ? "—" : fmt(exam.avg)} / {fmt(exam.full)}　及格率{" "}
                                {pct(exam.passRate)}
                              </span>
                            </div>
                          ) : (
                            <p className="text-xs text-muted-foreground">暂无考试记录</p>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  <div className="hidden max-w-3xl overflow-hidden rounded-lg border bg-card lg:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-24">学科</TableHead>
                          <TableHead className="w-24 text-right">待过关人数</TableHead>
                          <TableHead className="min-w-40">最近一次考试</TableHead>
                          <TableHead className="w-28 text-right">均分 / 满分</TableHead>
                          <TableHead className="w-20 text-right">及格率</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {subjects.map((subject) => {
                          const exam = exams.find((e) => e.subject === subject)
                          const pending = checks.find((c) => c.subject === subject)?.pendingStudents
                          const pendingNum = pending ?? (sections.checks ? 0 : null)
                          return (
                            <TableRow key={subject}>
                              <TableCell>
                                <Badge variant="outline" className="max-w-28 truncate">
                                  {subject}
                                </Badge>
                              </TableCell>
                              <TableCell
                                className={`text-right whitespace-nowrap tabular-nums ${
                                  pendingNum && pendingNum > 0 ? "font-medium text-warning" : "text-muted-foreground"
                                }`}
                              >
                                {pendingNum ?? "—"}
                              </TableCell>
                              <TableCell className="whitespace-normal">
                                {exam ? (
                                  <Link
                                    to="/exams/$id"
                                    params={{ id: String(exam.id) }}
                                    search={{ tab: "analysis" }}
                                    className={linkStyle}
                                  >
                                    {exam.title}
                                  </Link>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell className="text-right whitespace-nowrap tabular-nums">
                                {exam ? `${exam.avg == null ? "—" : fmt(exam.avg)} / ${fmt(exam.full)}` : "—"}
                              </TableCell>
                              <TableCell className="text-right whitespace-nowrap tabular-nums">
                                {exam ? pct(exam.passRate) : "—"}
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </SectionCard>
            <SectionCard title="今日事项">
              <ClassActivity code={code} sections={sections} />
            </SectionCard>
          </div>
        )
      }}
    </QueryState>
  )
}
