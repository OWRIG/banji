import { createFileRoute, Link } from "@tanstack/react-router"
import { cn } from "cn"
import { type FormEvent, useState } from "react"
import { toast } from "sonner"
import { ActionMenu } from "@/web/components/action-menu"
import { Empty, PageHeader, QueryState, SectionCard } from "@/web/components/common"
import { useDangerOp } from "@/web/components/danger"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Field, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { Textarea } from "@/web/components/ui/textarea"
import { authClient } from "@/web/lib/auth-client"
import { copyText } from "@/web/lib/copy"
import { callOp, useOp, useOpMutation, useUndo } from "@/web/lib/ops"

export const Route = createFileRoute("/settings")({ component: SettingsPage })

function Section({
  id,
  title,
  desc,
  children,
}: {
  id?: string
  title: string
  desc?: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-4">
      <SectionCard title={title} description={desc}>
        {children}
      </SectionCard>
    </section>
  )
}

const sectionAnchors = [
  { href: "#profile-name", label: "称呼" },
  { href: "#backup", label: "数据备份" },
  { href: "#modules", label: "功能模块" },
  { href: "#operation-history", label: "操作记录" },
  { href: "#point-rules", label: "自动积分" },
  { href: "#import-roster", label: "导入名册" },
  { href: "#agent-access", label: "AI 助手访问" },
] as const

function SettingsPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="数据与设置" subtitle="备份数据、管理功能开关、撤销历史操作、导入名册和连接 AI 助手。" />
      <nav aria-label="设置分区" className="no-print flex flex-wrap gap-1.5 text-xs">
        {sectionAnchors.map((item) => (
          <Button key={item.href} asChild variant="outline" size="sm">
            <a href={item.href}>{item.label}</a>
          </Button>
        ))}
      </nav>
      <NameSection />
      <BackupSection />
      <ModulesSection />
      <HistorySection />
      <RulesSection />
      <ImportSection />
      <TokenSection />
    </div>
  )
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
    toast.success(`已改为「${next}」，工作台名称随之变为「${next}工作台」`)
  }

  return (
    <Section
      id="profile-name"
      title="称呼"
      desc="工作台的名字跟着称呼走，例如称呼是「杨老师」，左上角就显示「杨老师工作台」。"
    >
      <form onSubmit={save} className="flex flex-wrap items-end gap-3">
        <Field className="w-full gap-2 sm:max-w-64">
          <FieldLabel htmlFor="teacher-name">老师称呼</FieldLabel>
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
    </Section>
  )
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString("zh-CN", { hour12: false })
}

