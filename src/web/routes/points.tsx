import { createFileRoute, Link } from "@tanstack/react-router"
import { cn } from "cn"
import { useMemo, useState } from "react"
import { RuleManager } from "@/modules/points/rule-manager"
import { manualReason, PointEntryActions } from "@/modules/points/web"
import { ClassTabs, Delta, Empty, PageHeader, QueryState } from "@/web/components/common"
import { Button } from "@/web/components/ui/button"
import { Input } from "@/web/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { useClasses, useCurrentClass } from "@/web/lib/class"
import { downloadCsv } from "@/web/lib/csv"
import { useOp, useOpMutation } from "@/web/lib/ops"

export const Route = createFileRoute("/points")({ component: PointsPage })

type Period = "all" | "week" | "month"
const periods: Record<Period, string> = { week: "本周", month: "本月", all: "全部" }

function PointsPage() {
  const classes = useClasses()
  const { current } = useCurrentClass()
  return (
    <div>
      <PageHeader
        title="积分"
        subtitle="先选扣分或加分，点选学生、分值和原因即可提交。"
        actions={
          <Button asChild size="sm" variant="outline">
            <Link to="/settings" hash="point-rules" hashScrollIntoView>
              设置自动积分
            </Link>
          </Button>
        }
      />
      <ClassTabs />
      <QueryState query={classes}>
        {() =>
          current ? (
            <PointsPanel key={current.code} code={current.code} className={current.name} />
          ) : (
            <Empty
              action={
                <Button asChild size="sm">
                  <Link to="/settings" hash="import-roster" hashScrollIntoView>
                    去导入名册
                  </Link>
                </Button>
              }
            >
              导入班级和学生名册后就能给学生记分。
            </Empty>
          )
        }
      </QueryState>
    </div>
  )
}

