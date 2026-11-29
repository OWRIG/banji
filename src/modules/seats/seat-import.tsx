import { useState } from "react"
import { matchStudent } from "@/shared/student-ref"
import { Picker } from "@/web/components/common"
import { Button } from "@/web/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/web/components/ui/dialog"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Table, TableBody, TableCell, TableRow } from "@/web/components/ui/table"
import { Textarea } from "@/web/components/ui/textarea"
import { useOpMutation } from "@/web/lib/ops"
import { MAX_SEAT_AXIS, parseSeatTsv, type SeatLayout, type SeatView, seatViews } from "./shared"

type StudentChoice = { id: number; studentNo: string; name: string }

export function SeatImport({
  classCode,
  layout,
  students,
}: {
  classCode: string
  layout: SeatLayout
  students: StudentChoice[]
}) {
  const save = useOpMutation("seats.set")
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [view, setView] = useState<SeatView>(layout.view)
  const grid = text ? parseSeatTsv(text) : []
  const cols = grid.reduce((max, row) => Math.max(max, row.length), 0)
  const tooLarge = grid.length > MAX_SEAT_AXIS || cols > MAX_SEAT_AXIS
  const preview = tooLarge
    ? []
    : grid.map((row, index) => ({
        rowNumber: index + 1,
        cells: Array.from({ length: cols }, (_, col) => {
          const value = row[col] ?? null
          return { col: col + 1, value, match: value ? matchStudent(students, value) : undefined }
        }),
      }))
  const countById = new Map<number, number>()
  for (const cell of preview.flatMap((row) => row.cells)) {
    const id = cell.match?.student?.id
    if (id !== undefined) countById.set(id, (countById.get(id) ?? 0) + 1)
  }
  const problems = preview.flatMap(({ rowNumber, cells }) =>
    cells.flatMap(({ match, col }) => {
      if (!match) return []
      const problem =
        match.student && (countById.get(match.student.id) ?? 0) > 1 ? `${match.student.name} 出现多次` : match.problem
      return problem ? [{ key: `${rowNumber}:${col}`, text: `表中第 ${rowNumber} 行、第 ${col} 列：${problem}` }] : []
    }),
  )
  const problemKeys = new Set(problems.map((p) => p.key))
  const movedFromExtra = layout.extras.some((s) => s.studentId !== null && countById.has(s.studentId))

  function changeOpen(next: boolean) {
    setOpen(next)
    if (!next) setText("")
    else setView(layout.view)
  }

  function submit() {
    save.mutate(
      {
        class: classCode,
        view,
        grid: preview.map((row) => row.cells.map((cell) => cell.value)),
        aisles: layout.aisles.filter((col) => col < cols),
        extras: layout.extras.map((s) =>
          s.studentId !== null && countById.has(s.studentId) ? { ...s, studentId: null } : s,
        ),
      },
      { onSuccess: () => changeOpen(false) },
    )
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="max-md:min-h-10">
          从 Word/Excel 粘贴
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1 sm:max-w-3xl">
        <DialogHeader className="pr-9">
          <DialogTitle>粘贴座位表</DialogTitle>
          <DialogDescription>
            复制 Word 或 Excel 中的学生表格，保留空格子。讲台和表格外的位置可在布局中设置。
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="seat-import-text">姓名或学号表格</FieldLabel>
          <Textarea
            id="seat-import-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="在这里粘贴座位表"
            wrap="off"
            className="max-h-32 min-w-0 overflow-auto"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="seat-import-view">原表视角</FieldLabel>
          <Picker
            id="seat-import-view"
            label="原表视角"
            value={view}
            options={[...seatViews]}
            onChange={(value) => {
              if (value === "teacher" || value === "students") setView(value)
            }}
          />
        </Field>
        {tooLarge && (
          <p role="alert" className="text-destructive">
            最多支持 {MAX_SEAT_AXIS} 排 × {MAX_SEAT_AXIS} 列。
          </p>
        )}
        {preview.length > 0 && (
          <div className="grid min-w-0 gap-2">
            <p className="font-medium">
              预览 {grid.length} 排 × {cols} 列
            </p>
            {view === "teacher" && <p className="text-center text-muted-foreground">讲台</p>}
            <Table className="border">
              <TableBody>
                {preview.map(({ rowNumber, cells }) => (
                  <TableRow key={rowNumber}>
                    {cells.map(({ col, value, match }) => (
                      <TableCell
                        key={col}
                        aria-invalid={problemKeys.has(`${rowNumber}:${col}`)}
                        className="min-w-14 border text-center whitespace-nowrap aria-invalid:bg-destructive/10 aria-invalid:font-medium aria-invalid:text-destructive"
                      >
                        {match?.student?.name ?? value ?? "—"}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {view === "students" && <p className="text-center text-muted-foreground">讲台</p>}
            {problems.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-destructive" aria-label="需要修正的格子">
                {problems.map((p) => (
                  <li key={p.key}>{p.text}</li>
                ))}
              </ul>
            )}
            {movedFromExtra && (
              <p className="text-muted-foreground">表格中的学生会移入普通座位，对应的特殊座位将空出。</p>
            )}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => changeOpen(false)}>
            取消
          </Button>
          <Button disabled={save.isPending || preview.length === 0 || problems.length > 0} onClick={submit}>
            保存导入
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
