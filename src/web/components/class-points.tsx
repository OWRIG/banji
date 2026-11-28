import { Link } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { RuleManager } from "@/modules/points/rule-manager"
import { manualReason, PointEntryActions } from "@/modules/points/web"
import { ActionMenu } from "@/web/components/action-menu"
import {
  ChoiceGroup,
  Delta,
  Empty,
  PageHeader,
  PointDirection,
  QueryState,
  SectionCard,
  StudentSearch,
} from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { Toggle } from "@/web/components/ui/toggle"
import type { ClassSummary } from "@/web/lib/class"
import { downloadCsv } from "@/web/lib/csv"
import { useOp, useOpMutation } from "@/web/lib/ops"

type Period = "all" | "week" | "month"
const periods: Record<Period, string> = { week: "本周", month: "本月", all: "全部" }

export function ClassPoints({ current }: { current: ClassSummary }) {
  return (
    <div>
      <PageHeader
        title="积分"
        level={2}
        subtitle="先选扣分或加分，点选学生、分值和原因即可提交。"
        actions={
          <Button asChild size="sm" variant="outline">
            <Link to="/settings" hash="point-rules" hashScrollIntoView>
              设置自动积分
            </Link>
          </Button>
        }
      />
      <PointsPanel code={current.code} className={current.name} />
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
      <SectionCard title="记分" actions={<RuleManager defaultDirection={direction} />}>
        <div className="no-print mb-4">
          <PointDirection value={direction} onChange={switchDirection} />
        </div>

        <div className="no-print mb-3 flex flex-wrap items-center gap-1.5">
          <StudentSearch value={q} onChange={setQ} />
          {(groups.data ?? []).map((g) => {
            const memberIds = g.members.map((m) => m.id)
            const allSelected = memberIds.length > 0 && memberIds.every((id) => selected.has(id))
            return (
              <Toggle
                key={g.id}
                variant="outline"
                pressed={allSelected}
                className="max-md:min-h-10"
                onPressedChange={() => toggle(memberIds)}
              >
                {g.name}组
              </Toggle>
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
          <Badge variant="secondary" className="ml-auto tabular-nums">
            已选 {selected.size} 人
          </Badge>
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
                  const pts = s.facts.积分 ?? 0
                  return (
                    <Toggle
                      variant="outline"
                      key={s.id}
                      pressed={isSelected}
                      onPressedChange={() => toggle([s.id])}
                      className="h-auto min-h-12 min-w-0 flex-col items-start gap-0.5 rounded-lg px-2.5 py-1.5 text-left data-on:border-primary data-on:bg-accent/70 data-on:ring-1 data-on:ring-inset data-on:ring-primary/30"
                    >
                      <span className="flex w-full items-center justify-between gap-1">
                        <span className="truncate whitespace-nowrap" title={s.name}>
                          {s.name}
                        </span>
                        {isSelected && (
                          <span className="shrink-0 text-xs text-primary" aria-hidden>
                            ✓
                          </span>
                        )}
                      </span>
                      {(s.groupName || pts !== 0) && (
                        <span className="flex items-baseline gap-1.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                          {s.groupName && <span>{s.groupName}组</span>}
                          {pts !== 0 && <Delta n={pts} />}
                        </span>
                      )}
                    </Toggle>
                  )
                })}
              </div>
            )
          }
        </QueryState>

        <form onSubmit={submit} className="no-print mt-4 space-y-3 border-t pt-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted-foreground">分值</span>
            <ChoiceGroup
              label="分值"
              value={custom ? "custom" : amount}
              options={[
                ...[1, 2, 3].map((n) => ({ value: String(n), label: <Delta n={direction * n} /> })),
                { value: "custom", label: "自定义" },
              ]}
              onChange={(next) => {
                setCustom(next === "custom")
                if (next !== "custom") setAmount(next)
              }}
            />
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
                      <Toggle
                        key={r.id}
                        variant="outline"
                        pressed={active}
                        className="h-auto min-h-8 max-w-full whitespace-normal max-md:min-h-10"
                        onPressedChange={() => {
                          const value = Math.abs(r.delta)
                          setRuleId(r.id)
                          setReason(r.name)
                          setAmount(String(value))
                          setCustom(value > 3)
                        }}
                      >
                        <span>{r.name}</span>
                        <Delta n={r.delta} className="shrink-0" />
                      </Toggle>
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

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field className="min-w-0 flex-1 gap-2 sm:max-w-96">
              <FieldLabel htmlFor="point-reason">{action}原因</FieldLabel>
              <Input
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value)
                  setRuleId(undefined)
                }}
                id="point-reason"
                placeholder={`填写${action}原因（必填），或点上方常用原因`}
                maxLength={200}
                className="max-md:h-10"
                required
              />
            </Field>
            <Button type="submit" className="max-md:min-h-10" disabled={!canSubmit}>
              {isDeduct ? "扣" : "加"} {validAmount ? amount : "—"} 分{selected.size ? `（${selected.size} 人）` : ""}
            </Button>
            {missingHint && <span className="text-xs text-muted-foreground">{missingHint}</span>}
          </div>
        </form>
      </SectionCard>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <SectionCard
          title="积分榜"
          description="仅供老师参考，不建议公开排名。"
          actions={
            <ActionMenu
              items={[
                {
                  label: "导出 CSV",
                  disabled: !board.data?.rows.length,
                  onSelect: () => {
                    if (board.data)
                      downloadCsv(`积分-${className}-${periods[period]}`, [
                        ["学号", "姓名", "小组", "加分", "扣分", "净分"],
                        ...board.data.rows.map((r) => [r.studentNo, r.name, r.groupName, r.bonus, r.minus, r.net]),
                      ])
                  },
                },
              ]}
            />
          }
        >
          <ChoiceGroup
            className="no-print mb-3"
            label="积分时段"
            value={period}
            options={(Object.keys(periods) as Period[]).map((p) => ({ value: p, label: periods[p] }))}
            onChange={setPeriod}
          />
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
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5 text-sm">
                    {b.groups
                      .filter((g) => g.name !== "未分组")
                      .map((g) => (
                        <div
                          key={g.name}
                          className="inline-flex items-baseline gap-1.5 rounded-lg border bg-card px-2.5 py-1 whitespace-nowrap"
                        >
                          <span className="text-xs text-muted-foreground">{g.name}组</span>
                          <Delta n={g.net} className="font-semibold" />
                        </div>
                      ))}
                  </div>
                  <div className="overflow-hidden rounded-lg border bg-card">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-9 px-2 text-right">#</TableHead>
                          <TableHead className="px-2">姓名</TableHead>
                          <TableHead className="w-14 px-2">小组</TableHead>
                          <TableHead className="w-12 px-2 text-right">加分</TableHead>
                          <TableHead className="w-12 px-2 text-right">扣分</TableHead>
                          <TableHead className="w-14 px-2 text-right">净分</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {b.rows.map((r, i) => (
                          <TableRow key={r.studentId}>
                            <TableCell className="px-2 py-1.5 text-right text-xs text-muted-foreground tabular-nums md:py-1">
                              {i + 1}
                            </TableCell>
                            <TableCell className="px-2 py-1.5 font-medium whitespace-nowrap md:py-1">
                              <Link
                                to="/students/$id"
                                params={{ id: String(r.studentId) }}
                                className="underline-offset-4 hover:underline"
                              >
                                {r.name}
                              </Link>
                            </TableCell>
                            <TableCell className="px-2 py-1.5 text-xs whitespace-nowrap text-muted-foreground md:py-1">
                              {r.groupName && r.groupName !== "未分组" ? `${r.groupName}组` : ""}
                            </TableCell>
                            <TableCell className="px-2 py-1.5 text-right text-xs whitespace-nowrap text-success tabular-nums md:py-1">
                              {r.bonus ? `+${r.bonus}` : ""}
                            </TableCell>
                            <TableCell className="px-2 py-1.5 text-right text-xs whitespace-nowrap text-destructive tabular-nums md:py-1">
                              {r.minus || ""}
                            </TableCell>
                            <TableCell className="px-2 py-1.5 text-right font-medium whitespace-nowrap md:py-1">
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
        </SectionCard>

        <SectionCard title="最近明细">
          <QueryState query={log}>
            {(rows) =>
              rows.length === 0 ? (
                <Empty>还没有积分记录。在上方选学生、填原因即可记分。</Empty>
              ) : (
                <ul className="divide-y rounded-lg border bg-card">
                  {rows.map((e) => (
                    <li key={e.id} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                      <span className="w-11 shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        {new Date(e.createdAt).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}
                      </span>
                      <Link
                        to="/students/$id"
                        params={{ id: String(e.studentId) }}
                        className="w-16 shrink-0 truncate font-medium whitespace-nowrap underline-offset-4 hover:underline"
                      >
                        {e.studentName}
                      </Link>
                      <Delta n={e.delta} className="w-8 shrink-0 text-right font-medium" />
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-muted-foreground">
                        <span className="min-w-0 wrap-anywhere">{e.auto ? e.ruleName : manualReason(e)}</span>
                        {e.auto && <Badge variant="secondary">自动</Badge>}
                      </div>
                      <div className="no-print w-8 shrink-0 text-right">
                        {!e.auto && <PointEntryActions entry={e} />}
                      </div>
                    </li>
                  ))}
                </ul>
              )
            }
          </QueryState>
        </SectionCard>
      </div>
    </div>
  )
}
