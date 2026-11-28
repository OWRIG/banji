import { createFileRoute, Link } from "@tanstack/react-router"
import { cn } from "cn"
import { useEffect, useState } from "react"
import type { BriefSections } from "@/server/registry"
import { PageHeader, QueryState, SectionCard } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { authClient } from "@/web/lib/auth-client"
import { useClasses } from "@/web/lib/class"
import { useOp } from "@/web/lib/ops"
import { webModules } from "@/web/modules"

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
              title="今日"
              subtitle={`${data.date} 星期${weekday[new Date(`${data.date}T00:00`).getDay()]}`}
              actions={
                <>
                  {webModules.map((m) => m.HomeActions && <m.HomeActions key={m.id} />)}
                  <Button asChild size="sm" variant="outline">
                    <Link to="/points">加分 / 扣分</Link>
                  </Button>
                </>
              }
            />

            <StartGuide first={data.sections.checks?.firstSteps} />

            {webModules.map((m) => m.HomeCard && <m.HomeCard key={m.id} brief={data} />)}

            <SectionCard
              title={<>数据备份 {staleBackup && <Badge variant="outline">需要关注</Badge>}</>}
              actions={
                <Button asChild variant="outline">
                  <Link to="/settings" hash="backup" hashScrollIntoView>
                    管理备份
                  </Link>
                </Button>
              }
            >
              <p className="text-muted-foreground">
                {lastBackup
                  ? `最近一次 ${new Date(lastBackup.createdAt).toLocaleString("zh-CN", { hour12: false })}`
                  : "还没有备份"}
                <span>（服务开着时每天自动备份一次）</span>
              </p>
            </SectionCard>
          </div>
        )
      }}
    </QueryState>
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
            title: "新建一场默写",
            hint: "选好班级和过关方式，课前建好",
            done: first.checkId != null,
            renderAction: (isNext: boolean) =>
              imported ? (
                <Button asChild size="xs" variant={isNext ? "default" : "outline"}>
                  <Link to="/checks" search={{ new: true }}>
                    新建默写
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
                  需先新建默写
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
