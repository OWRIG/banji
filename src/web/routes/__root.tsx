import { useQueryClient } from "@tanstack/react-query"
import { createRootRoute, Link, Navigate, Outlet, useLocation, useMatch, useNavigate } from "@tanstack/react-router"
import { cn } from "cn"
import { BookOpen, CalendarCheck2, Check, History, LogOut, Plus, Search, Settings, Users } from "lucide-react"
import { type CSSProperties, useCallback, useEffect, useMemo, useState } from "react"
import { Empty } from "@/web/components/common"
import { NewCheckDialog } from "@/web/components/new-check-dialog"
import { QuickPointsDialog } from "@/web/components/quick-points-dialog"
import { StudentCommandDialog } from "@/web/components/student-command-dialog"
import { StudentProfileSheet } from "@/web/components/student-profile"
import { Badge } from "@/web/components/ui/badge"
import { Button } from "@/web/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/web/components/ui/sheet"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/web/components/ui/sidebar"
import { Toaster } from "@/web/components/ui/sonner"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/web/components/ui/tooltip"
import { authClient } from "@/web/lib/auth-client"
import { type ClassSummary, rememberClass, rememberedClass, useClasses } from "@/web/lib/class"
import { useOp } from "@/web/lib/ops"
import {
  type NewCheckPreset,
  type QuickPointsPreset,
  type StudentSheetTarget,
  WorkspaceProvider,
} from "@/web/lib/workspace-context"

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: () => (
    <div className="p-8">
      <Empty
        action={
          <Button asChild size="sm" variant="outline">
            <Link to="/">返回今天</Link>
          </Button>
        }
      >
        找不到这个页面，可能网址有误或记录已被删除。
      </Empty>
    </div>
  ),
})

function shortClassLabel(name: string) {
  return name.length > 4 ? name.slice(0, 4) : name
}

