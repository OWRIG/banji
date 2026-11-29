import { createFileRoute, Link } from "@tanstack/react-router"
import { Award, ClipboardCheck, History, LayoutGrid, LineChart, Plus, Search, Settings, Users } from "lucide-react"
import { Suspense, useEffect, useMemo } from "react"
import { z } from "zod"
import type { ModuleId } from "@/server/registry"
import { ClassChecks } from "@/web/components/class-checks"
import { ExamsPanel } from "@/web/components/class-exams"
import { ClassPoints } from "@/web/components/class-points"
import { Empty, QueryState } from "@/web/components/common"
import { StudentLedger } from "@/web/components/student-ledger"
import { Button } from "@/web/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/web/components/ui/select"
import { Skeleton } from "@/web/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/web/components/ui/tooltip"
import { rememberClass, useClasses } from "@/web/lib/class"
import { useOp } from "@/web/lib/ops"
import { useSubjectFilter } from "@/web/lib/subject-pref"
import { useWorkspace } from "@/web/lib/workspace-context"
import { webModules } from "@/web/modules"

const SeatsTab = webModules.find((module) => module.id === "seats")?.ClassTab

const tabField = z.enum(["roster", "seats", "checks", "exams", "points", "students", "overview"])

type CanonicalTab = "roster" | "seats" | "checks" | "exams" | "points"

const TAB_META: { id: CanonicalTab; label: string; icon: typeof Users; module?: ModuleId }[] = [
  { id: "roster", label: "学生台账", icon: Users },
  { id: "seats", label: "座位", icon: LayoutGrid, module: "seats" },
  { id: "checks", label: "检查", icon: ClipboardCheck, module: "checks" },
  { id: "exams", label: "考试", icon: LineChart, module: "exams" },
  { id: "points", label: "积分", icon: Award },
]

export const Route = createFileRoute("/classes/$code")({
  validateSearch: z.object({
    tab: tabField.optional(),
    student: z.coerce.number().int().positive().optional(),
    view: z.enum(["pending", "sheet"]).optional(),
    new: z.boolean().optional(),
  }),
  component: ClassPage,
})

function normalizeTab(raw?: z.infer<typeof tabField>): CanonicalTab | undefined {
  if (!raw) return undefined
  if (raw === "students" || raw === "overview") return "roster"
  return raw
}