function BackupSection() {
  const list = useOp("backup.list", {})
  const create = useOpMutation("backup.create", { silent: true })
  return (
    <Section
      id="backup"
      title="数据备份"
      desc="服务开着时每天自动备份一次，保留最近 30 份。建议每周再下载一份存到自己的电脑或网盘。"
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <Button asChild size="sm">
          <a href="/api/system/backup/download">下载备份文件</a>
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
            <p className="text-sm text-muted-foreground">还没有备份，点上方「立即备份」生成第一份。</p>
          ) : (
            <ul className="max-h-48 divide-y overflow-auto rounded-lg border text-sm">
              {rows.map((b) => (
                <li key={b.name} className="flex items-baseline justify-between gap-3 px-3 py-2 text-muted-foreground">
                  <span className="shrink-0 text-xs whitespace-nowrap tabular-nums">{fmtTime(b.createdAt)}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-xs" title={b.name}>
                    {b.name}
                  </span>
                  <span className="shrink-0 text-xs whitespace-nowrap tabular-nums">
                    {(b.size / 1024).toFixed(0)} KB
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
      <p className="mt-3 text-xs text-muted-foreground">
        从备份恢复：停止服务后运行 <code className="rounded bg-muted px-1 py-0.5">banji restore 备份文件路径</code>
        （恢复前会自动再备份一次当前数据）。
      </p>
    </Section>
  )
}

function ModulesSection() {
  const list = useOp("modules.list", {})
  const toggle = useOpMutation("modules.setEnabled")
  return (
    <Section
      id="modules"
      title="功能模块"
      desc="用不到的功能可以停用：导航、首页卡片和 AI 助手工具都会隐藏，已有数据保留，随时可以重新启用。"
    >
      <QueryState query={list}>
        {(rows) => (
          <div className="grid gap-2 sm:grid-cols-2">
            {rows.map((m) => (
              <div key={m.id} className="flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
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
                    className="h-7 shrink-0 px-2.5 md:h-6 md:px-2"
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
    </Section>
  )
}

function HistorySection() {
  const list = useOp("history", { limit: 30 })
  const undo = useUndo()
  return (
    <Section
      id="operation-history"
      title="操作记录"
      desc="网页、命令行和 AI 助手的每一次修改都在这里。点错可以随时撤销；如果之后同一条数据又被改过，会提示冲突。"
    >
      <QueryState query={list}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">还没有操作记录。</p>
          ) : (
            <div className="max-h-80 divide-y overflow-auto rounded-lg border text-sm">
              {rows.map((h) => (
                <div key={h.id} className="flex items-start gap-3 px-3 py-2 sm:items-center">
                  <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                    <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground sm:w-56">
                      <span className="tabular-nums">{fmtTime(h.createdAt)}</span>
                      <span className="truncate">{h.actor}</span>
                    </div>
                    <div
                      className={cn(
                        "mt-0.5 min-w-0 flex-1 wrap-anywhere sm:mt-0",
                        h.undoneAt && "text-muted-foreground line-through",
                      )}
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
                      <Button
                        size="xs"
                        variant="outline"
                        className="h-7 shrink-0 px-2.5 md:h-6 md:px-2"
                        onClick={() => undo(h.id)}
                      >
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
    </Section>
  )
}

function RulesSection() {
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
    <Section
      id="point-rules"
      title="自动积分"
      desc="按规则自动加分或扣分。停用会退回这条规则产生的分，重新启用会补回；改分值按回车后立即重新结算（正数加分，负数扣分）。"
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
                    className="h-7 px-2.5 md:h-6 md:px-2"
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
    </Section>
  )
}

const importExample = `{
  "classes": [
    {
      "code": "705",
      "name": "七5班",
      "roles": "班主任,英语",
      "students": [
        { "studentNo": "70501", "name": "张三", "gender": "男", "group": "1" }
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
    <Section
      id="import-roster"
      title="导入名册"
      desc="Excel 名单格式五花八门，最省事的办法是让 AI 助手读你的 Excel 整理成下面的格式再粘贴到这里预览导入。只需学号、姓名、性别、小组，不要导入家长信息和身份证号。"
    >
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={importExample}
        aria-label="名册 JSON 内容"
        className="h-48 font-mono text-xs"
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
    </Section>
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
    <Section id="agent-access" title="远程 AI 助手访问" desc="给 AI 助手生成访问工作台的令牌，详细连接步骤见使用说明。">
      <Link
        to="/guide"
        hash="ai"
        hashScrollIntoView
        className="mb-3 inline-block text-sm font-medium underline-offset-4 hover:underline"
      >
        查看 AI 助手连接步骤 →
      </Link>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-xs">
        <div className="min-w-0 space-y-0.5 font-mono wrap-anywhere">
          <div>MCP 地址：{mcpUrl}</div>
          <div className="text-muted-foreground">请求头：Authorization: Bearer &lt;令牌&gt;</div>
        </div>
        <Button
          size="xs"
          variant="outline"
          className="shrink-0"
          onClick={() => void copyText(mcpUrl, "已复制 MCP 地址")}
        >
          复制地址
        </Button>
      </div>
      <form onSubmit={create} className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例如 我的 Cherry Studio"
          aria-label="令牌名称"
          className="h-9 w-full sm:h-8 sm:w-72"
          required
        />
        <Button
          size="sm"
          variant="outline"
          type="submit"
          className="w-full sm:w-auto"
          disabled={creating || !name.trim()}
        >
          {creating ? "生成中…" : "生成令牌"}
        </Button>
      </form>
      {created && (
        <div className="mt-3 rounded-md border border-border bg-accent px-3 py-2.5 text-sm">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">令牌只显示这一次，请马上复制保存：</span>
            <Button size="xs" variant={copiedToken ? "secondary" : "default"} onClick={() => void copyCreatedToken()}>
              {copiedToken ? "✓ 已复制" : "复制令牌"}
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
    </Section>
  )
}
