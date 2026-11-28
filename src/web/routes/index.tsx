import { createFileRoute, Link } from "@tanstack/react-router"
import { cn } from "cn"
import { ChevronDown } from "lucide-react"
import { useEffect, useId, useState } from "react"
import type { BriefSections, OpData } from "@/server/registry"
import { ClassActivity } from "@/web/components/class-overview"
import { PageHeader, QueryState, SectionCard } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Card, CardContent } from "@/web/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/web/components/ui/collapsible"
import { authClient } from "@/web/lib/auth-client"
import { useClasses } from "@/web/lib/class"
import { useOp } from "@/web/lib/ops"

export const Route = createFileRoute("/")({ component: TodayPage })

const weekday = ["日", "一", "二", "三", "四", "五", "六"]

function TodayPage() {
  const brief = useOp("brief.today", {})
  return (
    <QueryState query={brief}>
      {(data) => {
        const lastBackup = data.sections.system?.lastBackup ?? null
        const staleBackup = !lastBackup || Date.now() - new Date(lastBackup.createdAt).getTime() > 7 * 86_400_000
        return (
          <div className="space-y-6">
            <PageHeader
              title="今天"
              subtitle={`${data.date} 星期${weekday[new Date(`${data.date}T00:00`).getDay()]}`}
            />

            <StartGuide first={data.sections.checks?.firstSteps} />

            <div className="grid gap-4">
              {data.byClass.map((summary) => (
                <TodayClass key={summary.class.code} summary={summary} />
              ))}
            </div>

            <Card size="sm" className="min-w-0">
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    <span>数据备份</span>
                    {staleBackup && <Badge variant="warning">需要关注</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {lastBackup
                      ? `最近一次 ${new Date(lastBackup.createdAt).toLocaleString("zh-CN", { hour12: false })}（服务开着时每天自动备份一次）`
                      : "还没有备份（服务开着时每天自动备份一次）"}
                  </p>
                </div>
                <Button asChild size="sm" variant="outline" className="no-print shrink-0">
                  <Link to="/settings" hash="backup" hashScrollIntoView>
                    管理备份
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        )
      }}
    </QueryState>
  )
}

function TodayClass({ summary }: { summary: OpData<"brief.today">["byClass"][number] }) {
  const { class: klass, sections } = summary
  const headingId = useId()
  const key = `banji.today.open.${klass.code}`
  const [open, setOpen] = useState(() => localStorage.getItem(key) !== "false")
  const pending = sections.checks?.pending.length ?? 0
  const awaiting = sections.checks?.todayChecks.reduce((n, c) => n + Number(!!c.unrecorded), 0) ?? 0
  return (
    <Card className="min-w-0 gap-0 py-0">
      <Collapsible
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          localStorage.setItem(key, String(next))
        }}
      >
        <div className="flex min-w-0 items-center gap-2 px-3 py-1 sm:px-4">
          <h2 className="min-w-0 flex-1">
            <CollapsibleTrigger asChild>
              <Button
                aria-labelledby={headingId}
                aria-describedby={`${headingId}-summary`}
                variant="ghost"
                className="group h-auto min-h-11 w-full justify-start gap-2 px-1.5 py-2 text-left hover:bg-muted/50 aria-expanded:bg-transparent aria-expanded:hover:bg-muted/50"
              >
                <ChevronDown
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=closed]:-rotate-90"
                />
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span id={headingId} className="text-base font-semibold whitespace-nowrap">
                    {klass.name}
                  </span>
                  <span id={`${headingId}-summary`} className="flex flex-wrap items-center gap-1.5">
                    {awaiting > 0 && <Badge variant="secondary">{awaiting} 场待登记</Badge>}
                    {pending > 0 && <Badge variant="warning">{pending} 条待过关</Badge>}
                  </span>
                </span>
              </Button>
            </CollapsibleTrigger>
          </h2>
          <Button asChild size="sm" variant="outline" className="no-print shrink-0">
            <Link to="/classes/$code" params={{ code: klass.code }}>
              进入班级
            </Link>
          </Button>
        </div>
        <CollapsibleContent>
          <CardContent className="border-t pt-4 pb-5">
            <ClassActivity code={klass.code} sections={sections} />
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}

