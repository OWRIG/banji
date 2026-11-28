import { useId } from "react"
import { schoolSubjects } from "@/shared/subjects"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"

export function SubjectField({ defaultValue }: { defaultValue: string }) {
  const id = useId()
  return (
    <Field className="gap-2">
      <FieldLabel htmlFor={id}>学科</FieldLabel>
      <Input id={id} name="subject" list={`${id}-subjects`} defaultValue={defaultValue} required />
      <datalist id={`${id}-subjects`}>
        {schoolSubjects.map((subject) => (
          <option value={subject} key={subject} />
        ))}
      </datalist>
    </Field>
  )
}
