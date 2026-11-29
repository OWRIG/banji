import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { classes } from "@/server/db/schema"
import type { SeatCell, SeatExtra, SeatView } from "./shared"

export const seatLayouts = sqliteTable(
  "seat_layouts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id),
    rows: integer("rows").notNull(),
    cols: integer("cols").notNull(),
    podium: text("podium").$type<"front" | "back">().notNull().default("front"),
    cells: text("cells", { mode: "json" }).$type<SeatCell[]>().notNull(),
    // null 表示旧版画面坐标，新保存的布局始终带视角。
    view: text("view").$type<SeatView>(),
    aisles: text("aisles", { mode: "json" }).$type<number[]>().notNull().default([]),
    extras: text("extras", { mode: "json" }).$type<SeatExtra[]>().notNull().default([]),
  },
  (t) => [uniqueIndex("seat_layouts_class_idx").on(t.classId)],
)