function ClassPage() {
  const { code } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const classes = useClasses()
  const current = classes.data?.find((c) => c.code === code)
  const modules = useOp("modules.list", {})
  const brief = useOp("brief.today", { class: code }, { enabled: !!current })
  const [subject, setSubject] = useSubjectFilter(code)
  const { openQuickPoints, openCommandSearch } = useWorkspace()

  useEffect(() => {
    if (current) rememberClass(current.code)
  }, [current])

  const classSubjects = useMemo(() => {
    const set = new Set<string>()
    for (const s of brief.data?.sections.checks?.bySubject ?? []) set.add(s.subject)
    for (const s of brief.data?.sections.exams?.latestBySubject ?? []) set.add(s.subject)
    return [...set]
  }, [brief.data])

  const activeSubject = subject && classSubjects.includes(subject) ? subject : ""

  return (
    <QueryState query={classes}>
      {() =>
        !current ? (
          <div className="p-6">
            <Empty
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/">返回今天</Link>
                </Button>
              }
            >
              找不到班级「{code}」。
            </Empty>
          </div>
        ) : (
          <QueryState query={modules}>
            {(installed) => {
              const enabledIds = new Set(installed.filter((m) => m.enabled).map((m) => m.id))
              const availableTabs = TAB_META.filter((t) => !t.module || enabledIds.has(t.module))
              const requested = normalizeTab(search.tab)
              const activeTab: CanonicalTab =
                requested && availableTabs.some((t) => t.id === requested) ? requested : "roster"

              const setCreating = (open: boolean) =>
                void navigate({
                  search: (prev) => ({ ...prev, new: open || undefined }),
                  replace: true,
                })

              return (
                <Tabs
                  key={code}
                  value={activeTab}
                  activationMode="manual"
                  className="flex min-h-svh flex-col gap-0"
                  onValueChange={(value) => {
                    const next = normalizeTab(value as z.infer<typeof tabField>)
                    if (next) {
                      void navigate({
                        search: { tab: next === "roster" ? undefined : next },
                      })
                    }
                  }}
                >
                  {/* 顶部班级切换与标签栏（外壳 C 风格） */}
                  <header className="no-print sticky top-0 z-30 border-b bg-card/95 backdrop-blur-sm">
                    <div className="flex min-h-13 flex-col gap-1.5 px-3 py-1.5 sm:px-4 md:flex-row md:items-center md:justify-between md:gap-2 lg:px-5">
                      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
                        <div className="flex w-full items-center justify-between gap-2 md:w-auto">
                          <div className="flex items-center gap-2 sm:gap-3">
                            <div className="flex items-baseline gap-1.5">
                              <h1 className="text-sm font-semibold tracking-tight whitespace-nowrap sm:text-base">
                                {current.name}
                              </h1>
                              <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                {current.studentCount}人
                              </span>
                            </div>

                            {classSubjects.length > 0 && (
                              <Select
                                value={activeSubject || "__all__"}
                                onValueChange={(v) => setSubject(v === "__all__" ? "" : v)}
                              >
                                <SelectTrigger aria-label="学科筛选" className="h-8 w-26 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent position="popper">
                                  <SelectItem value="__all__">全部学科</SelectItem>
                                  {classSubjects.map((sub) => (
                                    <SelectItem key={sub} value={sub}>
                                      {sub}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                          </div>

                          <Button
                            asChild
                            size="icon"
                            variant="ghost"
                            className="size-8 text-muted-foreground md:hidden"
                          >
                            <Link to="/settings" aria-label="设置">
                              <Settings className="size-4" />
                            </Link>
                          </Button>
                        </div>

                        <div className="max-w-full overflow-x-auto">
                          <TabsList aria-label="班级视图" className="h-8 bg-muted/70">
                            {availableTabs.map((t) => {
                              const Icon = t.icon
                              return (
                                <TabsTrigger key={t.id} value={t.id} className="gap-1.5 px-2.5 text-xs">
                                  <Icon className="size-3.5" aria-hidden />
                                  <span>{t.label}</span>
                                </TabsTrigger>
                              )
                            })}
                          </TabsList>
                        </div>
                      </div>

                      <div className="hidden shrink-0 items-center gap-1.5 md:flex">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={openCommandSearch}
                          className="h-8 gap-2 px-2.5 text-xs text-muted-foreground"
                        >
                          <Search className="size-3.5" aria-hidden />
                          <span className="hidden lg:inline">搜学生</span>
                          <kbd className="rounded border bg-muted px-1 font-mono text-[10px]">⌘K</kbd>
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => openQuickPoints({ classCode: current.code })}
                          className="h-8 gap-1 px-3 text-xs"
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
                      </div>
                    </div>
                  </header>

                  <TabsContent value="roster" className="m-0 min-w-0 flex-1">
                    <StudentLedger
                      current={current}
                      selectedStudentId={search.student}
                      seatsEnabled={enabledIds.has("seats")}
                      examsEnabled={enabledIds.has("exams")}
                      onSelectStudent={(id, replace) =>
                        void navigate({
                          search: (prev) => ({ ...prev, student: id }),
                          replace,
                        })
                      }
                    />
                  </TabsContent>

                  {SeatsTab && enabledIds.has("seats") && (
                    <TabsContent value="seats" className="m-0 min-w-0 flex-1">
                      <div className="mx-auto max-w-screen-2xl px-4 py-4 lg:px-6 lg:py-5 print:max-w-none print:p-0">
                        <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
                          <SeatsTab classCode={code} />
                        </Suspense>
                      </div>
                    </TabsContent>
                  )}

                  {enabledIds.has("checks") && (
                    <TabsContent value="checks" className="m-0 min-w-0 flex-1">
                      <div className="mx-auto max-w-6xl px-4 py-4 lg:px-6 lg:py-5">
                        <ClassChecks
                          current={current}
                          subjectFilter={activeSubject}
                          creating={!!search.new && search.view !== "pending"}
                          view={search.view ?? "list"}
                          onCreatingChange={setCreating}
                          onViewChange={(view) =>
                            void navigate({
                              search: { tab: "checks", view: view === "list" ? undefined : view },
                            })
                          }
                        />
                      </div>
                    </TabsContent>
                  )}

                  {enabledIds.has("exams") && (
                    <TabsContent value="exams" className="m-0 min-w-0 flex-1">
                      <div className="mx-auto max-w-6xl px-4 py-4 lg:px-6 lg:py-5">
                        <ExamsPanel current={current} creating={!!search.new} onCreatingChange={setCreating} />
                      </div>
                    </TabsContent>
                  )}

                  <TabsContent value="points" className="m-0 min-w-0 flex-1">
                    <div className="mx-auto max-w-6xl px-4 py-4 lg:px-6 lg:py-5">
                      <ClassPoints current={current} />
                    </div>
                  </TabsContent>
                </Tabs>
              )
            }}
          </QueryState>
        )
      }
    </QueryState>
  )
}
