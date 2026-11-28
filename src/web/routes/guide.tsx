import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"
import { ChoiceGroup, PageHeader, SectionCard } from "@/web/components/common"
import { Button } from "@/web/components/ui/button"
import { copyText } from "@/web/lib/copy"

export const Route = createFileRoute("/guide")({ component: GuidePage })

const inlineLink = "font-medium underline-offset-4 hover:underline"

const dailySteps = [
  {
    title: "导入名册",
    detail: "第一次使用时导入班级和学生名单，只需学号、姓名、性别、小组，不存家长信息和身份证号。",
    action: (
      <Button asChild size="xs" variant="outline">
        <Link to="/settings" hash="import-roster" hashScrollIntoView>
          去导入名册
        </Link>
      </Button>
    ),
  },
  {
    title: "课前新建检查",
    detail: "从侧栏进班级，打开「检查」，选学科后新建。需要跟进补过时勾选「判定过关」。",
    action: (
      <Button asChild size="xs" variant="outline">
        <Link to="/checks" search={{ new: true }}>
          新建检查
        </Link>
      </Button>
    ),
  },
  {
    title: "课上快速登记",
    detail: "填分数按回车自动跳到下一位，支持从 Excel 整列粘贴；背书直接点姓名勾选。结果自动保存。",
    action: null,
  },
  {
    title: "课后销账与记分",
    detail: "在该班「检查 → 待过关」给补过的学生销账，在「积分」记录课堂表现。",
    action: (
      <div className="flex flex-wrap gap-1.5">
        <Button asChild size="xs" variant="outline">
          <Link to="/pending">待过关</Link>
        </Button>
        <Button asChild size="xs" variant="outline">
          <Link to="/points">积分</Link>
        </Button>
      </div>
    ),
  },
] as const

const pageDirectory = [
  { to: "/", label: "今天", desc: "按班查看今天的检查、待过关和最近考试。折叠状态会记在这个浏览器里。" },
  {
    to: "/checks",
    label: "检查",
    desc: "每班记住上次选的学科。新建默认沿用，可填写自定义学科，选全部学科时默认英语。",
  },
  { to: "/pending", label: "待过关", desc: "按学生汇总未过关记录，补过后点「已过关」销账（原成绩保留）。" },
  { to: "/exams", label: "考试成绩", desc: "录入各科成绩，查看均分、及格率、进退步、临界生和同卷班级对比。" },
  { to: "/points", label: "积分", desc: "课上快速手动加扣分、管理常用原因，查看个人和小组积分及明细。" },
  {
    to: "/students",
    label: "学生",
    desc: "跨班搜索姓名或学号，点姓名查看检查、考试、积分和谈话记录。班级页的「学生」只看该班。",
  },
  { to: "/settings", label: "数据与设置", desc: "导入名册、下载备份、调整自动积分规则、查看操作记录和 AI 助手令牌。" },
] as const

const aiPrompts = [
  "帮我登记 705 班今天的英语 U3 默写：李明 95、王芳请假。",
  "705 班数学现在谁还没过关？",
  "给第一组每人加 1 分，原因是课堂表现好。",
] as const

