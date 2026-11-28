import { Link, useNavigate } from "@tanstack/react-router"
import { type FormEvent, useEffect, useState } from "react"
import { toast } from "sonner"
import { type CheckKind, type CheckMode, checkKinds, checkModes, defaultMode } from "@/modules/checks/shared"
import { pct, today } from "@/shared/format"
import { DEFAULT_SUBJECT, schoolSubjects } from "@/shared/subjects"
import { ActionMenu } from "@/web/components/action-menu"
import { PendingPanel } from "@/web/components/class-pending"
import { ChoiceGroup, Empty, Picker, QueryState } from "@/web/components/common"
import { SubjectField } from "@/web/components/subject-field"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Card } from "@/web/components/ui/card"
import { Checkbox } from "@/web/components/ui/checkbox"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/web/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Label } from "@/web/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/web/components/ui/table"
import { type ClassSummary, useClasses } from "@/web/lib/class"
import { downloadCsv } from "@/web/lib/csv"
import { callOp, useOp, useOpMutation } from "@/web/lib/ops"

export function ClassChecks({
  current,
  pending,
  creating,
  onCreatingChange,
  onPendingChange,
}: {
  current: ClassSummary
  pending: boolean
  creating: boolean
  onCreatingChange: (open: boolean) => void
  onPendingChange: (pending: boolean) => void
}) {
  const filterKey = `banji.checkSubject.${current.code}`
  const [filter, setFilter] = useState(() => localStorage.getItem(filterKey) ?? "")
  const subject = filter || undefined
  const brief = useOp("brief.today", { class: current.code })
  const subjects = [
    ...new Set<string>([
      ...schoolSubjects,
      ...(brief.data?.sections.checks?.bySubject.map((s) => s.subject) ?? []),
      ...(filter ? [filter] : []),
    ]),
  ]
  const list = useOp("checks.list", { class: current.code, subject, limit: 200 }, { enabled: !pending })
  const navigate = useNavigate()

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <ChoiceGroup
            label="检查视图"
            value={pending ? "pending" : "list"}
            options={[
              { value: "list", label: "检查记录" },
              { value: "pending", label: "待过关" },
            ]}
            onChange={(value) => onPendingChange(value === "pending")}
          />
          <Picker
            label="筛选学科"
            value={filter && `subject:${filter}`}
            options={[
              { value: "", label: "全部学科" },
              ...subjects.map((name) => ({ value: `subject:${name}`, label: name })),
            ]}
            onChange={(value) => {
              const name = value.slice("subject:".length)
              setFilter(name)
              localStorage.setItem(filterKey, name)
            }}
          />
        </div>
        {!pending && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => onCreatingChange(true)}>
              新建检查
            </Button>
            <ActionMenu items={[{ label: "导出总表", onSelect: () => void exportSheet(current.code, subject) }]} />
          </div>
        )}
      </div>
      {pending ? (
        <PendingPanel key={filter} classCode={current.code} subject={subject} />
      ) : (
        <QueryState query={list}>
          {(rows) =>
            rows.length === 0 ? (
              <Empty
                action={
                  <Button size="sm" onClick={() => onCreatingChange(true)}>
                    新建检查
                  </Button>
                }
              >
                {subject
                  ? `还没有${subject}检查记录，点下方新建一场即可开始登记。`
                  : "这个班还没有检查记录，新建一场即可开始登记。"}
              </Empty>
            ) : (
              <>
                <Card className="min-w-0 gap-0 divide-y py-0 lg:hidden">
                  {rows.map((c) => (
                    <Link
                      key={c.id}
                      to="/checks/$id"
                      params={{ id: String(c.id) }}
                      className="block space-y-1.5 px-3.5 py-3 transition-colors hover:bg-muted/40"
                    >
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <span className="min-w-0 truncate font-medium">{c.title}</span>
                        <Badge variant="outline" className="max-w-24 shrink-0 truncate">
                          {c.subject}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                        <span className="whitespace-nowrap">{c.date ?? "无日期"}</span>
                        <span className="whitespace-nowrap">{checkKinds[c.kind as CheckKind]}</span>
                        <span className="whitespace-nowrap">已录 {c.stats.entered}</span>
                        {c.stats.passRate != null && (
                          <span className="whitespace-nowrap">达标 {pct(c.stats.passRate)}</span>
                        )}
                        {c.pending > 0 && (
                          <Badge variant="warning" className="ml-auto">
                            待过关 {c.pending}
                          </Badge>
                        )}
                      </div>
                    </Link>
                  ))}
                </Card>

                <Card className="hidden min-w-0 max-w-5xl py-0 lg:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-28">日期</TableHead>
                        <TableHead className="min-w-44">标题</TableHead>
                        <TableHead className="w-24">学科</TableHead>
                        <TableHead className="w-24">类型</TableHead>
                        <TableHead className="w-16 text-right">已录</TableHead>
                        <TableHead className="w-20 text-right">达标率</TableHead>
                        <TableHead className="w-20 text-right">待过关</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((c) => (
                        <TableRow
                          key={c.id}
                          className="cursor-pointer"
                          onClick={() => navigate({ to: "/checks/$id", params: { id: String(c.id) } })}
                        >
                          <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">
                            {c.date ?? "—"}
                          </TableCell>
                          <TableCell className="font-medium whitespace-normal">
                            <Link
                              to="/checks/$id"
                              params={{ id: String(c.id) }}
                              onClick={(e) => e.stopPropagation()}
                              className="underline-offset-4 hover:underline"
                            >
                              {c.title}
                            </Link>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="max-w-28 truncate">
                              {c.subject}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {checkKinds[c.kind as CheckKind]}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">{c.stats.entered}</TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">
                            {pct(c.stats.passRate)}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">
                            {c.pending > 0 && <Badge variant="warning">{c.pending}</Badge>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
              </>
            )
          }
        </QueryState>
      )}
      <NewCheckDialog
        key={`${creating}:${subject ?? DEFAULT_SUBJECT}`}
        open={creating}
        onOpenChange={onCreatingChange}
        classCode={current.code}
        className={current.name}
        subject={subject ?? DEFAULT_SUBJECT}
        onCreated={(id) => navigate({ to: "/checks/$id", params: { id: String(id) } })}
      />
    </div>
  )
}

/** 默写总表：学生 × 场次，Excel 可以直接打开 */
async function exportSheet(classCode: string, subject?: string) {
  try {
    const { data } = await callOp("checks.sheet", { class: classCode, subject })
    downloadCsv(`${data.className}-检查总表`, [
      ["学号", "姓名", ...data.checks.map((c) => `${c.subject} ${c.title}${c.date ? `（${c.date.slice(5)}）` : ""}`)],
      ...data.rows.map((r) => [r.student.studentNo, r.student.name, ...r.values]),
    ])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "导出失败")
  }
}

