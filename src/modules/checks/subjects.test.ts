import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import Database from "better-sqlite3"
import { drizzle } from "drizzle-orm/better-sqlite3"
import { migrate } from "drizzle-orm/better-sqlite3/migrator"
import { beforeAll, describe, expect, it } from "vitest"
import { runOp } from "@/server/core/define"
import { sqlite } from "@/server/db"
import { ROOT } from "@/server/env"
import { createMcpServer } from "@/server/mcp"
import { initModules, ops } from "@/server/registry"
import { today } from "@/shared/format"

const as = { actor: "test" }
const classCode = "705"
const date = today()

beforeAll(async () => {
  await initModules()
  const roster = {
    classes: [
      { code: classCode, name: "七5班", roles: "班主任", students: [{ studentNo: "70501", name: "李明" }] },
      { code: "706", name: "七6班", students: [{ studentNo: "70601", name: "王芳" }] },
    ],
  }
  const { confirm } = await runOp(ops["roster.import"], roster, as)
  await runOp(ops["roster.import"], { ...roster, confirm }, as)
})

describe("检查归属班级和学科", () => {
  it("默认英语，归并别名，保留自定义名，按学科查找上一场", async () => {
    const { data: english } = await runOp(ops["checks.create"], { class: classCode, title: "默认默写", date }, as)
    expect(english.subject).toBe("英语")
    const { data: custom } = await runOp(
      ops["checks.create"],
      {
        class: classCode,
        title: "自定义科目",
        subject: "STEM 实践",
        date,
      },
      as,
    )
    expect(custom.subject).toBe("STEM 实践")
    const { data: next } = await runOp(
      ops["checks.create"],
      {
        class: classCode,
        title: "第二场英语",
        subject: " English ",
        date,
      },
      as,
    )
    const detail = await runOp(ops["checks.get"], { check: next.id }, as)
    expect(detail.data.check.subject).toBe("英语")
    expect(detail.data.previousCheck?.id).toBe(english.id)
    const all = await runOp(ops["checks.list"], { class: classCode }, as)
    expect(all.data.filter((c) => [next.id, custom.id, english.id].includes(c.id)).map((c) => c.subject)).toEqual([
      "英语",
      "STEM 实践",
      "英语",
    ])
    const filtered = await runOp(ops["checks.list"], { class: classCode, subject: "英" }, as)
    expect(filtered.data.map((c) => c.id)).toEqual(expect.arrayContaining([next.id, english.id]))
    expect(filtered.data.every((c) => c.subject === "英语")).toBe(true)
    await expect(runOp(ops["checks.create"], { class: classCode, title: "无学科", subject: " " }, as)).rejects.toThrow(
      /学科/,
    )
    await expect(runOp(ops["checks.list"], { class: "不存在", subject: "英语" }, as)).rejects.toThrow(/班级/)
  })

  it("批建、修改和撤销使用学科，同时保留业务记录", async () => {
    const created = await runOp(
      ops["checks.createBatch"],
      {
        classes: [classCode, "706"],
        title: "数学默写",
        subject: "数",
        requirePass: true,
        date,
      },
      as,
    )
    expect(created.data.map((c) => [c.classCode, c.subject])).toEqual([
      ["705", "数学"],
      ["706", "数学"],
    ])
    const [first, second] = created.data
    const change = await runOp(ops["checks.update"], { check: first.id, subject: "道法" }, as)
    expect(change.data?.subject).toBe("道德与法治")
    await runOp(ops.undo, { changesetId: change.changesetId ?? undefined }, as)
    await runOp(ops["checks.update"], { check: second.id, title: "数学检查" }, as)
    const detail = await runOp(ops["checks.get"], { check: first.id }, as)
    expect(detail.data.check.subject).toBe("数学")
    await expect(runOp(ops["checks.update"], { check: 9999, subject: "英" }, as)).rejects.toThrow(/找不到检查/)
    await expect(
      runOp(ops["checks.createBatch"], { classes: [classCode, "不存在"], title: "无效", subject: "数学" }, as),
    ).rejects.toThrow(/班级/)
    await expect(runOp(ops["checks.update"], { check: first.id, subject: " " }, as)).rejects.toThrow(/学科/)
    const defaults = await runOp(ops["checks.createBatch"], { classes: ["706"], title: "默认批建" }, as)
    expect(defaults.data[0].subject).toBe("英语")
    await runOp(ops.undo, { changesetId: defaults.changesetId ?? undefined }, as)
    await expect(runOp(ops["checks.get"], { check: defaults.data[0].id }, as)).rejects.toThrow(/找不到检查/)
  })

  it("待过关、总表、学生档案、今日概览及自动积分沿用同一学科归属", async () => {
    const { data: english } = await runOp(
      ops["checks.create"],
      { class: classCode, title: "待过关英语", requirePass: true, date },
      as,
    )
    const { data: math } = await runOp(
      ops["checks.create"],
      { class: classCode, title: "待过关数学", subject: "数学", requirePass: true, date },
      as,
    )
    for (const check of [english, math]) {
      await runOp(ops["checks.record"], { check: check.id, results: [{ student: "70501", value: 70 }] }, as)
    }
    const pending = await runOp(ops["pending.list"], { class: classCode, subject: "math" }, as)
    expect(pending.data.map((p) => [p.check.id, p.check.subject])).toEqual([[math.id, "数学"]])
    const all = await runOp(ops["pending.list"], { class: classCode }, as)
    expect(all.data.map((p) => p.check.id)).toEqual([english.id, math.id])
    const sheet = await runOp(ops["checks.sheet"], { class: classCode, subject: "math" }, as)
    expect(sheet.data.checks).toContainEqual(expect.objectContaining({ id: math.id, subject: "数学" }))
    expect(sheet.data.checks.every((c) => c.subject === "数学")).toBe(true)
    const original = await runOp(ops["brief.today"], {}, as)
    expect(original.data.sections).toHaveProperty("system.lastBackup")
    expect(original.data.sections.checks?.pending).toHaveLength(2)
    expect(original.data.byClass.map((b) => b.class.code)).toEqual(["705", "706"])
    const filtered = await runOp(ops["brief.today"], { class: classCode, subject: "Math" }, as)
    expect(filtered.data.classes.map((c) => c.code)).toEqual([classCode])
    expect(filtered.data.sections.checks?.pending).toEqual(pending.data)
    expect(filtered.data.sections.checks?.bySubject).toEqual([{ subject: "数学", pendingStudents: 1 }])
    expect(filtered.data.sections.checks?.todayChecks.every((c) => c.subject === "数学")).toBe(true)
    await expect(runOp(ops["brief.today"], { class: "不存在" }, as)).rejects.toThrow(/班级/)
    await expect(runOp(ops["pending.list"], { subject: " " }, as)).rejects.toThrow(/学科/)
    const before = await runOp(ops["students.profile"], { student: "70501" }, as)
    expect(before.data.sections.checks?.pending.map((p) => p.subject)).toEqual(["数学", "英语"])
    await runOp(ops["checks.record"], { check: math.id, results: [{ student: "70501", value: 100 }] }, as)
    const after = await runOp(ops["students.profile"], { student: "70501" }, as)
    expect(after.data.sections.checks?.pending.map((p) => p.subject)).toEqual(["英语"])
    expect(after.data.sections.points?.net).toBe(1)
  })

  it("旧撤销快照仍可撤销，后续改过学科会拒绝", async () => {
    const created = await runOp(ops["checks.create"], { class: "706", title: "旧快照", deductIfMissing: false }, as)
    const { subject: _subject, ...oldRow } = created.data
    sqlite
      .prepare("UPDATE changesets SET changes = ? WHERE id = ?")
      .run(JSON.stringify([{ table: "checks", id: oldRow.id, before: null, after: oldRow }]), created.changesetId)
    const changed = await runOp(ops["checks.update"], { check: oldRow.id, subject: "数学" }, as)
    await expect(runOp(ops.undo, { changesetId: created.changesetId ?? undefined }, as)).rejects.toThrow(/又被改过/)
    await runOp(ops.undo, { changesetId: changed.changesetId ?? undefined }, as)
    await runOp(ops.undo, { changesetId: created.changesetId ?? undefined }, as)
    await expect(runOp(ops["checks.get"], { check: oldRow.id }, as)).rejects.toThrow(/找不到检查/)
  })
})

