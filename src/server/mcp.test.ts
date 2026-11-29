import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { expect, it } from "vitest"
import { runOp } from "./core/define"
import { createMcpServer } from "./mcp"
import { initModules, ops } from "./registry"

it("MCP 必须按 changesetId 撤销，缺参查 history，网页与 CLI 共用的撤销仍允许省略", async () => {
  await initModules()
  const server = await createMcpServer("mcp:test")
  const client = new Client({ name: "mcp-test", version: "1" })
  const [local, remote] = InMemoryTransport.createLinkedPair()
  await server.connect(remote)
  await client.connect(local)
  try {
    const { tools } = await client.listTools()
    expect(tools.find((t) => t.name === "undo")?.inputSchema.required).toEqual(["changesetId"])
    expect(tools.some((t) => t.name === "checks_settleMissing")).toBe(false)
    const earlier = await runOp(ops["classes.create"], { code: "a", name: "测试甲班" }, { actor: "网页" })
    await runOp(ops["classes.create"], { code: "b", name: "测试乙班" }, { actor: "cli" })
    const missing = await client.callTool({ name: "undo", arguments: {} })
    expect(missing).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/changesetId.*history/) }] })
    expect((await runOp(ops["classes.list"], {}, { actor: "网页" })).data).toHaveLength(2)
    const undone = await client.callTool({ name: "undo", arguments: { changesetId: earlier.changesetId } })
    expect(undone).toMatchObject({
      content: [{ text: expect.stringContaining('"summary":"撤销：新建班级「测试甲班」"') }],
    })
    expect((await runOp(ops["classes.list"], {}, { actor: "网页" })).data.map((row) => row.code)).toEqual(["b"])
    const latest = await runOp(ops.undo, {}, { actor: "cli" })
    expect(latest.summary).toContain("测试乙班")
    const weekly = await client.getPrompt({ name: "weekly_report", arguments: { class: "705" } })
    expect(weekly.messages[0].content).toMatchObject({ text: expect.stringContaining("705") })
    const meeting = await client.getPrompt({ name: "parent_meeting", arguments: { student: "样例甲" } })
    expect(meeting.messages[0].content).toMatchObject({
      text: expect.stringMatching(/students_profile.*样例甲.*只给老师本人看/),
    })
  } finally {
    await client.close()
    await server.close()
  }
})
