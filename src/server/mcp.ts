import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { OpError, runOp } from "./core/define"
import { availableOps, disabledModules, modules } from "./registry"

// 把业务操作注册成 MCP 工具。stdio（banji mcp）和 HTTP（/mcp）共用这一份。

const baseInstructions = `这是一位老师的「班主任工作台」。各班各科都可以登记和查看检查、待过关、考试成绩，也可管理班级名册和积分。

使用约定：
- 系统不管理老师在各班的职责。先了解并记住老师负责哪些班、哪些科，班级列表的 roles 只作参考。汇报时按老师的实际职责取舍。
- 班级或学科有歧义时先问老师，不要猜。新建检查省略学科时默认为英语；列出检查和待过关省略学科时查看全部。
- 学生可以直接用姓名或学号指代；有重名或对不上时工具会报错并列出候选，请让老师确认，不要猜。
- 写操作执行后会返回 changesetId。老师说“撤销”时必须用对应编号调用 undo；不清楚编号时先查 history 并核对摘要。
- 危险操作（导入名册、删除检查）第一次调用只返回预览和 confirm 码：把预览讲给老师听，老师确认后再带 confirm 调用。
- 建班用 classes_create；新增学生用 students_create，改名、改学号、调组、转班和离班用 students_update。分组可直接填已有组名。
- 座位表用 seats_set 的 grid 加 view，传复制来的姓名或学号网格；讲台旁等表格外的座位写入 extras。交换可直接用姓名，轮换用 seats_shift（正列数按学生方向向右，超出从左边接上）。
- 积分：老师明确要加分或扣分时用 points_add，可选常用原因（rules_list），也可填写分值和原因。不同学生、分值和原因可用 points_add 的 entries 一次提交和撤销。扣分也可以用 points_deduct。改手动积分用 points_update。默写满分、背书一次过、当天未登记、考试进步奖励按自动规则结算。自动积分要通过修改来源调整，清空检查登记会退回该生本场的未登记扣分。
- 检查默认不判定过关，只记录结果；老师要求过关时才设 requirePass（分数看过关线，默认 80；快速标记为“未过”或分等级不到“全背”时进入待过关）。背书默认用快速标记（mark，勾选记为“过”），也可显式选分等级（level：抄书/读书/背部分/全背）；支持 checks_createBatch 一次给多个班级建检查。checks_create、exams_create 可带 results 同时录入；分数式默写明确说“其余满分”时用 rest=full。指定检查或考试编号时，class 必须与实际班级一致。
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

  const undoInstruction = "撤销必须提供 changesetId；不知道编号时，请先用 history 查操作记录并核对摘要。"
  const undoSchema = { changesetId: z.number({ error: undoInstruction }).int().positive().describe(undoInstruction) }
  // 只有 MCP 撤销需要明确指定操作编号。
  for (const op of await availableOps()) {
    if (op.hideFromMcp) continue
    const isUndo = op.name === "undo"
    server.registerTool(
      op.name.replaceAll(".", "_"),
      {
        title: op.title,
        description: isUndo ? undoInstruction : `${kindHint[op.kind]}${op.title}。${op.description}`,
        inputSchema: isUndo ? undoSchema : op.input.shape,
        annotations: { readOnlyHint: op.kind === "read", destructiveHint: op.kind === "danger" },
      },
      async (args: unknown) => {
        try {
          const out = await runOp(op, args, { actor })
          return { content: [{ type: "text" as const, text: JSON.stringify(out) }] }
        } catch (err) {
          const message = err instanceof OpError ? err.message : `出错了：${(err as Error).message}`
          const details = err instanceof OpError ? err.details : undefined
          return {
            content: [{ type: "text" as const, text: message }],
            isError: true,
            ...(details ? { structuredContent: { message, details } } : {}),
          }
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
    {
      title: "本周班级周报",
      description: "按班级汇总本周检查、考试和积分，供老师本人查看",
      argsSchema: { class: z.string().trim().min(1).optional().describe("班级代号或名称，如 705 或 七5班") },
    },
    (args) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `${args.class ? `为班级 ${JSON.stringify(args.class)} 准备周报，查询都传这个 class。` : "先确认要汇报的班级。"}` +
              "请用 checks_list、exams_list、pending_list、points_leaderboard（period=week）汇总。场次按北京时间周一到今天筛选，另列目前还欠的待过关记录。按老师职责取舍学科，说明样本不足之处，给出下周需要关注的事项。结果只给老师本人看。",
          },
        },
      ],
    }),
  )

  server.registerPrompt(
    "parent_meeting",
    {
      title: "家长会准备",
      description: "汇总一名学生的近期学习和班务记录，供老师本人准备家长会",
      argsSchema: {
        student: z.string().trim().min(1).describe("一名学生的姓名或学号，找不到或重名时请老师确认"),
        class: z.string().trim().min(1).optional().describe("学生的班级代号或名称，帮助区分重名"),
      },
    },
    (args) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `请用 students_profile 查看学生 ${JSON.stringify(args.student)}${args.class ? `（class=${JSON.stringify(args.class)}）` : ""}。找不到或重名时先向老师确认。` +
              "为老师整理近期各科成绩、检查与待过关、积分和相关记录，给出可讨论的进步和下阶段目标。只使用启用模块中已有的记录，不猜测家庭情况。只给老师本人看，不向家长、他人或其他服务发送，也不公开排名。",
          },
        },
      ],
    }),
  )

  return server
}
