export const MAX_SEAT_AXIS = 30

export type Position = { row: number; col: number }
export type SeatCell = Position & { studentId: number }
export type SeatView = "teacher" | "students"
export type SeatExtra = { label: string; studentId: number | null }
export type SeatLayout = {
  rows: number
  cols: number
  view: SeatView
  aisles: number[]
  extras: SeatExtra[]
  cells: SeatCell[]
}

export const seatViews = [
  { value: "students", label: "讲台在下" },
  { value: "teacher", label: "讲台在上" },
] as const

type Geometry = Pick<SeatLayout, "rows" | "cols" | "view">

// 同一变换可双向使用，用于画面坐标和教室坐标互转。
export function seatPosition({ row, col }: Position, { rows, cols, view }: Geometry): Position {
  return view === "teacher" ? { row, col: cols + 1 - col } : { row: rows + 1 - row, col }
}

export function legacyView(podium: "front" | "back"): SeatView {
  return podium === "front" ? "teacher" : "students"
}

export function seatKey({ row, col }: Position) {
  return `${row}:${col}`
}

export function inLayout({ row, col }: Position, { rows, cols }: Pick<SeatLayout, "rows" | "cols">) {
  return row >= 1 && row <= rows && col >= 1 && col <= cols
}

export function swapSeats(cells: SeatCell[], from: Position, to: Position): SeatCell[] {
  return cells.map((cell) => {
    if (seatKey(cell) === seatKey(from)) return { ...to, studentId: cell.studentId }
    if (seatKey(cell) === seatKey(to)) return { ...from, studentId: cell.studentId }
    return cell
  })
}

export function parseSeatTsv(text: string) {
  // 保留只含制表符的空排与空列，只去掉剪贴板末尾的一次换行。
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((row) => row.split("\t").map((cell) => cell.trim() || null))
}

export function displayAisles({ view, cols, aisles }: Pick<SeatLayout, "view" | "cols" | "aisles">) {
  return view === "teacher" ? aisles.map((col) => cols - col) : aisles
}
