import { eq, inArray } from "drizzle-orm"
import { db } from "@/server/db"
import { type checkExpectations, type checkResults, checks } from "./schema"

export async function describeCheckSources(table: typeof checkResults | typeof checkExpectations, sourceIds: number[]) {
  const rows = await db
    .select({ sourceId: table.id, checkId: checks.id, title: checks.title })
    .from(table)
    .innerJoin(checks, eq(checks.id, table.checkId))
    .where(inArray(table.id, sourceIds))
  return new Map(rows.map((row) => [row.sourceId, { label: row.title, href: `/checks/${row.checkId}` }]))
}
