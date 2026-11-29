import { useNavigate } from "@tanstack/react-router"
import { cn } from "cn"
import { type FormEvent, useEffect, useState } from "react"
import { type CheckKind, type CheckMode, checkKinds, checkModes, defaultMode } from "@/modules/checks/shared"
import { today } from "@/shared/format"
import { DEFAULT_SUBJECT } from "@/shared/subjects"
import { SubjectField } from "@/web/components/subject-field"
import { Button } from "@/web/components/ui/button"
import { Checkbox } from "@/web/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/web/components/ui/dialog"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Label } from "@/web/components/ui/label"
import { useClasses } from "@/web/lib/class"
import { useOpMutation } from "@/web/lib/ops"
import { readPreferredSubject } from "@/web/lib/subject-pref"
import type { NewCheckPreset } from "@/web/lib/workspace-context"

const KIND_KEYS = Object.keys(checkKinds) as CheckKind[]
const MODE_KEYS = Object.keys(checkModes) as CheckMode[]

export function NewCheckDialog({
  open,
  onOpenChange,
  preset,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  preset?: NewCheckPreset
}) {
  const navigate = useNavigate()
  const classes = useClasses()
  const createBatch = useOpMutation("checks.createBatch")

  const [selectedClasses, setSelectedClasses] = useState<string[]>([])
  const [kind, setKind] = useState<CheckKind>("dictation")
  const [mode, setMode] = useState<CheckMode>("score")
  const [requirePass, setRequirePass] = useState(true)
  const [deductIfMissing, setDeductIfMissing] = useState(true)
  const [formKey, setFormKey] = useState(0)

  const defaultSubject = preset?.subject || readPreferredSubject(preset?.classCode) || DEFAULT_SUBJECT

  useEffect(() => {
    if (!open) return
    const first = preset?.classCode ?? classes.data?.[0]?.code
    setSelectedClasses(first ? [first] : [])
    setKind("dictation")
    setMode("score")
    setRequirePass(true)
    setDeductIfMissing(true)
    setFormKey((k) => k + 1)
  }, [open, preset?.classCode, classes.data])

  function handleKindChange(next: CheckKind) {
    setKind(next)
    setMode(defaultMode(next))
    setDeductIfMissing(next === "dictation" || next === "recite")
  }

  function toggleClass(code: string) {
    setSelectedClasses((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]))
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (selectedClasses.length === 0 || createBatch.isPending) return
    const fd = new FormData(e.currentTarget)
    const title = String(fd.get("title") ?? "").trim()
    const subject = String(fd.get("subject") ?? "").trim() || DEFAULT_SUBJECT
    const date = String(fd.get("date") ?? "").trim() || null
    const fullScore = Number(fd.get("fullScore") || 100)
    const passLine = Number(fd.get("passLine") || 80)
    if (!title) return

    createBatch.mutate(
      {
        classes: selectedClasses,
        kind,
        mode,
        subject,
        title,
        date,
        requirePass,
        fullScore: mode === "score" ? fullScore : 100,
        passLine: mode === "score" && requirePass ? passLine : 80,
        deductIfMissing,
      },
      {
        onSuccess: (out) => {
          onOpenChange(false)
          const first = out.data?.[0]
          if (first) {
            void navigate({ to: "/checks/$id", params: { id: String(first.id) } })
          }
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>新建默写 / 背书 / 检查</DialogTitle>
          <DialogDescription>可一次给多个班级建同名检查表，建好后直接进入专注录入。</DialogDescription>
        </DialogHeader>
        <form key={formKey} onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <span className="block text-sm font-medium">班级</span>
            <div className="flex flex-wrap gap-1.5">
              {(classes.data ?? []).map((cls) => {
                const active = selectedClasses.includes(cls.code)
                return (
                  <button
                    key={cls.code}
                    type="button"
                    onClick={() => toggleClass(cls.code)}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {cls.name}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="new-check-title">检查标题</FieldLabel>
              <Input
                id="new-check-title"
                name="title"
                placeholder="例如 U5 重点词组默写"
                maxLength={100}
                autoFocus
                required
              />
            </Field>
            <SubjectField defaultValue={defaultSubject} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className="block text-sm font-medium">类型</span>
              <div className="flex flex-wrap gap-1">
                {KIND_KEYS.map((k) => (
                  <Button
                    key={k}
                    type="button"
                    size="xs"
                    variant={kind === k ? "default" : "outline"}
                    className="h-8 px-2.5"
                    onClick={() => handleKindChange(k)}
                  >
                    {checkKinds[k]}
                  </Button>
                ))}
              </div>
            </div>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="new-check-date">日期</FieldLabel>
              <Input id="new-check-date" name="date" type="date" defaultValue={today()} />
            </Field>
          </div>

          <div className="space-y-1.5">
            <span className="block text-sm font-medium">登记方式</span>
            <div className="flex flex-wrap gap-1.5">
              {MODE_KEYS.map((m) => (
                <Button
                  key={m}
                  type="button"
                  size="sm"
                  variant={mode === m ? "secondary" : "outline"}
                  onClick={() => setMode(m)}
                >
                  {checkModes[m]}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <Label className="font-normal">
              <Checkbox checked={requirePass} onCheckedChange={(v) => setRequirePass(v === true)} />
              判定过关（未过进入待过关池）
            </Label>
            <Label className="font-normal">
              <Checkbox checked={deductIfMissing} onCheckedChange={(v) => setDeductIfMissing(v === true)} />
              当天未登记自动扣分
            </Label>
          </div>

          {mode === "score" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field className="gap-1.5">
                <FieldLabel htmlFor="new-check-full">满分</FieldLabel>
                <Input
                  id="new-check-full"
                  name="fullScore"
                  type="number"
                  min={1}
                  step="any"
                  defaultValue={100}
                  className="tabular-nums"
                  required
                />
              </Field>
              {requirePass && (
                <Field className="gap-1.5">
                  <FieldLabel htmlFor="new-check-pass">过关线</FieldLabel>
                  <Input
                    id="new-check-pass"
                    name="passLine"
                    type="number"
                    min={0}
                    step="any"
                    defaultValue={80}
                    className="tabular-nums"
                    required
                  />
                </Field>
              )}
            </div>
          )}

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                取消
              </Button>
            </DialogClose>
            <Button type="submit" disabled={selectedClasses.length === 0 || createBatch.isPending}>
              {createBatch.isPending ? "创建中…" : "创建并开始登记"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