function PointsPanel({ code, className }: { code: string; className: string }) {
  const students = useOp("students.list", { class: code })
  const groups = useOp("groups.list", { class: code })
  const rules = useOp("rules.list", {})
  const add = useOpMutation("points.add")
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [q, setQ] = useState("")
  const [direction, setDirection] = useState<-1 | 1>(-1)
  const [reason, setReason] = useState("")
  const [ruleId, setRuleId] = useState<number>()
  const [amount, setAmount] = useState("1")
  const [custom, setCustom] = useState(false)
  const [period, setPeriod] = useState<Period>("week")
  const board = useOp("points.leaderboard", { class: code, period })
  const log = useOp("points.log", { class: code, limit: 50 })

  const parsedAmount = Number(amount)
  const validAmount = Number.isInteger(parsedAmount) && parsedAmount >= 1 && parsedAmount <= 100
  const canSubmit = selected.size > 0 && validAmount && !!reason.trim() && !add.isPending
  const isDeduct = direction < 0
  const action = isDeduct ? "扣分" : "加分"

  const allStudents = students.data?.rows ?? []
  const visible = useMemo(
    () => allStudents.filter((s) => !q || s.name.includes(q) || s.studentNo.includes(q)),
    [allStudents, q],
  )

  const missingHint =
    selected.size === 0
      ? "请先点选上方学生"
      : !validAmount
        ? "分值需为 1–100 的整数"
        : !reason.trim()
          ? `请点选或填写${action}原因`
          : null

  function toggle(ids: number[], on?: boolean) {
    setSelected((s) => {
      const next = new Set(s)
      const allOn = ids.length > 0 && ids.every((id) => next.has(id))
      for (const id of ids) {
        if (on ?? !allOn) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  function switchDirection(next: -1 | 1) {
    if (next === direction) return
    setDirection(next)
    if (ruleId != null) {
      setRuleId(undefined)
      setReason("")
      setAmount("1")
      setCustom(false)
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!canSubmit) return
    const rule = rules.data?.find((r) => r.id === ruleId && r.enabled && r.name === reason.trim())
    add.mutate(
      {
        students: [...selected],
        class: code,
        delta: direction * parsedAmount,
        ...(rule ? { rule: rule.id } : { note: reason }),
      },
      {
        onSuccess: () => {
          setSelected(new Set())
          setReason("")
          setRuleId(undefined)
          setAmount("1")
          setCustom(false)
        },
      },
    )
  }

  return (
    <div>
      <section
        className={cn(
          "mb-6 rounded-md border border-t-2 bg-card p-3.5 sm:p-4",
          isDeduct ? "border-t-destructive" : "border-t-success",
        )}
      >
        <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
          <fieldset className="inline-flex rounded-md border bg-muted/40 p-0.5">
            <legend className="sr-only">记分方式</legend>
            <button
              type="button"
              aria-pressed={isDeduct}
              onClick={() => switchDirection(-1)}
              className={cn(
                "inline-flex min-h-9 items-center rounded px-4 text-sm font-medium transition-colors md:min-h-8 md:px-3.5",
                isDeduct ? "bg-destructive text-white" : "text-muted-foreground hover:text-foreground",
              )}
            >
              扣分
            </button>
            <button
              type="button"
              aria-pressed={!isDeduct}
              onClick={() => switchDirection(1)}
              className={cn(
                "inline-flex min-h-9 items-center rounded px-4 text-sm font-medium transition-colors md:min-h-8 md:px-3.5",
                !isDeduct ? "bg-success text-white" : "text-muted-foreground hover:text-foreground",
              )}
            >
              加分
            </button>
          </fieldset>
          <RuleManager defaultDirection={direction} />
        </div>

        <div className="no-print mb-3 flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索姓名/学号"
              aria-label="搜索姓名或学号"
              className="h-9 w-40 pr-7 md:h-8"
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
          {(groups.data ?? []).map((g) => {
            const memberIds = g.members.map((m) => m.id)
            const allSelected = memberIds.length > 0 && memberIds.every((id) => selected.has(id))
            return (
              <Button
                key={g.id}
                size="xs"
                variant={allSelected ? "secondary" : "outline"}
                aria-pressed={allSelected}
                className={cn("h-8 px-2.5 md:h-6 md:px-2", allSelected && "border-brand/40 text-brand")}
                onClick={() => toggle(memberIds)}
              >
                {g.name}组
              </Button>
            )
          })}
          <Button
            size="xs"
            variant="outline"
            className="h-8 px-2.5 md:h-6 md:px-2"
            disabled={visible.length === 0}
            onClick={() =>
              toggle(
                visible.map((s) => s.id),
                true,
              )
            }
          >
            全选
          </Button>
          {selected.size > 0 && (
            <Button
              size="xs"
              variant="ghost"
              className="h-8 px-2.5 md:h-6 md:px-2"
              onClick={() => setSelected(new Set())}
            >
              清空选择
            </Button>
          )}
          <span
            className={cn(
              "ml-auto text-xs tabular-nums",
              selected.size > 0
                ? isDeduct
                  ? "font-medium text-destructive"
                  : "font-medium text-success"
                : "text-muted-foreground",
            )}
          >
            已选 {selected.size} 人
          </span>
        </div>

        <QueryState query={students}>
          {() =>
            allStudents.length === 0 ? (
              <Empty
                action={
                  <Button asChild size="sm" variant="outline">
                    <Link to="/settings" hash="import-roster" hashScrollIntoView>
                      去导入名册
                    </Link>
                  </Button>
                }
              >
                这个班还没有学生，先导入名册就能记分。
              </Empty>
            ) : visible.length === 0 ? (
              <Empty
                action={
                  <Button size="sm" variant="outline" onClick={() => setQ("")}>
                    清空搜索
                  </Button>
                }
              >
                没有找到匹配「{q}」的学生。
              </Empty>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-8">
                {visible.map((s) => {
                  const isSelected = selected.has(s.id)
                  return (
                    <button
                      type="button"
                      key={s.id}
                      aria-pressed={isSelected}
                      onClick={() => toggle([s.id])}
                      className={cn(
                        "relative min-h-11 rounded-md border px-2.5 py-1.5 text-left text-sm transition-colors sm:min-h-0",
                        isSelected
                          ? isDeduct
                            ? "border-destructive bg-destructive/10 font-medium"
                            : "border-success bg-success/10 font-medium"
                          : "bg-background hover:bg-muted",
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">{s.name}</span>
                        {isSelected && (
                          <span
                            className={cn("shrink-0 text-xs", isDeduct ? "text-destructive" : "text-success")}
                            aria-hidden
                          >
                            ✓
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {s.groupName ? `${s.groupName}组 · ` : ""}
                        <Delta n={s.facts.积分 ?? 0} />
                      </div>
                    </button>
                  )
                })}
              </div>
            )
          }
        </QueryState>

        <form onSubmit={submit} className="no-print mt-4 space-y-3 border-t pt-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted-foreground">分值</span>
            {[1, 2, 3].map((n) => {
              const active = !custom && parsedAmount === n
              return (
                <Button
                  key={n}
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-pressed={active}
                  className={cn(
                    "h-9 min-w-11 tabular-nums sm:h-8",
                    active &&
                      (isDeduct
                        ? "border-destructive bg-destructive/10 font-semibold text-destructive hover:bg-destructive/15 hover:text-destructive"
                        : "border-success bg-success/10 font-semibold text-success hover:bg-success/15 hover:text-success"),
                  )}
                  onClick={() => {
                    setAmount(String(n))
                    setCustom(false)
                  }}
                >
                  {isDeduct ? "−" : "+"}
                  {n}
                </Button>
              )
            })}
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={custom}
              className={cn(
                "h-9 sm:h-8",
                custom &&
                  (isDeduct
                    ? "border-destructive bg-destructive/10 font-semibold text-destructive"
                    : "border-success bg-success/10 font-semibold text-success"),
              )}
              onClick={() => setCustom(true)}
            >
              自定义
            </Button>
            {custom && (
              <Input
                aria-label="自定义分值"
                type="number"
                min={1}
                max={100}
                required
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                className="h-9 w-24 tabular-nums sm:h-8"
              />
            )}
          </div>

          <QueryState query={rules}>
            {(rows) => {
              const reasons = rows.filter((r) => r.enabled && !r.autoTrigger && Math.sign(r.delta) === direction)
              return reasons.length ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs text-muted-foreground">常用</span>
                  {reasons.map((r) => {
                    const active = ruleId === r.id
                    return (
                      <Button
                        type="button"
                        key={r.id}
                        size="sm"
                        variant="outline"
                        aria-pressed={active}
                        className={cn(
                          "h-9 sm:h-8",
                          active &&
                            (isDeduct
                              ? "border-destructive bg-destructive/10 text-destructive hover:bg-destructive/15 hover:text-destructive"
                              : "border-success bg-success/10 text-success hover:bg-success/15 hover:text-success"),
                        )}
                        onClick={() => {
                          const value = Math.abs(r.delta)
                          setRuleId(r.id)
                          setReason(r.name)
                          setAmount(String(value))
                          setCustom(value > 3)
                        }}
                      >
                        <span>{r.name}</span>
                        <span className={cn("tabular-nums", isDeduct ? "text-destructive" : "text-success")}>
                          {r.delta > 0 ? `+${r.delta}` : r.delta}
                        </span>
                      </Button>
                    )
                  })}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  还没有常用{action}原因，可以直接在下方填写，或点右上角「管理常用原因」添加。
                </p>
              )
            }}
          </QueryState>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
                setRuleId(undefined)
              }}
              aria-label={`${action}原因`}
              placeholder={`填写${action}原因（必填），或点上方常用原因`}
              maxLength={200}
              className="h-9 min-w-40 flex-1 sm:h-8 sm:max-w-96"
              required
            />
            <Button
              size="sm"
              type="submit"
              variant={isDeduct ? "destructive" : "default"}
              className={cn(
                "h-9 w-full sm:h-8 sm:w-auto",
                !isDeduct && "bg-success text-white hover:bg-success/90 focus-visible:ring-success/30",
              )}
              disabled={!canSubmit}
            >
              {isDeduct ? "扣" : "加"} {validAmount ? amount : "—"} 分{selected.size ? `（${selected.size} 人）` : ""}
            </Button>
            {missingHint && <span className="text-xs text-muted-foreground">{missingHint}</span>}
          </div>
        </form>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">积分榜</h2>
            <div className="no-print ml-auto inline-flex rounded-md border bg-card p-0.5 text-xs">
              {(Object.keys(periods) as Period[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={cn(
                    "rounded px-2.5 py-1 text-muted-foreground md:px-2 md:py-0.5",
                    period === p && "bg-muted font-medium text-foreground",
                  )}
                >
                  {periods[p]}
                </button>
              ))}
            </div>
            <Button
              size="xs"
              variant="ghost"
              className="no-print"
              disabled={!board.data?.rows.length}
              onClick={() =>
                board.data &&
                downloadCsv(`积分-${className}-${periods[period]}`, [
                  ["学号", "姓名", "小组", "加分", "扣分", "净分"],
                  ...board.data.rows.map((r) => [r.studentNo, r.name, r.groupName, r.bonus, r.minus, r.net]),
                ])
              }
            >
              导出 CSV
            </Button>
          </div>
          <p className="mb-2 text-xs text-muted-foreground">仅供老师参考，不建议公开排名。</p>
          <QueryState query={board}>
            {(b) =>
              b.rows.length === 0 ? (
                <Empty
                  action={
                    <Button asChild size="sm" variant="outline">
                      <Link to="/settings" hash="import-roster" hashScrollIntoView>
                        去导入名册
                      </Link>
                    </Button>
                  }
                >
                  这个班还没有学生，导入名册后就能看到积分榜。
                </Empty>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-1.5 text-sm">
                    {b.groups
                      .filter((g) => g.name !== "未分组")
                      .map((g) => (
                        <div
                          key={g.name}
                          className="inline-flex items-baseline gap-2 rounded-md border bg-card px-2.5 py-1"
                        >
                          <span className="text-xs text-muted-foreground">
                            {g.name}组（{g.members}人）
                          </span>
                          <Delta n={g.net} className="font-semibold" />
                        </div>
                      ))}
                  </div>
                  <div className="rounded-md border bg-card">
                    <Table className="min-w-[22rem]">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-10 text-right">#</TableHead>
                          <TableHead>姓名</TableHead>
                          <TableHead className="w-18">小组</TableHead>
                          <TableHead className="w-14 text-right">加分</TableHead>
                          <TableHead className="w-14 text-right">扣分</TableHead>
                          <TableHead className="w-16 text-right">净分</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {b.rows.map((r, i) => (
                          <TableRow key={r.studentId}>
                            <TableCell className="py-1.5 text-right text-xs text-muted-foreground tabular-nums md:py-1">
                              {i + 1}
                            </TableCell>
                            <TableCell className="py-1.5 font-medium md:py-1">
                              <Link
                                to="/students/$id"
                                params={{ id: String(r.studentId) }}
                                className="text-brand underline-offset-2 hover:underline"
                              >
                                {r.name}
                              </Link>
                            </TableCell>
                            <TableCell className="py-1.5 text-xs text-muted-foreground md:py-1">
                              {r.groupName && r.groupName !== "未分组" ? `${r.groupName}组` : ""}
                            </TableCell>
                            <TableCell className="py-1.5 text-right text-xs text-success tabular-nums md:py-1">
                              {r.bonus ? `+${r.bonus}` : ""}
                            </TableCell>
                            <TableCell className="py-1.5 text-right text-xs text-destructive tabular-nums md:py-1">
                              {r.minus || ""}
                            </TableCell>
                            <TableCell className="py-1.5 text-right font-medium md:py-1">
                              <Delta n={r.net} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )
            }
          </QueryState>
        </section>

        <section className="min-w-0">
          <h2 className="mb-2 font-semibold">最近明细</h2>
          <QueryState query={log}>
            {(rows) =>
              rows.length === 0 ? (
                <Empty>还没有积分记录。在上方选学生、填原因即可记分。</Empty>
              ) : (
                <div className="rounded-md border bg-card">
                  <Table className="min-w-[26rem]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16">日期</TableHead>
                        <TableHead className="w-20">姓名</TableHead>
                        <TableHead className="w-14 text-right">分值</TableHead>
                        <TableHead>原因</TableHead>
                        <TableHead className="no-print w-24 text-right">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((e) => (
                        <TableRow key={e.id}>
                          <TableCell className="py-1.5 text-xs text-muted-foreground tabular-nums md:py-1">
                            {new Date(e.createdAt).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}
                          </TableCell>
                          <TableCell className="py-1.5 font-medium md:py-1">
                            <Link
                              to="/students/$id"
                              params={{ id: String(e.studentId) }}
                              className="text-brand underline-offset-2 hover:underline"
                            >
                              {e.studentName}
                            </Link>
                          </TableCell>
                          <TableCell className="py-1.5 text-right md:py-1">
                            <Delta n={e.delta} />
                          </TableCell>
                          <TableCell className="py-1.5 whitespace-normal text-muted-foreground md:py-1">
                            {e.auto ? (
                              <>
                                <span>{e.ruleName}</span>
                                <span className="ml-1.5 inline-block whitespace-nowrap rounded bg-muted px-1 py-0.5 text-[11px] text-muted-foreground">
                                  自动
                                </span>
                              </>
                            ) : (
                              manualReason(e)
                            )}
                          </TableCell>
                          <TableCell className="no-print py-1.5 text-right md:py-1">
                            {!e.auto && <PointEntryActions entry={e} />}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )
            }
          </QueryState>
        </section>
      </div>
    </div>
  )
}