function SlimRail({
  appName,
  classes,
  code,
  pathname,
  pendingCount,
  signOut,
}: {
  appName: string
  classes: ClassSummary[]
  code?: string
  pathname: string
  pendingCount: number
  signOut: () => Promise<void>
}) {
  const isToday = pathname === "/"
  const isSettings = pathname === "/settings" || pathname === "/guide"

  return (
    <Sidebar
      collapsible="none"
      className="no-print hidden h-svh w-(--sidebar-width) shrink-0 border-r bg-sidebar md:sticky md:top-0 md:flex"
    >
      <SidebarHeader className="items-center px-2 pt-3 pb-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              to="/"
              aria-label={appName}
              className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs transition-opacity hover:opacity-90"
            >
              <BookOpen className="size-4" aria-hidden />
            </Link>
          </TooltipTrigger>
          <TooltipContent side="right">{appName}</TooltipContent>
        </Tooltip>
      </SidebarHeader>

      <SidebarContent className="px-1.5 py-1">
        <nav aria-label="主导航">
          <SidebarMenu className="gap-1">
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={isToday}
                className="relative flex h-auto flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-2 text-[11px] font-medium data-active:bg-primary/12 data-active:text-primary"
              >
                <Link to="/" activeOptions={{ exact: true }}>
                  <CalendarCheck2 className="size-4.5" aria-hidden />
                  <span>今天</span>
                  {pendingCount > 0 && (
                    <span className="absolute top-1 right-1.5 min-w-4 rounded-full bg-warning px-1 text-center text-[10px] leading-4 font-semibold text-white tabular-nums">
                      {pendingCount > 99 ? "99+" : pendingCount}
                    </span>
                  )}
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>

            {classes.length > 0 && <div className="mx-2 my-1 h-px bg-sidebar-border" aria-hidden />}

            {classes.map((cls) => (
              <SidebarMenuItem key={cls.code}>
                <SidebarMenuButton
                  asChild
                  isActive={code === cls.code}
                  tooltip={`${cls.name}（${cls.studentCount} 人）`}
                  className="flex h-auto flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-2 text-[11px] font-medium data-active:bg-primary/12 data-active:text-primary"
                >
                  <Link to="/classes/$code" params={{ code: cls.code }}>
                    <Users className="size-4.5" aria-hidden />
                    <span className="max-w-full truncate">{shortClassLabel(cls.name)}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </nav>
      </SidebarContent>

      <SidebarFooter className="items-center gap-1 px-1.5 pb-3">
        <SidebarMenu className="gap-1">
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={isSettings}
              tooltip="设置与工具"
              className="flex h-auto flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-2 text-[11px] font-medium data-active:bg-primary/12 data-active:text-primary"
            >
              <Link to="/settings">
                <Settings className="size-4.5" aria-hidden />
                <span>设置</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="退出登录"
              onClick={signOut}
              className="flex h-auto flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <LogOut className="size-4" aria-hidden />
              <span className="sr-only">退出登录</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function MobileBottomNav({
  classes,
  code,
  pathname,
  pendingCount,
  onQuickPoints,
  onSearch,
}: {
  classes: ClassSummary[]
  code?: string
  pathname: string
  pendingCount: number
  onQuickPoints: () => void
  onSearch: () => void
}) {
  const navigate = useNavigate()
  const [pickerOpen, setPickerOpen] = useState(false)
  const lastCode = rememberedClass()
  const activeCode = code ?? (lastCode && classes.some((c) => c.code === lastCode) ? lastCode : undefined)

  function openClass(targetCode: string) {
    rememberClass(targetCode)
    setPickerOpen(false)
    void navigate({ to: "/classes/$code", params: { code: targetCode } })
  }

  return (
    <>
      <nav
        aria-label="底部导航"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur-sm md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="grid h-15 grid-cols-4 items-center px-2">
          <Link
            to="/"
            activeOptions={{ exact: true }}
            className={cn(
              "relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium",
              pathname === "/" ? "text-primary" : "text-muted-foreground",
            )}
          >
            <CalendarCheck2 className="size-4.5" aria-hidden />
            <span>今天</span>
            {pendingCount > 0 && (
              <span className="absolute top-1 right-4 min-w-4 rounded-full bg-warning px-1 text-center text-[10px] leading-4 font-semibold text-white tabular-nums">
                {pendingCount > 99 ? "99+" : pendingCount}
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            aria-label="选择班级"
            aria-expanded={pickerOpen}
            className={cn(
              "flex h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium",
              code ? "text-primary" : "text-muted-foreground",
            )}
          >
            <Users className="size-4.5" aria-hidden />
            <span>班级</span>
          </button>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={onQuickPoints}
              className="flex h-11 w-16 flex-col items-center justify-center gap-0.5 rounded-xl bg-primary text-primary-foreground shadow-xs active:opacity-90"
            >
              <Plus className="size-4.5" aria-hidden />
              <span className="text-[10px] leading-none font-medium">记分</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onSearch}
            className="flex h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-muted-foreground"
          >
            <Search className="size-4.5" aria-hidden />
            <span>搜人</span>
          </button>
        </div>
      </nav>

      <Sheet open={pickerOpen} onOpenChange={setPickerOpen}>
        <SheetContent side="bottom" className="gap-0 rounded-t-2xl p-0 pb-[env(safe-area-inset-bottom,0px)] md:hidden">
          <SheetHeader className="border-b px-4 py-3.5 pr-12 text-left">
            <SheetTitle className="text-base">选择班级</SheetTitle>
            <SheetDescription className="text-xs">
              {activeCode && !code
                ? `上次查看：${classes.find((c) => c.code === activeCode)?.name ?? activeCode}`
                : "切换班级工作台，系统会自动记住上次打开的班级"}
            </SheetDescription>
          </SheetHeader>

          <div className="max-h-[60dvh] overflow-y-auto p-3">
            {classes.length === 0 ? (
              <div className="space-y-3 py-4 text-center text-sm text-muted-foreground">
                <p>还没有班级，先前往设置新建班级或导入名册。</p>
                <Button asChild size="sm" onClick={() => setPickerOpen(false)}>
                  <Link to="/settings" hash="import-roster">
                    去导入名册
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {classes.map((cls) => {
                  const isCurrent = code === cls.code
                  const isLast = !code && activeCode === cls.code
                  return (
                    <button
                      key={cls.code}
                      type="button"
                      onClick={() => openClass(cls.code)}
                      className={cn(
                        "flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                        isCurrent || isLast
                          ? "border-primary/40 bg-primary/8 text-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted/50",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-semibold">{cls.name}</span>
                        {isCurrent && (
                          <Badge variant="secondary" className="bg-primary/12 text-primary">
                            当前
                          </Badge>
                        )}
                        {isLast && (
                          <Badge variant="secondary" className="bg-primary/12 text-primary">
                            上次
                          </Badge>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums">
                        <span>{cls.studentCount} 人</span>
                        {(isCurrent || isLast) && <Check className="size-4 text-primary" aria-hidden />}
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}

function RootLayout() {
  const { data: session, isPending } = authClient.useSession()
  const pathname = useLocation({ select: (location) => location.pathname })
  const queryClient = useQueryClient()
  const classes = useClasses()
  const code = useMatch({ from: "/classes/$code", shouldThrow: false })?.params.code
  const brief = useOp("brief.today", {}, { enabled: !!session })

  const [quickPointsOpen, setQuickPointsOpen] = useState(false)
  const [quickPointsPreset, setQuickPointsPreset] = useState<QuickPointsPreset | undefined>()
  const [commandOpen, setCommandOpen] = useState(false)
  const [sheetStudent, setSheetStudent] = useState<StudentSheetTarget | null>(null)
  const [newCheckOpen, setNewCheckOpen] = useState(false)
  const [newCheckPreset, setNewCheckPreset] = useState<NewCheckPreset | undefined>()

  const appName = session?.user.name?.trim() ? `${session.user.name.trim()}工作台` : "班级工作台"
  useEffect(() => {
    document.title = appName
  }, [appName])

  const openQuickPoints = useCallback(
    (preset?: QuickPointsPreset) => {
      const remembered = rememberedClass()
      const fallbackClass =
        (remembered && classes.data?.some((c) => c.code === remembered) ? remembered : undefined) ??
        classes.data?.[0]?.code
      setQuickPointsPreset({
        classCode: preset?.classCode ?? code ?? fallbackClass,
        studentIds: preset?.studentIds,
        defaultDirection: preset?.defaultDirection,
      })
      setQuickPointsOpen(true)
    },
    [code, classes.data],
  )

  const openCommandSearch = useCallback(() => setCommandOpen(true), [])
  const openStudentSheet = useCallback((student: StudentSheetTarget | null) => setSheetStudent(student), [])
  const openNewCheck = useCallback(
    (preset?: NewCheckPreset) => {
      setNewCheckPreset({ classCode: preset?.classCode ?? code, subject: preset?.subject })
      setNewCheckOpen(true)
    },
    [code],
  )

  const workspaceValue = useMemo(
    () => ({ openQuickPoints, openCommandSearch, openStudentSheet, openNewCheck }),
    [openQuickPoints, openCommandSearch, openStudentSheet, openNewCheck],
  )

  if (isPending) return null
  if (!session) {
    return pathname === "/login" ? (
      <>
        <Outlet />
        <Toaster position="top-center" />
      </>
    ) : (
      <Navigate to="/login" />
    )
  }
  if (pathname === "/login") return <Navigate to="/" />

  async function signOut() {
    await authClient.signOut()
    queryClient.clear()
  }

  // 专注录入模式：/checks/$id 收起导航，无干扰录入
  const isFocusEntry = /^\/checks\/\d+$/.test(pathname)
  const pendingStudents = new Set((brief.data?.sections.checks?.pending ?? []).map((p) => p.student.id)).size

  const pageTitle =
    pathname === "/"
      ? "今天 · 清账台"
      : pathname === "/settings"
        ? "设置与工具"
        : pathname === "/guide"
          ? "使用说明"
          : code
            ? (classes.data?.find((c) => c.code === code)?.name ?? "班级")
            : pathname.startsWith("/exams/")
              ? "考试详情"
              : appName

  return (
    <TooltipProvider>
      <WorkspaceProvider value={workspaceValue}>
        {isFocusEntry ? (
          <div className="min-h-svh bg-background">
            <Outlet />
          </div>
        ) : (
          <SidebarProvider style={{ "--sidebar-width": "4.25rem" } as CSSProperties}>
            <SlimRail
              appName={appName}
              classes={classes.data ?? []}
              code={code}
              pathname={pathname}
              pendingCount={pendingStudents}
              signOut={signOut}
            />
            <SidebarInset className="min-h-svh min-w-0 bg-background pb-18 md:pb-0 print:m-0! print:pb-0 print:shadow-none">
              {/* 全局顶部操作栏（班级页会自己把标题和标签融入顶部条，这里保持轻薄一致） */}
              {!code && (
                <header className="no-print sticky top-0 z-30 flex h-13 shrink-0 items-center justify-between gap-2 border-b bg-card/95 px-4 backdrop-blur-sm lg:px-6">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-semibold tracking-tight">{pageTitle}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={openCommandSearch}
                      className="hidden h-8 gap-2 px-2.5 text-xs text-muted-foreground sm:inline-flex"
                    >
                      <Search className="size-3.5" aria-hidden />
                      <span>搜学生</span>
                      <kbd className="rounded border bg-muted px-1 font-mono text-[10px]">⌘K</kbd>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openNewCheck()}
                      className="hidden h-8 px-2.5 text-xs md:inline-flex"
                    >
                      新默写/背书
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => openQuickPoints()}
                      className="hidden h-8 gap-1 px-3 text-xs md:inline-flex"
                    >
                      <Plus className="size-3.5" aria-hidden />
                      记分
                    </Button>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button asChild size="icon" variant="ghost" className="size-8 text-muted-foreground">
                          <Link to="/settings" hash="operation-history" aria-label="操作记录与撤销">
                            <History className="size-4" />
                          </Link>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>操作记录与撤销</TooltipContent>
                    </Tooltip>
                    <Button asChild size="icon" variant="ghost" className="size-8 text-muted-foreground md:hidden">
                      <Link to="/settings" aria-label="设置">
                        <Settings className="size-4" />
                      </Link>
                    </Button>
                  </div>
                </header>
              )}

              <div className="min-w-0 flex-1 print:p-0">
                <Outlet />
              </div>
            </SidebarInset>

            <MobileBottomNav
              classes={classes.data ?? []}
              code={code}
              pathname={pathname}
              pendingCount={pendingStudents}
              onQuickPoints={() => openQuickPoints()}
              onSearch={openCommandSearch}
            />
          </SidebarProvider>
        )}

        <QuickPointsDialog open={quickPointsOpen} onOpenChange={setQuickPointsOpen} preset={quickPointsPreset} />
        <StudentCommandDialog open={commandOpen} onOpenChange={setCommandOpen} />
        <StudentProfileSheet selected={sheetStudent} close={() => setSheetStudent(null)} />
        <NewCheckDialog open={newCheckOpen} onOpenChange={setNewCheckOpen} preset={newCheckPreset} />
        <Toaster position="top-center" />
      </WorkspaceProvider>
    </TooltipProvider>
  )
}
