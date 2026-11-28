import { Link } from "@tanstack/react-router"
import { cn } from "cn"
import { useState } from "react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import type { OpData } from "@/server/registry"
import { fmt } from "@/shared/format"
import { Empty, Picker, SectionCard } from "@/web/components/common"
import { Button } from "@/web/components/ui/button"
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/web/components/ui/chart"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import type { WebModule } from "@/web/modules"
import { type ScoreStatus, scoreLevel, scoreRateChange, scoreStatuses, subjectTimelines } from "./shared"

// 「考试成绩」模块的网页部分：学生档案里的成绩趋势。页面在 src/web/routes/exams/。

type History = NonNullable<OpData<"students.profile">["sections"]["exams"]>["history"]

export const examsWeb: WebModule = {
  id: "exams",
  ProfileCard: ({ profile, compact }) => {
    const history = profile.sections.exams?.history
    if (!history) return null
    const taken = history.filter((h) => h.score != null)

    if (compact) {
      return (
        <section className="min-w-0 space-y-2.5">
          {history.length === 0 ? (
            <>
              <h3 className="text-sm font-medium">考试成绩</h3>
              <p className="text-sm text-muted-foreground">还没有考试成绩。</p>
            </>
          ) : (
            <SubjectScoreTrend history={history} compact />
          )}
        </section>
      )
    }

    return (
      <SectionCard title="考试成绩">
        {history.length === 0 ? (
          <Empty
            action={
              <Button asChild size="sm" variant="outline">
                <Link to="/classes/$code" params={{ code: profile.student.classCode }} search={{ tab: "exams" }}>
                  去考试成绩
                </Link>
              </Button>
            }
          >
            还没有考试成绩，录入成绩后这里会显示各科走势。
          </Empty>
        ) : (
          <div className="space-y-3">
            <div className={cn("grid min-w-0 gap-3", taken.length >= 2 && "lg:grid-cols-2")}>
              <SubjectScoreTrend history={history} />
              {taken.length >= 2 && (
                <TrendChart
                  title="班级名次（越靠上越好）"
                  points={taken
                    .filter((h) => h.rank != null)
                    .map((h) => ({ id: h.examId, label: h.title, value: h.rank ?? 0, text: `第 ${h.rank} 名` }))}
                  min={1}
                  max={Math.max(...taken.map((h) => h.classSize), 2)}
                  inverted
                />
              )}
            </div>
            <HistoryTable history={history} />
          </div>
        )}
      </SectionCard>
    )
  },
}

const scoreConfig = { rate: { label: "得分率", color: "var(--chart-1)" } } satisfies ChartConfig