function modeHint(kind: CheckKind, mode: CheckMode): string {
  if (mode === "score") return "逐个填分数，可以从 Excel 整列粘贴。"
  if (mode === "level") {
    return kind === "recite"
      ? "分等级：抄书 / 读书 / 背部分 / 全背。背书默认勾选记为全背，按背书积分规则计分。"
      : "分等级：抄书 / 读书 / 背部分 / 全背。"
  }
  return kind === "recite"
    ? "背书默认直接勾选完成（按背书积分规则计分）；详细视图可选 过 / 二次过 / 未过 / 请假 / 免。"
    : "快速标记：过 / 二次过 / 未过 / 请假 / 免。"
}

function NewCheckDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  classCode: string
  className: string
  subject: string
  onCreated: (id: number) => void
}) {
  const { data: classes = [] } = useClasses()
  const [kind, setKind] = useState<CheckKind>("dictation")
  const [title, setTitle] = useState("")
  const [date, setDate] = useState(today())
  const [passLine, setPassLine] = useState("80")
  const [fullScore, setFullScore] = useState("100")
  const [mode, setMode] = useState<CheckMode>("score")
  const [requirePass, setRequirePass] = useState(false)
  const [deductIfMissing, setDeductIfMissing] = useState(true)
  const [picked, setPicked] = useState<string[]>([props.classCode])
  const createBatch = useOpMutation("checks.createBatch")

  useEffect(() => {
    if (props.open) {
      setPicked([props.classCode])
    }
  }, [props.open, props.classCode])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (picked.length === 0) return
    const fields = new FormData(e.currentTarget)
    try {
      const out = await createBatch.mutateAsync({
        classes: picked,
        kind,
        subject: String(fields.get("subject")),
        title,
        date: date || null,
        mode,
        requirePass,
        deductIfMissing,
        passLine: Number(passLine),
        fullScore: Number(fullScore),
      })
      props.onOpenChange(false)
      setTitle("")
      const target = out.data.find((x) => x.classCode === props.classCode) ?? out.data[0]
      props.onCreated(target.id)
    } catch {
      // useOpMutation.onError 已提示
    }
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>新建检查</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(checkKinds) as CheckKind[]).map((k) => (
              <Button
                key={k}
                type="button"
                size="sm"
                variant={kind === k ? "secondary" : "outline"}
                onClick={() => {
                  setKind(k)
                  setMode(defaultMode(k))
                  setDeductIfMissing(k === "dictation" || k === "recite")
                }}
              >
                {checkKinds[k]}
              </Button>
            ))}
          </div>

          <SubjectField defaultValue={props.subject} />

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>班级</Label>
              <span className="text-xs text-muted-foreground">已选 {picked.length} 个班（可多选，各班独立记录）</span>
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              {classes.map((c) => (
                <Label key={c.code} className="font-normal">
                  <Checkbox
                    checked={picked.includes(c.code)}
                    onCheckedChange={(on) =>
                      setPicked((xs) => (on ? [...new Set([...xs, c.code])] : xs.filter((x) => x !== c.code)))
                    }
                  />
                  {c.name}
                </Label>
              ))}
            </div>
          </div>

          <Field className="gap-2">
            <FieldLabel htmlFor="title">标题</FieldLabel>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如 U3 单词默写 1"
              required
              autoFocus
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field className="gap-2">
              <FieldLabel htmlFor="date">日期（可空）</FieldLabel>
              <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            {mode === "score" && (
              <Field className="gap-2">
                <FieldLabel htmlFor="full">满分</FieldLabel>
                <Input id="full" inputMode="decimal" value={fullScore} onChange={(e) => setFullScore(e.target.value)} />
              </Field>
            )}
          </div>

          <div className="space-y-2">
            <Label>登记方式</Label>
            <ChoiceGroup
              label="登记方式"
              value={mode}
              options={(Object.keys(checkModes) as CheckMode[]).map((value) => ({ value, label: checkModes[value] }))}
              onChange={setMode}
            />
            <FieldDescription>{modeHint(kind, mode)}</FieldDescription>
          </div>

          <div className="space-y-2">
            <Label className="font-normal">
              <Checkbox checked={deductIfMissing} onCheckedChange={(on) => setDeductIfMissing(on === true)} />
              当天未登记扣分
            </Label>
            <p className="text-xs text-muted-foreground">
              按建表当天（北京时间）结束后结算；未登记每人扣 1
              分，补填或清空登记会退回，请假、免测不扣。分值可在自动积分设置中调整。
            </p>
          </div>
          <div className="space-y-2">
            <Label className="font-normal">
              <Checkbox checked={requirePass} onCheckedChange={(on) => setRequirePass(on === true)} />
              判定过关
            </Label>
            <p className="text-xs text-muted-foreground">
              {requirePass
                ? mode === "score"
                  ? "低于过关线的学生进入待过关名单，补过后销账。"
                  : mode === "level"
                    ? "没到「全背」的学生进入待过关名单，补过后销账。"
                    : "标记为「未过」的学生进入待过关名单，补过后销账。"
                : "只记录结果，不产生待过关名单。之后也可以在这场检查里打开。"}
            </p>
            {requirePass && mode === "score" && (
              <div className="flex items-center gap-2 text-sm">
                <Label htmlFor="pass" className="font-normal text-muted-foreground">
                  过关线
                </Label>
                <Input
                  id="pass"
                  inputMode="decimal"
                  value={passLine}
                  onChange={(e) => setPassLine(e.target.value)}
                  className="w-24"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => props.onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={createBatch.isPending || picked.length === 0}>
              创建并开始登记
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
