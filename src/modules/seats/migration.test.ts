import { resolve } from "node:path"
import Database from "better-sqlite3"
import { drizzle } from "drizzle-orm/better-sqlite3"
import { migrate } from "drizzle-orm/better-sqlite3/migrator"
import { readMigrationFiles } from "drizzle-orm/migrator"
import { expect, it } from "vitest"
import { runOp } from "@/server/core/define"
import { db } from "@/server/db"
import { changesets, classes, students } from "@/server/db/schema"
import { initModules, ops } from "@/server/registry"
import { storedSeatLayout } from "./ops"
import { seatLayouts } from "./schema"
import { type Position, parseSeatTsv, seatPosition } from "./shared"

it("真实迁移保留旧讲台、格子和同排空位，转换后按原画面显示，两种旧视角均可撤销", async () => {
  const config = { migrationsFolder: resolve("drizzle") }
  const lastLegacy = readMigrationFiles(config).slice(0, 7)
  const legacy = new Database(":memory:")
  const oldCells = [
    { row: 2, col: 3, studentId: 1 },
    { row: 5, col: 6, studentId: 2 },
  ]
  try {
    for (const migration of lastLegacy) for (const statement of migration.sql) legacy.exec(statement)
    legacy.exec("CREATE TABLE __drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)")
    const last = lastLegacy.at(-1)
    expect(last).toBeDefined()
    legacy
      .prepare("INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)")
      .run(last?.hash, last?.folderMillis)
    const addClass = legacy.prepare("INSERT INTO classes (id, code, name, created_at) VALUES (?, ?, ?, ?)")
    addClass.run(1, "1", "迁移样例甲班", "2026-11-28")
    addClass.run(2, "2", "迁移样例乙班", "2026-11-28")
    const addLayout = legacy.prepare(
      "INSERT INTO seat_layouts (class_id, rows, cols, podium, cells) VALUES (?, ?, ?, ?, ?)",
    )
    addLayout.run(1, 8, 6, "front", JSON.stringify(oldCells))
    addLayout.run(2, 8, 6, "back", JSON.stringify(oldCells))
    const migrated = drizzle(legacy)
    migrate(migrated, config)
    const rows = await migrated.select().from(seatLayouts).orderBy(seatLayouts.id)
    expect(rows).toMatchObject([
      { view: null, aisles: [], extras: [] },
      { view: null, aisles: [], extras: [] },
    ])
    const views = rows.map(storedSeatLayout)
    expect(views.map((l) => l.view)).toEqual(["teacher", "students"])
    expect(views[0].cells).toEqual([
      { row: 2, col: 4, studentId: 1 },
      { row: 5, col: 1, studentId: 2 },
    ])
    expect(views[1].cells).toEqual([
      { row: 7, col: 3, studentId: 1 },
      { row: 4, col: 6, studentId: 2 },
    ])
    const grid = (toDisplay: (p: Position) => Position) =>
      Array.from({ length: 8 }, (_, r) =>
        Array.from({ length: 6 }, (_, c) => {
          return oldCells.find((s) => toDisplay(s).row === r + 1 && toDisplay(s).col === c + 1)?.studentId ?? null
        }),
      )
    const before = grid((c) => c)
    for (const layout of views) {
      const byPosition = new Map(
        layout.cells.map((cell) => {
          const p = seatPosition(cell, layout)
          return [`${p.row}:${p.col}`, cell.studentId]
        }),
      )
      expect(before).toEqual(
        Array.from({ length: 8 }, (_, r) =>
          Array.from({ length: 6 }, (_, c) => byPosition.get(`${r + 1}:${c + 1}`) ?? null),
        ),
      )
    }

    await initModules()
    for (const row of rows) {
      await db.insert(classes).values({ id: row.classId, code: String(row.classId), name: `迁移样例${row.classId}班` })
      await db
        .insert(students)
        .values({ classId: row.classId, studentNo: `900${row.classId}`, name: `样例同学${row.classId}` })
      await db.insert(seatLayouts).values(row)
      const { view: _view, aisles: _aisles, extras: _extras, ...oldAfter } = row
      const oldBefore = { ...oldAfter, cells: [] }
      const [history] = await db
        .insert(changesets)
        .values({
          opName: "seats.set",
          actor: "测试",
          summary: "旧版排座",
          changes: JSON.stringify([{ table: "seat_layouts", id: row.id, before: oldBefore, after: oldAfter }]),
        })
        .returning()
      const shifted = await runOp(ops["seats.shift"], { class: row.classId, cols: 1 }, { actor: "测试" })
      await expect(runOp(ops.undo, { changesetId: history.id }, { actor: "测试" })).rejects.toThrow(/又被改过/)
      await runOp(ops.undo, { changesetId: shifted.changesetId }, { actor: "测试" })
      await runOp(ops.undo, { changesetId: history.id }, { actor: "测试" })
      expect((await runOp(ops["seats.get"], { class: row.classId }, { actor: "测试" })).data.layout.cells).toEqual([])
    }
  } finally {
    legacy.close()
  }
})

it("TSV 保留全空排、尾列和 Windows 换行", () => {
  expect(parseSeatTsv("\t\t\r\n 样例同学 \t\t\r\n")).toEqual([
    [null, null, null],
    ["样例同学", null, null],
  ])
})