function StartGuide({ first }: { first?: NonNullable<BriefSections["checks"]>["firstSteps"] }) {
  const classes = useClasses()
  const { data: session } = authClient.useSession()
  const key = `banji.start.${session?.user.id}`
  const [hidden, setHidden] = useState(false)
  const preference = localStorage.getItem(key)
  const imported = classes.data?.some((c) => c.studentCount > 0) ?? false
  const shouldStart = !!classes.data && (!imported || (!!first && first.checkId == null))
  const checkedReview =
    localStorage.getItem(`${key}/points`) === "true" && (!first || localStorage.getItem(`${key}/pending`) === "true")
  const complete = imported && (!first || first.recorded) && checkedReview
  useEffect(() => {
    if (complete) localStorage.setItem(key, "done")
    else if (shouldStart && !preference) localStorage.setItem(key, "active")
  }, [complete, key, preference, shouldStart])

  if (hidden || complete || preference === "done" || (classes.data && !shouldStart && preference !== "active"))
    return null

  const steps: {
    title: string
    hint: string
    done: boolean
    renderAction: (isNext: boolean) => React.ReactNode
  }[] = [
    {
      title: "导入名册",
      hint: "导入班级和学生名单（学号、姓名、性别、小组）",
      done: imported,
      renderAction: (isNext) => (
        <Button asChild size="xs" variant={isNext ? "default" : "outline"}>
          <Link to="/settings" hash="import-roster" hashScrollIntoView>
            {imported ? "查看导入" : "去导入名册"}
          </Link>
        </Button>
      ),
    },
    ...(first
      ? [
          {
            title: "新建一场检查",
            hint: "选好班级、学科和过关方式",
            done: first.checkId != null,
            renderAction: (isNext: boolean) =>
              imported ? (
                <Button asChild size="xs" variant={isNext ? "default" : "outline"}>
                  <Link to="/checks" search={{ new: true }}>
                    新建检查
                  </Link>
                </Button>
              ) : (
                <Button size="xs" variant="outline" disabled>
                  需先导入名册
                </Button>
              ),
          },
          {
            title: "课上登记",
            hint: "填分数或勾选完成，自动保存、自动算积分",
            done: first.recorded,
            renderAction: (isNext: boolean) =>
              first.checkId == null ? (
                <Button size="xs" variant="outline" disabled>
                  需先新建检查
                </Button>
              ) : (
                <Button asChild size="xs" variant={isNext ? "default" : "outline"}>
                  <Link to="/checks/$id" params={{ id: String(first.checkId) }}>
                    去登记
                  </Link>
                </Button>
              ),
          },
        ]
      : []),
    {
      title: first ? "查看待过关和积分" : "查看积分",
      hint: first ? "课后销账未过关学生，给课堂表现加扣分" : "给学生加扣分，查看个人与小组积分",
      done: checkedReview,
      renderAction: (isNext) => (
        <div className="flex flex-wrap gap-1.5">
          {first && (
            <Button asChild size="xs" variant={isNext ? "default" : "outline"}>
              <Link to="/pending">看待过关</Link>
            </Button>
          )}
          <Button asChild size="xs" variant={isNext && !first ? "default" : "outline"}>
            <Link to="/points">看积分</Link>
          </Button>
        </div>
      ),
    },
  ]

  const doneCount = steps.filter((s) => s.done).length
  const nextIndex = steps.findIndex((s) => !s.done)

  return (
    <SectionCard
      title="开始使用"
      description={`已完成 ${doneCount} / ${steps.length}`}
      actions={
        <Button
          variant="ghost"
          onClick={() => {
            localStorage.setItem(key, "done")
            setHidden(true)
          }}
        >
          不再显示
        </Button>
      }
    >
      <QueryState query={classes}>
        {() => (
          <ol className="space-y-1.5 text-sm">
            {steps.map((step, i) => {
              const isNext = i === nextIndex
              return (
                <li
                  key={step.title}
                  className={cn(
                    "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border px-3 py-2",
                    isNext ? "border-input bg-accent/40" : "border-transparent bg-muted/30",
                  )}
                >
                  <Badge
                    variant={isNext ? "secondary" : "outline"}
                    className="min-w-5 justify-center px-1 tabular-nums"
                    aria-hidden
                  >
                    {step.done ? "✓" : i + 1}
                  </Badge>
                  <span className="sr-only">{step.done ? "已完成" : isNext ? "下一步" : "待完成"}</span>
                  <div className="min-w-0 flex-1">
                    <div className={cn("font-medium", step.done && "text-muted-foreground line-through")}>
                      {step.title}
                    </div>
                    <div className="text-xs text-muted-foreground">{step.hint}</div>
                  </div>
                  <div className="ml-auto shrink-0">{step.renderAction(isNext)}</div>
                </li>
              )
            })}
          </ol>
        )}
      </QueryState>
    </SectionCard>
  )
}
