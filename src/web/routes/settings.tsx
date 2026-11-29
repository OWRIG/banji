import { createFileRoute, useLocation } from "@tanstack/react-router"
import { cn } from "cn"
import { Award, BookOpen, Bot, Database, Download, History, LayoutGrid, Plus, Sliders } from "lucide-react"
import { type FormEvent, useEffect, useState } from "react"
import { toast } from "sonner"
import { RuleManager } from "@/modules/points/rule-manager"
import { ActionMenu } from "@/web/components/action-menu"
import { ChoiceGroup, Empty, QueryState, SectionCard } from "@/web/components/common"
import { useDangerOp } from "@/web/components/danger"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/ui/tabs"
import { Textarea } from "@/web/components/ui/textarea"
import { authClient } from "@/web/lib/auth-client"
import { copyText } from "@/web/lib/copy"
import { callOp, useOp, useOpMutation, useUndo } from "@/web/lib/ops"

export const Route = createFileRoute("/settings")({ component: SettingsPage })

type SettingsTab = "general" | "rules" | "modules" | "backup" | "mcp" | "guide"

function tabFromHash(hash: string): SettingsTab {
  switch (hash.replace(/^#/, "")) {
    case "point-rules":
      return "rules"
    case "modules":
      return "modules"
    case "backup":
    case "operation-history":
      return "backup"
    case "agent-access":
    case "ai":
      return "mcp"
    case "guide":
      return "guide"
    default:
      return "general"
  }
}

function SettingsPage() {
  const hash = useLocation({ select: (l) => l.hash })
  const [tab, setTab] = useState<SettingsTab>(() => tabFromHash(hash))

  useEffect(() => {
    if (hash) setTab(tabFromHash(hash))
  }, [hash])

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 lg:px-6 lg:py-6">
      <div className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">设置与工具</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          名册管理、积分规则、功能模块开关、数据备份、操作撤销与 AI 助手连接都收纳在这里。
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as SettingsTab)} className="space-y-5">
        <div className="max-w-full overflow-x-auto pb-0.5">
          <TabsList aria-label="设置分类" className="h-9 bg-muted/70">
            <TabsTrigger value="general" className="gap-1.5 px-3 text-xs">
              <Sliders className="size-3.5" aria-hidden />
              基础与名册
            </TabsTrigger>
            <TabsTrigger value="rules" className="gap-1.5 px-3 text-xs">
              <Award className="size-3.5" aria-hidden />
              积分规则
            </TabsTrigger>
            <TabsTrigger value="modules" className="gap-1.5 px-3 text-xs">
              <LayoutGrid className="size-3.5" aria-hidden />
              功能模块
            </TabsTrigger>
            <TabsTrigger value="backup" className="gap-1.5 px-3 text-xs">
              <Database className="size-3.5" aria-hidden />
              备份与记录
            </TabsTrigger>
            <TabsTrigger value="mcp" className="gap-1.5 px-3 text-xs">
              <Bot className="size-3.5" aria-hidden />
              AI 助手
            </TabsTrigger>
            <TabsTrigger value="guide" className="gap-1.5 px-3 text-xs">
              <BookOpen className="size-3.5" aria-hidden />
              使用说明
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="general" className="space-y-5">
          <NameSection />
          <CreateClassSection />
          <ImportSection />
        </TabsContent>

        <TabsContent value="rules" className="space-y-5">
          <SectionCard
            title="常用手动原因"
            description="课上点击「记分」时一键可选的常用加分/扣分芯片。"
            actions={<RuleManager />}
          >
            <ManualRulesPreview />
          </SectionCard>
          <AutoRulesSection />
        </TabsContent>

        <TabsContent value="modules" className="space-y-5">
          <ModulesSection />
        </TabsContent>

        <TabsContent value="backup" className="space-y-5">
          <BackupSection />
          <HistorySection />
        </TabsContent>

        <TabsContent value="mcp" className="space-y-5">
          <TokenSection />
          <McpGuideCard />
        </TabsContent>

        <TabsContent value="guide" className="space-y-5">
          <GuideSection />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString("zh-CN", { hour12: false })
}

