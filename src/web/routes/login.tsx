import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { type FormEvent, useState } from "react"
import { Button } from "@/web/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/web/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/web/components/ui/field"
import { Input } from "@/web/components/ui/input"
import { authClient } from "@/web/lib/auth-client"

export const Route = createFileRoute("/login")({ component: LoginPage })

// 还没有任何账号时显示"创建账号"（第一个注册的人就是主人，之后自动关闭注册）；否则只能登录
function LoginPage() {
  const setup = useQuery({
    queryKey: ["setup"],
    queryFn: async () => (await fetch("/api/setup").then((r) => r.json())) as { hasUser: boolean },
  })
  const signUp = setup.data?.hasUser === false
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError(undefined)
    const { error } = signUp
      ? await authClient.signUp.email({ name, email, password })
      : await authClient.signIn.email({ email, password, rememberMe: true })
    setPending(false)
    // 登录成功后 useSession 会自动更新，__root.tsx 会跳转到首页
    if (error) setError(errorMessages[error.code ?? ""] ?? error.message ?? "操作失败，请重试")
  }

  if (setup.isLoading) return null

  return (
    <main className="flex min-h-svh items-start justify-center bg-muted/40 px-4 py-20 sm:items-center">
      <div className="w-full max-w-sm space-y-4">
        <p className="text-center text-sm font-medium">班级工作台</p>
        <Card>
          <CardHeader>
            <CardTitle>
              <h1 className="text-xl font-semibold tracking-tight">{signUp ? "创建账号" : "登录"}</h1>
            </CardTitle>
            {signUp && (
              <CardDescription>第一次使用：创建的账号就是这个工作台的主人，之后不再开放注册。</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit}>
              <FieldGroup className="gap-4">
                {signUp && (
                  <Field className="gap-2">
                    <FieldLabel htmlFor="login-name">称呼</FieldLabel>
                    <Input
                      id="login-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="例如 王老师"
                      required
                    />
                  </Field>
                )}
                <Field className="gap-2">
                  <FieldLabel htmlFor="login-email">邮箱</FieldLabel>
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </Field>
                <Field className="gap-2">
                  <FieldLabel htmlFor="login-password">密码</FieldLabel>
                  <Input
                    id="login-password"
                    type="password"
                    autoComplete={signUp ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={signUp ? "至少 8 位" : undefined}
                    required
                  />
                </Field>
                {error && (
                  <p role="alert" className="text-sm text-muted-foreground">
                    {error}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={pending}>
                  {signUp ? "创建并进入" : "登录"}
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
        {!signUp && (
          <p className="text-center text-xs text-muted-foreground">
            忘记密码：在电脑上运行 banji auth reset-password 邮箱 新密码
          </p>
        )}
      </div>
    </main>
  )
}

const errorMessages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "邮箱或密码错误",
  USER_ALREADY_EXISTS: "这个邮箱已经注册过了",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "这个邮箱已经注册过了",
  PASSWORD_TOO_SHORT: "密码至少 8 位",
  INVALID_EMAIL: "邮箱格式不正确",
}
