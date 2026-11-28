import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { OpError, runOp } from "./core/define"
import { availableOps, disabledModules, modules } from "./registry"

// 把业务操作注册成 MCP 工具。stdio（banji mcp）和 HTTP（/mcp）共用这一份。

const baseInstructions = `这是一位老师的「班主任工作台」。各班各科都可以登记和查看检查、待过关、考试成绩，也可管理班级名册和积分。

使用约定：
- 系统不管理老师在各班的职责。先了解并记住老师负责哪些班、哪些科，班级列表的 roles 只作参考。汇报时按老师的实际职责取舍。
- 班级或学科有歧义时先问老师，不要猜。新建检查省略学科时默认为英语；列出检查和待过关省略学科时查看全部。
- 学生可以直接用姓名或学号指代；有重名或对不上时工具会报错并列出候选，请让老师确认，不要猜。
- 写操作执行后会返回 changesetId，老师说“撤销”时调用 undo。
- 危险操作（导入名册、删除检查）第一次调用只返回预览和 confirm 码：把预览讲给老师听，老师确认后再带 confirm 调用。
- 积分：老师明确要加分或扣分时用 points_add，可选常用原因（rules_list），也可填写分值和原因。扣分也可以用 points_deduct。改手动积分用 points_update。默写满分、背书一次过、当天未登记、考试进步奖励按自动规则结算。自动积分要通过修改来源调整，清空检查登记会退回该生本场的未登记扣分。
- 检查默认不判定过关，只记录结果；老师要求过关时才设 requirePass（分数看过关线，默认 80；快速标记为“未过”或分等级不到“全背”时进入待过关）。背书默认用快速标记（mark，勾选记为“过”），也可显式选分等级（level：抄书/读书/背部分/全背）；支持 checks_createBatch 一次给多个班级建检查。
- 统计口径：“请假”不计入达标率；判定过关的检查里，未达标且没销账的记录就是待过关名单。
- 成绩、积分排名只供老师本人参考，不要建议公开排名，也不要把学生信息发到其他服务。
- 每天开始工作时可以先调用 brief_today，按需传 class、subject 查看对应班级和学科。`

const kindHint = {
  read: "【只读】",
  write: "【会修改数据，可撤销】",
  danger: "【危险操作：先不带 confirm 调用拿到预览，老师确认后再带 confirm 调用】",
} as const

export async function createMcpServer(actor: string) {
  const off = await disabledModules()
  const enabled = modules.filter((m) => m.core || !off.has(m.id))
  const instructions = `${baseInstructions}\n\n已启用的功能：\n${enabled.map((m) => `- ${m.title}：${m.description}`).join("\n")}`
  const server = new McpServer({ name: "banji", version: "0.1.0" }, { instructions })

  // 只注册已启用模块的操作
  for (const op of await availableOps()) {
    if (op.hideFromMcp) continue
    server.registerTool(
      op.name.replaceAll(".", "_"),
      {
        title: op.title,
        description: `${kindHint[op.kind]}${op.title}。${op.description}`,
        inputSchema: op.input.shape,
        annotations: { readOnlyHint: op.kind === "read", destructiveHint: op.kind === "danger" },
      },
      async (args) => {
        try {
          const out = await runOp(op, args, { actor })
          return { content: [{ type: "text" as const, text: JSON.stringify(out, null, 1) }] }
        } catch (err) {
          const message = err instanceof OpError ? err.message : `出错了：${(err as Error).message}`
          return { content: [{ type: "text" as const, text: message }], isError: true }
        }
      },
    )
  }

  server.registerPrompt(
    "getting_started",
    { title: "开始使用班级工作台", description: "查看今日情况，向老师介绍可以交给 AI 助手的工作" },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "请先调用 brief_today，再根据已启用的功能和今天的数据，用老师听得懂的话介绍你能帮忙做哪些事，例如登记默写、查待过关、手动加扣分、看学生档案或撤销。没有班级名册时，先说明在哪里导入。给出一两句可以直接对你说的话，只做介绍和查询。",
          },
        },
      ],
    }),
  )

  server.registerPrompt(
    "weekly_report",
    { title: "本周班级周报", description: "汇总本周的默写过关、待过关、积分情况，写成给老师自己看的周报" },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "请用 brief_today、checks_list、pending_list、points_leaderboard（period=week）汇总本周情况，写一份简短周报：先确认这次周报的班级和学科，再按老师职责汇总检查达标率变化、仍待过关的学生（特别是欠了多场的）、积分前几名和扣分较多的学生，最后给出下周需要重点关注的 3~5 件事。只给老师本人看，不要出现公开排名的建议。",
          },
        },
      ],
    }),
  )

  return server
}