it("从上版迁移时，旧检查和旧撤销记录原样保留，学科显示英语", () => {
  const folder = mkdtempSync(join(tmpdir(), "banji-checks-migration-"))
  const legacyFolder = join(folder, "drizzle")
  const database = new Database(join(folder, "legacy.db"))
  try {
    const migrationsFolder = join(ROOT, "drizzle")
    const journal = JSON.parse(readFileSync(join(migrationsFolder, "meta/_journal.json"), "utf8")) as {
      entries: { tag: string }[]
    }
    const subjectIndex = journal.entries.findIndex(({ tag }) => tag === "0005_checks_subject")
    expect(subjectIndex).toBeGreaterThan(0)
    const entries = journal.entries.slice(0, subjectIndex)
    mkdirSync(join(legacyFolder, "meta"), { recursive: true })
    writeFileSync(join(legacyFolder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }))
    for (const { tag } of entries) copyFileSync(join(migrationsFolder, `${tag}.sql`), join(legacyFolder, `${tag}.sql`))
    migrate(drizzle(database), { migrationsFolder: legacyFolder })
    const createdAt = "2026-11-01T00:00:00.000Z"
    database
      .prepare("INSERT INTO classes (id, code, name, roles, created_at) VALUES (1, ?, ?, ?, ?)")
      .run(classCode, "七5班", "班主任", createdAt)
    database
      .prepare("INSERT INTO checks (id, class_id, title, created_at) VALUES (19, 1, ?, ?)")
      .run("旧检查", createdAt)
    const oldSnapshot = JSON.stringify([{ table: "checks", id: 19, before: null, after: { id: 19, title: "旧检查" } }])
    database
      .prepare("INSERT INTO changesets (id, actor, op_name, changes, created_at) VALUES (1, ?, ?, ?, ?)")
      .run("test", "checks.create", oldSnapshot, createdAt)
    const before = database.prepare("SELECT * FROM checks WHERE id = 19").get() as Record<string, unknown>
    expect(before).not.toHaveProperty("subject")
    migrate(drizzle(database), { migrationsFolder })
    expect(database.prepare("SELECT * FROM checks WHERE id = 19").get()).toEqual({ ...before, subject: "英语" })
    expect(database.prepare("SELECT changes FROM changesets WHERE id = 1").pluck().get()).toBe(oldSnapshot)
    expect(database.prepare("SELECT roles FROM classes WHERE id = 1").pluck().get()).toBe("班主任")
    expect(database.pragma("integrity_check", { simple: true })).toBe("ok")
  } finally {
    database.close()
    rmSync(folder, { recursive: true })
  }
})

