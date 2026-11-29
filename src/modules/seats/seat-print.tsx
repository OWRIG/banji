import { createPortal } from "react-dom"
import { today } from "@/shared/format"
import { displayAisles, type SeatLayout, seatKey, seatPosition } from "./shared"
import "./seat-print.css"

export function SeatPrint({
  className,
  layout,
  studentNames,
}: {
  className: string
  layout: SeatLayout
  studentNames: Map<number, string>
}) {
  const seats = new Map(layout.cells.map((cell) => [seatKey(cell), studentNames.get(cell.studentId)]))
  const aisles = displayAisles(layout)
  const podium = (
    <div className="seat-print-podium">
      <strong>讲台</strong>
      {layout.extras.map((seat) => (
        <span key={seat.label}>
          {seat.label} {studentNames.get(seat.studentId ?? 0)}
        </span>
      ))}
    </div>
  )
  return createPortal(
    <article className="seat-print">
      <header>
        <h1>{className}</h1>
        <time>{today()}</time>
      </header>
      {layout.view === "teacher" && podium}
      <table>
        <tbody>
          {Array.from({ length: layout.rows }, (_, i) => i + 1).map((r) => (
            <tr key={r} style={{ height: `${Math.min(14, 139 / layout.rows)}mm` }}>
              {Array.from({ length: layout.cols }, (_, i) => i + 1).flatMap((c) => {
                const key = seatKey(seatPosition({ row: r, col: c }, layout))
                return [
                  <td key={key}>{seats.get(key)}</td>,
                  aisles.includes(c) && <td key={`aisle-${c}`} className="seat-print-aisle" aria-hidden />,
                ]
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {layout.view === "students" && podium}
    </article>,
    document.body,
  )
}
