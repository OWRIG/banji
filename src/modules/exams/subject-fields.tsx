import type { Dispatch, SetStateAction } from "react"
import { Button } from "@/web/components/ui/button"
import { Checkbox } from "@/web/components/ui/checkbox"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Label } from "@/web/components/ui/label"

export type SubjectDraft = { uid: number; name: string; full: string; inTotal: boolean }

let nextUid = 1
export const draftOf = (name: string, full: string, inTotal = true): SubjectDraft => ({
  uid: nextUid++,
  name,
  full,
  inTotal,
})

export function ExamSubjectFields({
  subjects,
  setSubjects,
}: {
  subjects: SubjectDraft[]
  setSubjects: Dispatch<SetStateAction<SubjectDraft[]>>
}) {
  function update(uid: number, patch: Partial<SubjectDraft>) {
    setSubjects((rows) => rows.map((row) => (row.uid === uid ? { ...row, ...patch } : row)))
  }

  return (
    <div className="space-y-2">
      {subjects.map((s) => (
        <div key={s.uid} className="flex flex-wrap items-end gap-x-2 gap-y-1 text-sm">
          <Field className="min-w-24 flex-1 gap-2">
            <FieldLabel htmlFor={`subject-name-${s.uid}`}>科目</FieldLabel>
            <Input
              id={`subject-name-${s.uid}`}
              value={s.name}
              onChange={(e) => update(s.uid, { name: e.target.value })}
              maxLength={20}
            />
          </Field>
          <Field className="w-20 gap-2">
            <FieldLabel htmlFor={`subject-full-${s.uid}`}>满分</FieldLabel>
            <Input
              id={`subject-full-${s.uid}`}
              type="number"
              step="any"
              value={s.full}
              onChange={(e) => update(s.uid, { full: e.target.value })}
            />
          </Field>
          <Label className="mb-1.5 font-normal whitespace-nowrap">
            <Checkbox checked={s.inTotal} onCheckedChange={(on) => update(s.uid, { inTotal: on === true })} />
            计入总分
          </Label>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`删除科目${s.name}`}
            disabled={subjects.length === 1}
            onClick={() => setSubjects((rows) => rows.filter((row) => row.uid !== s.uid))}
          >
            ✕
          </Button>
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setSubjects((rows) => [...rows, draftOf("", "100")])}
      >
        添加科目
      </Button>
    </div>
  )
}