function SubjectScoreTrend({ history, compact }: { history: History; compact?: boolean }) {
  const timelines = subjectTimelines(history)
  const options = [...timelines.keys()].map((subject) => ({ value: `subject:${subject}`, label: subject }))
  const [selection, setSelection] = useState("")
  const subject = timelines.has(selection) ? selection : options[0]?.label
  if (!subject) return <p className="text-sm text-muted-foreground">还没有可画走势的分数。</p>
  const points = (timelines.get(subject) ?? []).map((p) => ({
    ...p,
    rate: (p.score / p.full) * 100,
    label: p.date ? p.date.slice(5) : p.title,
  }))
  const latest = points.at(-1)
  return (
    <figure className={cn("min-w-0 rounded-lg border bg-card p-3", compact && "bg-background/50")}>
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-medium whitespace-nowrap">各科成绩走势</div>
          {latest && (
            <div className="mt-0.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              最近 {fmt(latest.score)} / {fmt(latest.full)} 分
            </div>
          )}
        </div>
        <Picker
          label="成绩走势学科"
          value={`subject:${subject}`}
          options={options}
          onChange={(value) => setSelection(value.slice("subject:".length))}
        />
      </figcaption>
      <ChartContainer
        config={scoreConfig}
        className={cn("mt-2 w-full", compact ? "h-36 min-h-36 aspect-auto" : "h-44 min-h-44 aspect-auto")}
        aria-label={`${subject}得分率走势`}
      >
        <LineChart accessibilityLayer data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} padding={{ left: 12, right: 12 }} />
          <YAxis domain={[0, 100]} width={40} tickLine={false} axisLine={false} tickFormatter={(rate) => `${rate}%`} />
          <ChartTooltip
            position={{ x: 44 }}
            content={
              <ChartTooltipContent
                className="max-w-48 whitespace-normal wrap-anywhere"
                labelFormatter={(_label, payload) => {
                  const point = payload?.[0]?.payload as (typeof points)[number] | undefined
                  return point?.title
                }}
                formatter={(value, _name, item) => {
                  const point = item.payload as (typeof points)[number] | undefined
                  return (
                    <span className="tabular-nums">
                      {fmt(Number(value))}%{point && `（${point.score} / ${point.full} 分）`}
                    </span>
                  )
                }}
              />
            }
          />
          <Line
            dataKey="rate"
            type="linear"
            stroke="var(--color-rate)"
            strokeWidth={2}
            dot={{ r: 3, fill: "var(--color-rate)" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
    </figure>
  )
}

function HistoryTable({ history }: { history: History }) {
  const rows = [...history].reverse()
  return (
    <>
      <div className="divide-y rounded-lg border bg-card lg:hidden">
        {rows.map((h, i) => {
          const prev = rows.slice(i + 1).find((x) => x.rate != null)
          const delta = scoreRateChange(h.rate, prev?.rate ?? null)
          return (
            <div key={h.examId} className="space-y-1.5 p-3 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <Link
                  to="/exams/$id"
                  params={{ id: String(h.examId) }}
                  className="min-w-0 truncate font-medium underline-offset-4 hover:underline"
                  title={h.title}
                >
                  {h.title}
                </Link>
                <span
                  className={cn(
                    "shrink-0 font-medium whitespace-nowrap tabular-nums",
                    scoreLevel(h.score, h.full) === "low" && "text-destructive",
                    scoreLevel(h.score, h.full) === "high" && "text-success",
                  )}
                >
                  {h.score == null ? "—" : `${fmt(h.score)} / ${fmt(h.full)}`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                {h.date && <span className="whitespace-nowrap">{h.date}</span>}
                {h.rank != null && <span className="whitespace-nowrap">班排 {h.rank}</span>}
                {delta != null && delta !== 0 && (
                  <span className={cn("whitespace-nowrap", delta > 0 ? "text-success" : "text-destructive")}>
                    {delta > 0 ? "↑" : "↓"}
                    {fmt(Math.abs(delta))}%
                  </span>
                )}
              </div>
              {h.subjects.length > 1 && (
                <div className="text-xs text-muted-foreground tabular-nums">
                  {h.subjects
                    .map(
                      (s) =>
                        `${s.name} ${s.status ? (scoreStatuses[s.status as ScoreStatus] ?? s.status) : fmt(s.score)}`,
                    )
                    .join("　")}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="hidden overflow-hidden rounded-lg border bg-card lg:block">
        <Table className="tabular-nums">
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-44">考试</TableHead>
              <TableHead className="min-w-36">各科</TableHead>
              <TableHead className="w-28 text-right">成绩</TableHead>
              <TableHead className="w-24 text-right" title="得分率和上一场相比变化了多少个百分点">
                得分率变化
              </TableHead>
              <TableHead className="w-16 text-right">班排</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((h, i) => {
              // 和上一场比得分率变化（不同满分也可比）
              const prev = rows.slice(i + 1).find((x) => x.rate != null)
              const delta = scoreRateChange(h.rate, prev?.rate ?? null)
              return (
                <TableRow key={h.examId}>
                  <TableCell className="whitespace-normal">
                    <Link
                      to="/exams/$id"
                      params={{ id: String(h.examId) }}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {h.title}
                    </Link>
                    {h.date && (
                      <span className="ml-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        {h.date}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground whitespace-normal">
                    {h.subjects.length > 1 &&
                      h.subjects
                        .map(
                          (s) =>
                            `${s.name} ${s.status ? (scoreStatuses[s.status as ScoreStatus] ?? s.status) : fmt(s.score)}`,
                        )
                        .join("　")}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right font-medium whitespace-nowrap",
                      scoreLevel(h.score, h.full) === "low" && "text-destructive",
                      scoreLevel(h.score, h.full) === "high" && "text-success",
                    )}
                  >
                    {h.score == null ? "—" : `${fmt(h.score)} / ${fmt(h.full)}`}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right whitespace-nowrap",
                      delta != null && delta > 0 && "text-success",
                      delta != null && delta < 0 && "text-destructive",
                    )}
                  >
                    {delta == null || delta === 0 ? "" : `${delta > 0 ? "↑" : "↓"}${fmt(Math.abs(delta))}%`}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">{h.rank ?? ""}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

/**
 * 单条折线的小图（名次走势，不用双坐标轴）。
 * 只标首尾两点的数值；鼠标停在点上显示考试名称和数值；精确数字看下面的表格。
 */
function TrendChart({
  title,
  points,
  min,
  max,
  inverted,
}: {
  title: string
  points: { id: number; label: string; value: number; text: string }[]
  min: number
  max: number
  inverted?: boolean
}) {
  const w = 480
  const h = 156
  const pad = { l: 12, r: 12, t: 24, b: 20 }
  if (points.length < 2) return null
  const x = (i: number) => pad.l + (i * (w - pad.l - pad.r)) / (points.length - 1)
  const y = (v: number) => {
    const t = (v - min) / (max - min || 1)
    return pad.t + (inverted ? t : 1 - t) * (h - pad.t - pad.b)
  }
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ")
  const last = points.length - 1
  return (
    <figure className="flex min-w-0 flex-col justify-between rounded-lg border bg-card p-3">
      <figcaption className="text-sm font-medium">{title}</figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 h-44 w-full" role="img" aria-label={title}>
        <line x1={pad.l} x2={w - pad.r} y1={h - pad.b} y2={h - pad.b} className="stroke-border" strokeWidth={1} />
        <path d={path} fill="none" className="stroke-primary" strokeWidth={2} strokeLinejoin="round" />
        {points.map((p, i) => (
          <g key={p.id}>
            <circle cx={x(i)} cy={y(p.value)} r={3.5} className="fill-primary stroke-card" strokeWidth={2} />
            {/* 比点大的透明热区，方便鼠标和手指点到 */}
            <circle cx={x(i)} cy={y(p.value)} r={12} fill="transparent">
              <title>{`${p.label}：${p.text}`}</title>
            </circle>
            {(i === 0 || i === last) && (
              <text
                x={x(i)}
                y={y(p.value) - 10}
                textAnchor={i === 0 ? "start" : "end"}
                className="fill-muted-foreground text-[11px]"
              >
                {p.text}
              </text>
            )}
          </g>
        ))}
      </svg>
    </figure>
  )
}
