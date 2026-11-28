import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { classes } from "@/server/db/schema"
import type { SeatCell, SeatLayout } from "./shared"

export const seatLayouts = sqliteTable(
  "seat_layouts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
    rows: integer("rows").notNull(),
    cols: integer("cols").notNull(),
    podium: text("podium").$type<SeatLayout["podium"]>().notNull().default("front"),
    cells: text("cells", { mode: "json" }).$type<SeatCell[]>().notNull(),
  },
  (t) => [uniqueIndex("seat_layouts_class_idx").on(t.classId)],
)
