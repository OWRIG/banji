import { useQueryClient } from "@tanstack/react-query"
import { createRootRoute, Link, Navigate, Outlet, useLocation } from "@tanstack/react-router"
import {
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Settings,
  Star,
  Users,
} from "lucide-react"
import { type CSSProperties, useEffect } from "react"
import { Empty } from "@/web/components/common"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/web/components/ui/breadcrumb"
import { Button } from "@/web/components/ui/button"
import { Separator } from "@/web/components/ui/separator"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/web/components/ui/sidebar"
import { Toaster } from "@/web/components/ui/sonner"
import { TooltipProvider } from "@/web/components/ui/tooltip"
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

const navIcons = {
  "/": LayoutDashboard,
  "/checks": ClipboardCheck,
  "/pending": ClipboardList,
  "/exams": GraduationCap,
  "/points": Star,
  "/students": Users,
  "/settings": Settings,
  "/guide": BookOpen,
}

type NavItem = NonNullable<(typeof webModules)[number]["nav"]>[number]

function isCurrent(pathname: string, to: string | undefined) {
  return pathname === to || (to !== "/" && pathname.startsWith(`${to}/`))
}

function NavGroup({ label, items, pathname }: { label: string; items: readonly NavItem[]; pathname: string }) {
  const { setOpenMobile } = useSidebar()
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const Icon = navIcons[item.to as keyof typeof navIcons]
            return (
              <SidebarMenuItem key={item.to}>
                <SidebarMenuButton
                  asChild
                  isActive={isCurrent(pathname, item.to)}
                  tooltip={item.label}
                  className="max-md:min-h-11 data-active:bg-sidebar-primary/10 data-active:text-sidebar-primary"
                >
                  <Link to={item.to} activeOptions={{ exact: item.to === "/" }} onClick={() => setOpenMobile(false)}>
                    {Icon && <Icon aria-hidden />}
                    <span>{item.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

function WorkspaceSidebar({
  appName,
  primaryNav,
  pathname,
  signOut,
}: {
  appName: string
  primaryNav: NavItem[]
  pathname: string
  signOut: () => Promise<void>
}) {
  const { setOpenMobile } = useSidebar()
  return (
    <Sidebar variant="inset" collapsible="icon" className="no-print">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg" tooltip={appName} className="group-data-[collapsible=icon]:p-0!">
              <Link to="/" onClick={() => setOpenMobile(false)}>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-foreground text-sidebar">
                  <GraduationCap className="size-4" aria-hidden />
                </span>
                <span className="truncate font-semibold">{appName}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="主导航">
          <NavGroup label="教学" items={primaryNav} pathname={pathname} />
          <NavGroup label="工作台" items={auxNav} pathname={pathname} />
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="退出登录" className="max-md:min-h-11" onClick={signOut}>
              <LogOut aria-hidden />
              <span>退出登录</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function SiteHeader({ current, pathname, appName }: { current?: NavItem; pathname: string; appName: string }) {
  const detail = pathname !== current?.to && current?.to !== undefined
  const detailLabel = current?.to === "/students" ? "档案详情" : "记录详情"
  return (
    <header className="no-print flex h-12 shrink-0 items-center gap-2 border-b px-4 md:px-6">
      <SidebarTrigger className="-ml-2 size-10 md:size-8" aria-label="切换侧栏" />
      <Separator
        orientation="vertical"
        className="mr-2 data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center"
      />
      <Breadcrumb>
        <BreadcrumbList>
          {detail && (
            <>
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link to={current.to}>{current.label}</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </>
          )}
          <BreadcrumbItem>
            <BreadcrumbPage>{detail ? detailLabel : (current?.label ?? appName)}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    </header>
  )
}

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
  const primaryNav: NavItem[] = [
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

  const current = [...primaryNav, ...auxNav].find((item) => isCurrent(pathname, item.to))
  return (
    <TooltipProvider>
      <SidebarProvider style={{ "--sidebar-width": "14rem" } as CSSProperties}>
        <WorkspaceSidebar appName={appName} primaryNav={primaryNav} pathname={pathname} signOut={signOut} />
        <SidebarInset className="min-w-0 print:m-0! print:rounded-none print:shadow-none">
          <SiteHeader current={current} pathname={pathname} appName={appName} />
          <div className="mx-auto w-full min-w-0 max-w-screen-2xl px-4 py-5 lg:px-6 lg:py-6 print:max-w-none print:p-0">
            <Outlet />
          </div>
        </SidebarInset>
      </SidebarProvider>
      <Toaster position="top-center" />
    </TooltipProvider>
  )
}