function NameSection() {
  const { data: session, refetch } = authClient.useSession()
  const current = session?.user.name ?? ""
  const [name, setName] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const value = name ?? current

  async function save(e: FormEvent) {
    e.preventDefault()
    const next = value.trim()
    if (!next || next === current) return
    setSaving(true)
    const { error } = await authClient.updateUser({ name: next })
    setSaving(false)
    if (error) return toast.error(error.message ?? "保存失败，请重试")
    await refetch()
    setName(null)
    toast.success(`已改为「${next}」`)
  }

  return (
    <SectionCard title="老师称呼" description="工作台标题跟着称呼走，例如「杨老师」会显示为「杨老师工作台」。">
      <form onSubmit={save} className="flex flex-wrap items-end gap-3">
        <Field className="w-full gap-1.5 sm:max-w-64">
          <FieldLabel htmlFor="teacher-name">称呼</FieldLabel>
          <Input id="teacher-name" value={value} onChange={(e) => setName(e.target.value)} maxLength={20} />
        </Field>
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={saving || !value.trim() || value.trim() === current}
        >
          保存称呼
        </Button>
      </form>
    </SectionCard>
  )
}

function CreateClassSection() {
  const create = useOpMutation("classes.create")
  const [code, setCode] = useState("")
  const [name, setName] = useState("")

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!code.trim() || !name.trim() || create.isPending) return
    create.mutate(
      { code: code.trim(), name: name.trim() },
      {
        onSuccess: () => {
          setCode("")
          setName("")
        },
      },
    )
  }

  return (
    <SectionCard title="新建班级" description="新建一个空班级后，可以在该班的学生台账逐个新增学生或下方批量导入。">
      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
        <Field className="w-36 gap-1.5">
          <FieldLabel htmlFor="settings-cls-code">班级代号</FieldLabel>
          <Input
            id="settings-cls-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="如 707"
            required
          />
        </Field>
        <Field className="w-44 gap-1.5">
          <FieldLabel htmlFor="settings-cls-name">班级名称</FieldLabel>
          <Input
            id="settings-cls-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如 七7班"
            required
          />
        </Field>
        <Button type="submit" size="sm" variant="outline" disabled={create.isPending || !code.trim() || !name.trim()}>
          <Plus className="mr-1 size-3.5" aria-hidden />
          新建班级
        </Button>
      </form>
    </SectionCard>
  )
}

const importExample = `{
  "classes": [
    {
      "code": "705",
      "name": "七5班",
      "students": [
        { "studentNo": "70501", "name": "陈思远", "gender": "男", "group": "1" }
      ]
    }
  ]
}`

