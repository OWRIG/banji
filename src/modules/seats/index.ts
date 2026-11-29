import { defineModule } from "@/server/core/module"
import { getSeats, setSeats, shiftSeats, swapClassSeats } from "./ops"
import { seatLayouts } from "./schema"

export const seatsModule = defineModule({
  id: "seats",
  title: "座位看板",
  description: "按班查看和调整座位，点击学生查看近期学习情况。",
  ops: [getSeats, setSeats, shiftSeats, swapClassSeats],
  tables: [seatLayouts],
  undoDefaults: { seat_layouts: { view: null, aisles: [], extras: [] } },
})