it("MCP 暴露学科字段和班主任口径，调用筛选操作使用相同的规整规则", async () => {
  const server = await createMcpServer("MCP 测试")
  const client = new Client({ name: "test", version: "1" })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  try {
    await server.connect(serverTransport)
    await client.connect(clientTransport)
    expect(client.getInstructions()).toMatch(/先了解并记住老师负责哪些班、哪些科/)
    expect(client.getInstructions()).toMatch(/班级或学科有歧义时先问/)
    const { tools } = await client.listTools()
    for (const name of [
      "checks_create",
      "checks_createBatch",
      "checks_update",
      "checks_list",
      "pending_list",
      "brief_today",
    ]) {
      const tool = tools.find((entry) => entry.name === name)
      expect(tool?.inputSchema.properties?.subject).toMatchObject({
        type: "string",
        description: expect.stringContaining("学科名"),
      })
    }
    const call = await client.callTool({
      name: "checks_create",
      arguments: { class: classCode, title: "MCP 写入", subject: "English" },
    })
    expect(call.isError).toBeFalsy()
    expect(call.content).toMatchObject([{ type: "text", text: expect.stringContaining('"subject": "英语"') }])
    const list = await client.callTool({ name: "checks_list", arguments: { class: classCode, subject: "英" } })
    expect(list.content).toMatchObject([{ type: "text", text: expect.stringContaining("MCP 写入") }])
  } finally {
    await client.close()
    await server.close()
  }
})