function ImportSection() {
  const [text, setText] = useState("")
  const imp = useDangerOp("roster.import", {
    title: "确认导入名册",
    confirmLabel: "确认导入",
    describe: (report) => (
      <div className="space-y-3">
        {report.map((r) => (
          <div key={r.class}>
            <div className="font-medium">
              {r.class}
              {r.classCreated ? "（新班级）" : ""}：导入后共 {r.total} 人
            </div>
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {r.created.length > 0 && (
                <li>
                  新增 {r.created.length} 人：{r.created.join("、")}
                </li>
              )}
              {r.updated.length > 0 && (
                <li>
                  更新 {r.updated.length} 人：{r.updated.join("、")}
                </li>
              )}
              {r.deactivated.length > 0 && (
                <li>
                  离班 {r.deactivated.length} 人：{r.deactivated.join("、")}
                </li>
              )}
              {r.groups.length > 0 && <li>分组：{r.groups.join("、")}</li>}
              {r.warnings.map((w) => (
                <li key={w} className="text-destructive">
                  {w}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    ),
    onDone: () => setText(""),
  })

  function preview() {
    try {
      void imp.start(JSON.parse(text))
    } catch {
      toast.error("内容不是合法的 JSON，请检查格式或点「填入示例格式」对照")
    }
  }

  return (
    <SectionCard
      title="批量导入名册"
      description="只需学号、姓名、性别、小组，不保存家长信息和身份证号。可先预览确认再写入。"
    >
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={importExample}
        aria-label="名册 JSON 内容"
        className="h-44 font-mono text-xs"
      />
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={preview} disabled={!text.trim()}>
          预览导入
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setText(importExample)}>
          填入示例格式
        </Button>
      </div>
      {imp.dialog}
    </SectionCard>
  )
}

function ManualRulesPreview() {
  const rules = useOp("rules.list", { includeDisabled: false })
  return (
    <QueryState query={rules}>
      {(rows) => {
        const manual = rows.filter((r) => !r.autoTrigger)
        if (manual.length === 0) {
          return <p className="text-xs text-muted-foreground">还没有常用原因，点右上角「管理常用原因」添加。</p>
        }
        return (
          <div className="flex flex-wrap gap-1.5">
            {manual.map((r) => (
              <Badge key={r.id} variant="outline" className="gap-1 py-1 font-normal">
                <span className={cn("font-medium tabular-nums", r.delta > 0 ? "text-success" : "text-destructive")}>
                  {r.delta > 0 ? `+${r.delta}` : r.delta}
                </span>
                <span>{r.name}</span>
              </Badge>
            ))}
          </div>
        )
      }}
    </QueryState>
  )
}

function AutoRulesSection() {
  const rules = useOp("rules.list", { includeDisabled: true })
  const save = useOpMutation("rules.save")

  function commitDelta(el: HTMLInputElement, rule: { id: number; delta: number }) {
    const n = Number(el.value)
    if (n === rule.delta) return
    if (!Number.isInteger(n) || n === 0 || n < -100 || n > 100) {
      toast.error("分值需为 -100 到 100 之间且不为 0 的整数")
      el.value = String(rule.delta)
      return
    }
    save.mutate({ id: rule.id, delta: n })
  }

  return (
    <SectionCard
      title="自动积分规则"
      description="停用会退回该规则已产生的分，改分值按回车后立即重新结算（正数加分，负数扣分）。"
    >
      <QueryState query={rules}>
        {(rows) => (
          <div className="divide-y rounded-lg border">
            {rows
              .filter((r) => r.autoTrigger)
              .map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-3 px-3.5 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className={r.enabled ? "font-medium" : "text-muted-foreground line-through"}>{r.name}</div>
                    {r.autoLabel && <div className="mt-0.5 text-xs text-muted-foreground">{r.autoLabel}</div>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Input
                      key={`${r.id}-${r.delta}`}
                      defaultValue={String(r.delta)}
                      inputMode="numeric"
                      aria-label={`${r.name} 分值`}
                      className="h-8 w-16 text-right tabular-nums"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          commitDelta(e.currentTarget, r)
                          e.currentTarget.blur()
                        } else if (e.key === "Escape") {
                          e.currentTarget.value = String(r.delta)
                          e.currentTarget.blur()
                        }
                      }}
                      onBlur={(e) => commitDelta(e.currentTarget, r)}
                    />
                    <span className="text-xs text-muted-foreground">分</span>
                  </div>
                  <Button
                    size="xs"
                    variant={r.enabled ? "ghost" : "outline"}
                    disabled={save.isPending}
                    onClick={() => save.mutate({ id: r.id, enabled: !r.enabled })}
                  >
                    {r.enabled ? "停用" : "启用"}
                  </Button>
                </div>
              ))}
          </div>
        )}
      </QueryState>
    </SectionCard>
  )
}

function ModulesSection() {
  const list = useOp("modules.list", {})
  const toggle = useOpMutation("modules.setEnabled")
  return (
    <SectionCard
      title="功能模块开关"
      description="停用后，对应标签页、首页模块和 AI 工具都会隐藏；已有数据保留，随时可重新打开。"
    >
      <QueryState query={list}>
        {(rows) => (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {rows.map((m) => (
              <div key={m.id} className="flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={m.enabled ? "font-medium" : "font-medium text-muted-foreground"}>{m.title}</span>
                    {m.core ? (
                      <Badge variant="secondary">核心</Badge>
                    ) : !m.enabled ? (
                      <Badge variant="secondary">已停用</Badge>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{m.description}</div>
                </div>
                {!m.core && (
                  <Button
                    size="xs"
                    variant={m.enabled ? "ghost" : "outline"}
                    disabled={toggle.isPending}
                    onClick={() => toggle.mutate({ id: m.id, enabled: !m.enabled })}
                  >
                    {m.enabled ? "停用" : "启用"}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </QueryState>
    </SectionCard>
  )
}

function BackupSection() {
  const list = useOp("backup.list", {})
  const create = useOpMutation("backup.create", { silent: true })
  return (
    <SectionCard
      title="数据备份"
      description="服务运行时每天自动备份一次，保留最近 30 份。建议定期下载一份存到本机或网盘。"
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <Button asChild size="sm" className="gap-1.5">
          <a href="/api/system/backup/download">
            <Download className="size-3.5" aria-hidden />
            下载备份文件
          </a>
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={create.isPending}
          onClick={async () => {
            await create.mutateAsync({})
            toast.success("已生成新备份")
          }}
        >
          {create.isPending ? "备份中…" : "立即备份"}
        </Button>
      </div>
      <QueryState query={list}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-xs text-muted-foreground">还没有备份，点上方「立即备份」生成第一份。</p>
          ) : (
            <ul className="max-h-48 divide-y overflow-auto rounded-lg border text-xs">
              {rows.map((b) => (
                <li key={b.name} className="flex items-baseline justify-between gap-3 px-3 py-2 text-muted-foreground">
                  <span className="shrink-0 whitespace-nowrap tabular-nums">{fmtTime(b.createdAt)}</span>
                  <span className="min-w-0 flex-1 truncate font-mono" title={b.name}>
                    {b.name}
                  </span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums">{(b.size / 1024).toFixed(0)} KB</span>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </SectionCard>
  )
}

function HistorySection() {
  const list = useOp("history", { limit: 40 })
  const undo = useUndo()
  return (
    <SectionCard
      title={
        <span className="inline-flex items-center gap-1.5">
          <History className="size-4 text-muted-foreground" aria-hidden />
          操作记录与撤销
        </span>
      }
      description="网页、命令行和 AI 助手的每一次修改都在这里。点错可以随时撤销。"
    >
      <QueryState query={list}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-xs text-muted-foreground">还没有操作记录。</p>
          ) : (
            <div className="max-h-80 divide-y overflow-auto rounded-lg border text-sm">
              {rows.map((h) => (
                <div key={h.id} className="flex items-start gap-3 px-3 py-2 sm:items-center">
                  <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                    <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground sm:w-52">
                      <span className="tabular-nums">{fmtTime(h.createdAt)}</span>
                      <span className="truncate">{h.actor}</span>
                    </div>
                    <div
                      className={cn("min-w-0 flex-1 wrap-anywhere", h.undoneAt && "text-muted-foreground line-through")}
                    >
                      {h.summary}
                    </div>
                  </div>
                  {h.undoneAt ? (
                    <Badge variant="secondary" className="shrink-0">
                      已撤销
                    </Badge>
                  ) : (
                    h.opName !== "undo" && (
                      <Button size="xs" variant="outline" onClick={() => undo(h.id)}>
                        撤销
                      </Button>
                    )
                  )}
                </div>
              ))}
            </div>
          )
        }
      </QueryState>
    </SectionCard>
  )
}

function TokenSection() {
  const list = useOp("tokens.list", {})
  const revoke = useOpMutation("tokens.revoke")
  const [name, setName] = useState("")
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<string | null>(null)
  const [copiedToken, setCopiedToken] = useState(false)
  const mcpUrl = `${window.location.origin}/mcp`

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || creating) return
    setCreating(true)
    try {
      const out = await callOp("tokens.create", { name: name.trim() })
      setCreated(out.data.token)
      setCopiedToken(false)
      setName("")
      await list.refetch()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setCreating(false)
    }
  }

  async function copyCreatedToken() {
    if (!created) return
    const ok = await copyText(created, "已复制令牌")
    if (ok) {
      setCopiedToken(true)
      window.setTimeout(() => setCopiedToken(false), 2000)
    }
  }

  return (
    <SectionCard title="远程 AI 助手访问令牌" description="给 Cherry Studio、Claude 等 MCP 客户端生成令牌。">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-xs">
        <div className="min-w-0 space-y-0.5 font-mono wrap-anywhere">
          <div>MCP 地址：{mcpUrl}</div>
          <div className="text-muted-foreground">请求头：Authorization: Bearer &lt;令牌&gt;</div>
        </div>
        <Button size="xs" variant="outline" onClick={() => void copyText(mcpUrl, "已复制 MCP 地址")}>
          复制地址
        </Button>
      </div>
      <form onSubmit={create} className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例如 我的 Cherry Studio"
          aria-label="令牌名称"
          className="h-9 sm:w-72"
          required
        />
        <Button size="sm" variant="outline" type="submit" disabled={creating || !name.trim()}>
          {creating ? "生成中…" : "生成令牌"}
        </Button>
      </form>
      {created && (
        <div className="mt-3 rounded-md border bg-accent px-3 py-2.5 text-sm">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="font-medium">令牌只显示这一次，请马上复制保存：</span>
            <Button size="xs" variant={copiedToken ? "secondary" : "default"} onClick={() => void copyCreatedToken()}>
              {copiedToken ? "已复制" : "复制令牌"}
            </Button>
          </div>
          <code className="block break-all rounded bg-card/80 px-2 py-1.5 font-mono text-xs">{created}</code>
        </div>
      )}
      <QueryState query={list}>
        {(rows) =>
          rows.length === 0 ? (
            <div className="mt-3">
              <Empty>还没有令牌。在上方输入名称并点「生成令牌」即可创建。</Empty>
            </div>
          ) : (
            <ul className="mt-3 divide-y rounded-lg border text-sm">
              {rows.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <span className={cn("font-medium", t.revokedAt && "text-muted-foreground line-through")}>
                    {t.name}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {t.revokedAt ? "已作废" : t.lastUsedAt ? `最近使用 ${fmtTime(t.lastUsedAt)}` : "从未使用"}
                  </span>
                  {!t.revokedAt && (
                    <div className="ml-auto">
                      <ActionMenu
                        iconOnly
                        label={`${t.name}的令牌操作`}
                        items={[]}
                        danger={{
                          label: "作废",
                          disabled: revoke.isPending,
                          onSelect: () => revoke.mutate({ id: t.id }),
                        }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </SectionCard>
  )
}

function McpGuideCard() {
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
  const activeJson = JSON.stringify(aiTab === "remote" ? httpConfig : localConfig, null, 2)

  return (
    <SectionCard title="连接配置示例" description="复制到 Cherry Studio 或 Claude Desktop 即可通过对话读写工作台。">
      <div className="space-y-3">
        <ChoiceGroup
          label="连接方式"
          value={aiTab}
          options={[
            { value: "remote", label: "Cherry Studio / 远程 HTTP" },
            { value: "local", label: "Claude Desktop 本机" },
          ]}
          onChange={setAiTab}
        />
        <div className="overflow-hidden rounded-lg border bg-muted/40">
          <div className="flex items-center justify-between border-b bg-muted/60 px-3 py-1.5">
            <span className="text-xs font-medium text-muted-foreground">JSON 配置</span>
            <Button size="xs" variant="outline" onClick={() => void copyText(activeJson, "已复制配置")}>
              一键复制
            </Button>
          </div>
          <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere">
            {activeJson}
          </pre>
        </div>
      </div>
    </SectionCard>
  )
}

function GuideSection() {
  return (
    <div className="space-y-4">
      <SectionCard title="高频使用路径" description="日常 6 件事的最短路径，手机和电脑均适用。">
        <dl className="divide-y text-sm">
          {[
            ["早上清账", "打开「今天」，直接看各班今日待录进度，在下方待过关清单里单个或批量点「已过关」。"],
            [
              "课上 3 秒记分",
              "点右上角（手机在底部正中）「+ 记分」→ 选人或整组 → 点常用原因 → 确认，点错立即点顶部「撤销」。",
            ],
            [
              "默写 / 背书专注录",
              "从「今天」或班级「检查」点「继续登记」，进入无干扰专注录入台，分数回车自动跳下一位，支持 Excel 整列粘贴。",
            ],
            [
              "逐人翻看学生档案",
              "进班级「学生台账」，左侧筛选或搜索，按键盘 ↑ ↓ 连续翻阅右侧常驻档案，可就地销账、记分、写谈话记录。",
            ],
            [
              "座位看板与打印",
              "切到班级「座位」标签，日常状态点座位看档案、快速记分按座位多选、排座编辑支持粘贴导入、过道、特殊座位、平移与 A4 横向打印。",
            ],
            ["跨班找学生", "任意页面按 ⌘K（Windows 按 Ctrl+K），输入姓名或学号回车直达该生档案。"],
          ].map(([title, desc]) => (
            <div key={title} className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[8.5rem_1fr] sm:gap-3">
              <dt className="font-medium text-foreground">{title}</dt>
              <dd className="text-xs leading-relaxed text-muted-foreground">{desc}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>
    </div>
  )
}
