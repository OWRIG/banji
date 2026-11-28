import { useState } from "react"
import { ActionMenu } from "@/web/components/action-menu"
import { Delta, Empty, PointDirection, QueryState } from "@/web/components/common"
import { useDangerOp } from "@/web/components/danger"
import { Button } from "@/web/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/web/components/ui/dialog"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { useOp, useOpMutation } from "@/web/lib/ops"

export function RuleManager({ defaultDirection = -1 }: { defaultDirection?: -1 | 1 }) {
  const rules = useOp("rules.list", {})
  const save = useOpMutation("rules.save")
  const [editing, setEditing] = useState<number | "new" | null>(null)
  const [name, setName] = useState("")
  const [direction, setDirection] = useState<-1 | 1>(defaultDirection)
  const [amount, setAmount] = useState("1")
  const remove = useDangerOp("rules.delete", {
    title: "删除常用原因？",
    confirmLabel: "确认删除",
    describe: ({ name }) => <p>移除「{name}」。已经登记的原因和分值会保留。</p>,
    onDone: () => setEditing(null),
  })

  const parsedAmount = Number(amount)
  const validAmount = Number.isInteger(parsedAmount) && parsedAmount >= 1 && parsedAmount <= 100
  const canSave = !!name.trim() && validAmount && !save.isPending

  function startNew() {
    setEditing("new")
    setName("")
    setDirection(defaultDirection)
    setAmount("1")
  }

  function startEdit(rule: { id: number; name: string; delta: number }) {
    setEditing(rule.id)
    setName(rule.name)
    setDirection(rule.delta < 0 ? -1 : 1)
    setAmount(String(Math.abs(rule.delta)))
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) setEditing(null)
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="max-md:min-h-10">
          管理常用原因
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>管理常用原因</DialogTitle>
        </DialogHeader>
        <QueryState query={rules}>
          {(rows) => {
            const manual = rows.filter((r) => !r.autoTrigger)
            const selected = manual.find((r) => r.id === editing)
            return (
              <div className="space-y-3">
                {manual.length === 0 && editing == null && (
                  <Empty
                    action={
                      <Button size="sm" onClick={startNew}>
                        新增常用原因
                      </Button>
                    }
                  >
                    还没有常用原因，添加后课上可一键选填。
                  </Empty>
                )}
                {manual.length > 0 && (
                  <div className="divide-y rounded-md border">
                    {manual.map((r) => (
                      <div key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                        <Delta n={r.delta} className="w-10 shrink-0 text-right font-medium" />
                        <span className="min-w-0 flex-1 wrap-anywhere">
                          {r.name}
                          {!r.enabled && <span className="ml-1.5 text-xs text-muted-foreground">已停用</span>}
                        </span>
                        <ActionMenu
                          iconOnly
                          label={`${r.name}的操作`}
                          items={[{ label: "编辑", onSelect: () => startEdit(r) }]}
                          danger={{ label: "删除", onSelect: () => void remove.start({ id: r.id }) }}
                        />
                      </div>
                    ))}
                  </div>
                )}
                {editing != null ? (
                  <form
                    key={editing}
                    className="space-y-3 rounded-md border bg-muted/40 p-3.5"
                    onSubmit={(event) => {
                      event.preventDefault()
                      if (!canSave) return
                      save.mutate(
                        {
                          id: selected?.id,
                          name: name.trim(),
                          delta: direction * parsedAmount,
                        },
                        { onSuccess: () => setEditing(null) },
                      )
                    }}
                  >
                    <div className="text-xs font-medium text-muted-foreground">
                      {selected ? "修改常用原因" : "新增常用原因"}
                    </div>
                    <Field className="gap-2">
                      <FieldLabel htmlFor="rule-name">原因名称</FieldLabel>
                      <Input
                        id="rule-name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={direction < 0 ? "例如 未交作业" : "例如 课堂表现好"}
                        maxLength={30}
                        autoFocus
                        required
                      />
                    </Field>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="space-y-1.5">
                        <span className="block text-sm font-medium">类型</span>
                        <PointDirection value={direction} onChange={setDirection} />
                      </div>
                      <Field className="w-24 gap-2">
                        <FieldLabel htmlFor="rule-points">分值</FieldLabel>
                        <Input
                          id="rule-points"
                          type="number"
                          min={1}
                          max={100}
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                          className="h-8 tabular-nums"
                          required
                        />
                      </Field>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button size="sm" type="submit" disabled={!canSave}>
                        保存原因
                      </Button>
                      <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(null)}>
                        取消
                      </Button>
                    </div>
                  </form>
                ) : (
                  manual.length > 0 && (
                    <Button size="sm" onClick={startNew}>
                      新增常用原因
                    </Button>
                  )
                )}
              </div>
            )
          }}
        </QueryState>
        {remove.dialog}
      </DialogContent>
    </Dialog>
  )
}
