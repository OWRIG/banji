import { useQueryClient } from "@tanstack/react-query"
import { createRootRoute, Link, Navigate, Outlet, useLocation } from "@tanstack/react-router"
import { useEffect } from "react"
import { Empty } from "@/web/components/common"
import { Button } from "@/web/components/ui/button"
import { Toaster } from "@/web/components/ui/sonner"
import { authClient } from "@/web/lib/auth-client"
import { useOp } from "@/web/lib/ops"
import { webModules } from "@/web/modules"

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: () => (
    <Empty
      action={
        <Button asChild size="sm" variant="outline">
          <Link to="/">返回今日</Link>
        </Button>
      }
    >
      找不到这个页面，可能网址有误或记录已被删除。
    </Empty>
  ),
})

// 导航：日常教学入口 + 系统设置与帮助（桌面端用细线分隔）
const dailyCoreNav = [
  { to: "/points", label: "积分" },
  { to: "/students", label: "学生档案" },
] as const

const auxNav = [
  { to: "/settings", label: "数据与设置" },
  { to: "/guide", label: "使用说明" },
] as const

// 整个应用的外框：没登录时只显示登录页；登录后电脑上是左侧导航，手机上是顶部横向导航。
function RootLayout() {
  const { data: session, isPending } = authClient.useSession()
  const pathname = useLocation({ select: (location) => location.pathname })
  const queryClient = useQueryClient()
  const moduleList = useOp("modules.list", {})
  const enabled = new Set((moduleList.data ?? []).filter((m) => m.enabled).map((m) => m.id as string))
  const teacher = session?.user.id
  // 工作台名称跟着老师的称呼走：称呼是「杨老师」就叫「杨老师工作台」
  const appName = session?.user.name?.trim() ? `${session.user.name.trim()}工作台` : "班级工作台"
  useEffect(() => {
    document.title = appName
  }, [appName])
  useEffect(() => {
    if (teacher && (pathname === "/pending" || pathname === "/points")) {
      localStorage.setItem(`banji.start.${teacher}${pathname}`, "true")
    }
  }, [pathname, teacher])
  const primaryNav = [
    { to: "/", label: "今日" },
    ...webModules.filter((m) => enabled.has(m.id)).flatMap((m) => m.nav ?? []),
    ...dailyCoreNav,
  ]

  if (isPending) return null
  if (!session)
    return pathname === "/login" ? (
      <>
        <Outlet />
        <Toaster position="top-center" />
      </>
    ) : (
      <Navigate to="/login" />
    )
  if (pathname === "/login") return <Navigate to="/" />

  async function signOut() {
    await authClient.signOut()
    queryClient.clear() // 清掉上一个用户的数据缓存
  }

  const navLinkClass =
    "inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-md border border-transparent px-3 py-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground [&.active]:border-border [&.active]:bg-card [&.active]:font-medium [&.active]:text-foreground md:min-h-0 md:px-2.5"

  return (
    <div className="min-h-screen md:flex">
      <aside className="no-print border-b bg-sidebar md:fixed md:inset-y-0 md:flex md:w-44 md:flex-col md:border-r md:border-b-0">
        <div className="flex h-12 items-center gap-2 px-4 md:h-14 md:px-5">
          <Link to="/" className="inline-flex items-center gap-2">
            <span className="size-2 rotate-45 bg-brand" aria-hidden />
            <span className="text-sm font-semibold tracking-tight text-foreground">{appName}</span>
          </Link>
          <button
            type="button"
            onClick={signOut}
            className="ml-auto -mr-2 rounded px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground md:hidden"
          >
            退出
          </button>
        </div>
        <nav
          aria-label="主导航"
          className="flex items-center gap-1 overflow-x-auto px-3 pb-2 text-sm md:flex-col md:items-stretch md:gap-0.5 md:overflow-visible md:px-3 md:pt-2 md:pb-0"
        >
          {primaryNav.map((item) => (
            <Link
              key={String(item.to)}
              to={item.to}
              activeOptions={{ exact: item.to === "/" }}
              className={navLinkClass}
            >
              {item.label}
            </Link>
          ))}
          <div className="mx-1 h-4 w-px shrink-0 bg-border md:mx-0 md:my-2 md:h-px md:w-auto" aria-hidden />
          {auxNav.map((item) => (
            <Link key={String(item.to)} to={item.to} className={navLinkClass}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto hidden border-t px-5 py-4 text-xs text-muted-foreground md:block">
          <div className="truncate font-medium text-foreground">{session.user.name}</div>
          <button type="button" onClick={signOut} className="mt-1.5 hover:text-foreground hover:underline">
            退出登录
          </button>
        </div>
      </aside>
      <div className="min-w-0 flex-1 md:ml-44 print:ml-0">
        <main className="mx-auto min-h-screen w-full max-w-screen-2xl px-4 py-4 md:px-6 md:py-5 print:m-0 print:max-w-none print:border-0 print:p-0">
          <Outlet />
        </main>
      </div>
      <Toaster position="top-center" />
    </div>
  )
}
