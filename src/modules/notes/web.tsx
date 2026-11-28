import { useState } from "react"
import { ActionMenu } from "@/web/components/action-menu"
import { ChoiceGroup, SectionCard } from "@/web/components/common"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Textarea } from "@/web/components/ui/textarea"
import { useOpMutation } from "@/web/lib/ops"
import type { WebModule } from "@/web/modules"
import { type NoteKind, noteKinds } from "./shared"

// 「谈话记录」模块的网页部分：学生档案里的记录列表和输入框（Ctrl+Enter 保存）

export const notesWeb: WebModule = {
  id: "notes",
  ProfileCard: ({ profile, compact }) => {
    const data = profile.sections.notes
    const add = useOpMutation("notes.add")
    const del = useOpMutation("notes.delete")
    const [text, setText] = useState("")
    const [kind, setKind] = useState<NoteKind>("talk")
    if (!data) return null

    async function save() {
      if (!text.trim()) return
      try {
        await add.mutateAsync({ student: profile.student.id, kind, text })
        setText("")
      } catch {
        // useOpMutation.onError 已提示
      }
    }

    const noteList =
      data.notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {compact ? "还没有谈话记录。" : "还没有谈话记录，在上方输入要点即可保存。"}
        </p>
      ) : (
        <ul className="divide-y text-sm">
          {(compact ? data.notes.slice(0, 5) : data.notes).map((n) => (
            <li key={n.id} className="py-2.5 first:pt-0 last:pb-0">
              <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                <span className="whitespace-nowrap tabular-nums">{n.date}</span>
                <Badge variant="secondary">{noteKinds[n.kind as NoteKind] ?? n.kind}</Badge>
                {!compact && (
                  <div className="no-print ml-auto">
                    <ActionMenu
                      iconOnly
                      label="谈话记录操作"
                      items={[]}
                      danger={{
                        label: "删除",
                        onSelect: () => del.mutate({ id: n.id }),
                        disabled: del.isPending,
                      }}
                    />
                  </div>
                )}
              </div>
              <p className="whitespace-pre-wrap wrap-anywhere">{n.text}</p>
            </li>
          ))}
        </ul>
      )

    if (compact) {
      return (
        <section className="min-w-0 space-y-2.5">
          <h3 className="text-sm font-medium">谈话记录</h3>
          {noteList}
        </section>
      )
    }

    return (
      <SectionCard title="谈话记录">
        <div className="no-print space-y-3">
          <ChoiceGroup
            label="记录类型"
            value={kind}
            options={(Object.keys(noteKinds) as NoteKind[]).map((value) => ({ value, label: noteKinds[value] }))}
            onChange={setKind}
          />
          <Field className="gap-2">
            <FieldLabel htmlFor="student-note">记录要点</FieldLabel>
            <Textarea
              id="student-note"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void save()
              }}
              placeholder="记录要点（Ctrl+Enter 保存）"
              className="h-20"
            />
          </Field>
          <Button size="sm" onClick={save} disabled={!text.trim() || add.isPending}>
            保存记录
          </Button>
        </div>
        <div className="mt-4 border-t pt-4">{noteList}</div>
      </SectionCard>
    )
  },
}