function GuidePage() {
  const [aiTab, setAiTab] = useState<"remote" | "local">("remote")
  const mcpUrl = new URL("/mcp", window.location.origin).href
  const httpConfig = {
    mcpServers: {
      banji: {
        name: "班级工作台",
        type: "streamableHttp",
        baseUrl: mcpUrl,
        headers: { Authorization: "Bearer 在这里粘贴生成的令牌" },
      },
    },
  }
  const localConfig = {
    mcpServers: {
      banji: {
        command: "/你的工作台安装路径/bin/banji",
        args: ["mcp", "--name", "claude"],
      },
    },
  }

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="使用说明"
        subtitle="从侧栏进入班级默认打开座位看板，也可切到概览、学生、检查、考试和积分。各班各科都可以登记和查看。"
      />

      <nav aria-label="本页目录" className="no-print flex flex-wrap gap-1.5 text-xs">
        {[
          { href: "#daily", label: "每天怎么用" },
          { href: "#pages", label: "各页面作用" },
          { href: "#points-undo", label: "积分与撤销" },
          { href: "#ai", label: "连接 AI 助手" },
        ].map((item) => (
          <Button key={item.href} asChild variant="outline" size="sm">
            <a href={item.href}>{item.label}</a>
          </Button>
        ))}
      </nav>

      <SectionCard title="座位看板">
        <p className="text-sm text-muted-foreground">
          点学生卡片看成绩走势、待过关、近期积分和谈话记录，也可以直接加扣分。点「调整座位」后可拖动或依次点选两个座位，保存后可以撤销。
        </p>
      </SectionCard>

      <section id="daily" className="scroll-mt-4">
        <SectionCard title="每天怎么用" description="按这 4 步走，五分钟就能上手。">
          <ol className="space-y-2.5 text-sm leading-relaxed">
            {dailySteps.map((step, i) => (
              <li key={step.title} className="flex items-start gap-3 rounded-lg bg-muted/35 px-3 py-2.5">
                <span
                  className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-medium text-primary-foreground tabular-nums"
                  aria-hidden
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="font-medium text-foreground">{step.title}</div>
                  <p className="text-muted-foreground leading-relaxed">{step.detail}</p>
                  {step.action && <div className="no-print pt-0.5">{step.action}</div>}
                </div>
              </li>
            ))}
          </ol>
        </SectionCard>
      </section>

      <section id="pages" className="scroll-mt-4">
        <SectionCard title="各页面作用" description="点击名称可直接跳转。">
          <dl className="divide-y text-sm leading-relaxed">
            {pageDirectory.map((item) => (
              <div key={item.to} className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[7rem_1fr] sm:gap-3">
                <dt className="whitespace-nowrap">
                  <Link to={item.to} className={inlineLink}>
                    {item.label}
                  </Link>
                </dt>
                <dd className="text-muted-foreground leading-relaxed">{item.desc}</dd>
              </div>
            ))}
          </dl>
        </SectionCard>
      </section>

      <div id="points-undo" className="scroll-mt-4 grid gap-4 md:grid-cols-2">
        <section className="scroll-mt-4">
          <SectionCard title="积分怎么算">
            <div className="space-y-3 text-sm leading-relaxed">
              <ul className="list-disc space-y-2 pl-4 text-muted-foreground">
                <li>
                  <strong className="font-medium text-foreground">手动记分：</strong>
                  在「积分」选扣分或加分、学生与原因； 常用原因可在「管理常用原因」增删修改。
                </li>
                <li>
                  <strong className="font-medium text-foreground">自动加分：</strong>
                  默写满分、背书一次过默认各 +1 分；考试可在「考后分析」给进步前 5 名加分。
                </li>
                <li>
                  <strong className="font-medium text-foreground">未登记扣分：</strong>
                  开启后，北京时间当天结束仍未登记默认 -1
                  分（请假、免测不扣；补填或清空自动退回，空白时也可点「免未登记扣分」）。
                </li>
              </ul>
              <p className="pt-1 text-xs">
                随时可以在{" "}
                <Link className={inlineLink} to="/settings" hash="point-rules" hashScrollIntoView>
                  数据与设置 → 自动积分
                </Link>{" "}
                启停规则或调整分值。
              </p>
            </div>
          </SectionCard>
        </section>

        <section className="scroll-mt-4">
          <SectionCard title="点错怎么撤销">
            <div className="space-y-3 text-sm leading-relaxed">
              <p className="font-medium text-foreground">不用担心误操作，绝大多数修改都能一键撤回。</p>
              <ol className="list-decimal space-y-2 pl-4 text-muted-foreground">
                <li>
                  <strong className="font-medium text-foreground">刚保存完：</strong>
                  直接点页面顶部绿色提示条里的「撤销」。
                </li>
                <li>
                  <strong className="font-medium text-foreground">提示已消失：</strong>去{" "}
                  <Link className={inlineLink} to="/settings" hash="operation-history" hashScrollIntoView>
                    数据与设置 → 操作记录
                  </Link>{" "}
                  找到那笔操作点「撤销」。
                </li>
              </ol>
              <p className="text-xs text-muted-foreground">
                提示：如果同一条记录之后又被修改过，系统会提示冲突，避免误覆盖新数据。
              </p>
            </div>
          </SectionCard>
        </section>
      </div>

      <section id="ai" className="scroll-mt-4">
        <SectionCard title="让 AI 助手帮忙（MCP 连接）">
          <div className="space-y-3 text-sm leading-relaxed">
            <p className="text-sm text-muted-foreground">
              告诉 AI 助手你负责哪些班、哪些科，它就能按职责汇报。班级或学科说不清时，助手会先问。
            </p>
            <div>
              <p className="mt-1 text-muted-foreground">
                把工作台接到支持 MCP 的 AI 助手（如 Cherry Studio、Claude
                Desktop）后，你可以直接用说话的方式查名单、录成绩、记积分。
              </p>
            </div>

            <div className="space-y-1.5 rounded-md bg-muted/40 p-3">
              <div className="text-xs font-medium text-muted-foreground">连上后可以这样对 AI 说</div>
              <ul className="space-y-1 text-sm text-foreground">
                {aiPrompts.map((prompt) => (
                  <li key={prompt}>“{prompt}”</li>
                ))}
              </ul>
            </div>

            <ChoiceGroup
              label="连接方式"
              value={aiTab}
              options={[
                { value: "remote", label: "Cherry Studio / 远程" },
                { value: "local", label: "Claude Desktop 本机" },
              ]}
              onChange={setAiTab}
              className="no-print"
            />

            {aiTab === "remote" ? (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  适用：工作台和 Cherry Studio 在同一台电脑，或通过手机 /
                  云端网址访问（配置中的地址已自动填入当前网址）。
                </p>
                <ol className="space-y-2">
                  <li className="flex items-start gap-2.5">
                    <StepBadge n={1} />
                    <div>
                      前往{" "}
                      <Link className={inlineLink} to="/settings" hash="agent-access" hashScrollIntoView>
                        数据与设置 → 远程 AI 助手访问
                      </Link>
                      ，给助手取个名字，点「生成令牌」并复制（令牌只显示一次）。
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <StepBadge n={2} />
                    <div>
                      复制下方配置，把{" "}
                      <code className="rounded bg-muted px-1 py-0.5 text-xs">在这里粘贴生成的令牌</code>{" "}
                      换成刚复制的令牌，保留前面的 <code className="rounded bg-muted px-1 py-0.5 text-xs">Bearer </code>{" "}
                      和空格。
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <StepBadge n={3} />
                    <div>
                      在 Cherry Studio 打开「设置 → MCP → MCP 服务器 → 添加 → 从 JSON
                      导入」，粘贴并保存。若需逐项填写，选「可流式传输的 HTTP」，填入配置里的地址和{" "}
                      <code className="rounded bg-muted px-1 py-0.5 text-xs">Authorization</code> 请求头。
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <StepBadge n={4} />
                    <div>启用「班级工作台」，在对话中选中它即可开始使用。</div>
                  </li>
                </ol>
                <CopyConfig title="HTTP 连接配置（已填入当前地址）" value={httpConfig} />
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  适用：工作台安装在本机电脑，用 Claude Desktop 直接通过本地命令连接，无需生成令牌。
                </p>
                <ol className="space-y-2">
                  <li className="flex items-start gap-2.5">
                    <StepBadge n={1} />
                    <div>
                      复制下方配置，把{" "}
                      <code className="rounded bg-muted px-1 py-0.5 text-xs">/你的工作台安装路径/bin/banji</code>{" "}
                      改成电脑上的完整路径。
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <StepBadge n={2} />
                    <div>
                      在 Claude Desktop 打开「Settings → Developer → Edit Config」，粘贴配置并保存（若文件已有{" "}
                      <code className="rounded bg-muted px-1 py-0.5 text-xs">mcpServers</code>，把{" "}
                      <code className="rounded bg-muted px-1 py-0.5 text-xs">banji</code> 放进里面）。
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <StepBadge n={3} />
                    <div>重启 Claude Desktop 即可使用。</div>
                  </li>
                </ol>
                <CopyConfig title="Claude Desktop 本机配置" value={localConfig} />
              </div>
            )}
          </div>
        </SectionCard>
      </section>
    </div>
  )
}

function StepBadge({ n }: { n: number }) {
  return (
    <span
      className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border bg-muted/60 text-xs font-medium text-foreground tabular-nums"
      aria-hidden
    >
      {n}
    </span>
  )
}

function CopyConfig({ title, value }: { title: string; value: object }) {
  const [copied, setCopied] = useState(false)
  const text = JSON.stringify(value, null, 2)

  async function handleCopy() {
    const ok = await copyText(text, "已复制配置")
    if (ok) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border bg-muted/40">
      <div className="flex items-center justify-between gap-2 border-b bg-muted/60 px-3 py-1.5">
        <span className="truncate text-xs font-medium text-muted-foreground">{title}</span>
        <Button size="xs" variant={copied ? "secondary" : "outline"} className="no-print shrink-0" onClick={handleCopy}>
          {copied ? "✓ 已复制" : "一键复制"}
        </Button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere">
        {text}
      </pre>
    </div>
  )
}
