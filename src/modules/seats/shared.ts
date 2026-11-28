export const MAX_SEAT_AXIS = 30

export type Position = { row: number; col: number }
export type SeatCell = Position & { studentId: number }
export type SeatLayout = { rows: number; cols: number; podium: "front" | "back"; cells: SeatCell[] }

export function seatKey({ row, col }: Position) {
  return `${row}:${col}`
}

export function inLayout({ row, col }: Position, { rows, cols }: SeatLayout) {
  return row >= 1 && row <= rows && col >= 1 && col <= cols
}

export function swapSeats(cells: SeatCell[], from: Position, to: Position): SeatCell[] {
  return cells.map((cell) => {
    if (seatKey(cell) === seatKey(from)) return { ...to, studentId: cell.studentId }
    if (seatKey(cell) === seatKey(to)) return { ...from, studentId: cell.studentId }
    return cell
  })
}
