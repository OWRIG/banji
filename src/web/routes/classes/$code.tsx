import { createFileRoute, Link } from "@tanstack/react-router"
import { Suspense, useEffect } from "react"
import { z } from "zod"
import { ClassChecks } from "@/web/components/class-checks"
import { ExamsPanel } from "@/web/components/class-exams"
import { ClassOverview } from "@/web/components/class-overview"
import { ClassPoints } from "@/web/components/class-points"
import { Empty, PageHeader, QueryState } from "@/web/components/common"
import { StudentRoster } from "@/web/components/student-roster"
import { Button } from "@/web/components/ui/button"
import { Skeleton } from "@/web/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/ui/tabs"
import { rememberClass, useClasses } from "@/web/lib/class"
import { useOp } from "@/web/lib/ops"
import { webModules } from "@/web/modules"

const SeatsTab = webModules.find((module) => module.id === "seats")?.ClassTab

const tabs = {
  seats: "座位",
  overview: "概览",
  students: "学生",
  checks: "检查",
  exams: "考试",
  points: "积分",
}

const tabField = z.enum(["seats", "overview", "students", "checks", "exams", "points"])

export const Route = createFileRoute("/classes/$code")({
  validateSearch: z.object({
    tab: tabField.optional(),
    view: z.literal("pending").optional(),
    new: z.boolean().optional(),
  }),
  component: ClassPage,
})

function ClassPage() {
  const { code } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const classes = useClasses()
  const current = classes.data?.find((c) => c.code === code)
  const modules = useOp("modules.list", {})
  useEffect(() => {
    if (current) rememberClass(current.code)
  }, [current])

  return (
    <QueryState query={classes}>
      {() =>
        !current ? (
          <Empty
            action={
              <Button asChild size="sm" variant="outline">
                <Link to="/">返回今天</Link>
              </Button>
            }
          >
            找不到班级「{code}」。
          </Empty>
        ) : (
          <QueryState query={modules}>
            {(installed) => {
              const available = installed.filter((m) => m.enabled).map((m) => m.id)
              const enabledTabs = tabField.options.filter(
                (tab) => tab === "overview" || tab === "students" || available.includes(tab),
              )
              const defaultTab = available.includes("seats") ? "seats" : "overview"
              const tab = search.tab && enabledTabs.includes(search.tab) ? search.tab : defaultTab
              const setCreating = (open: boolean) =>
                void navigate({
                  search: (prev) => ({ ...prev, new: open || undefined }),
                  replace: true,
                })
              return (
                <div>
                  <PageHeader title={current.name} subtitle={`${current.studentCount} 名学生`} />
                  <Tabs
                    key={code}
                    value={tab}
                    activationMode="manual"
                    className="gap-4"
                    onValueChange={(value) => {
                      const selected = tabField.safeParse(value)
                      if (selected.success)
                        void navigate({ search: { tab: selected.data === defaultTab ? undefined : selected.data } })
                    }}
                  >
                    <div className="no-print max-w-full overflow-x-auto pb-0.5">
                      <TabsList aria-label="班级栏目" className="w-full sm:w-fit max-md:h-11!">
                        {enabledTabs.map((key) => (
                          <TabsTrigger key={key} value={key} className="px-3 whitespace-nowrap">
                            {tabs[key]}
                          </TabsTrigger>
                        ))}
                      </TabsList>
                    </div>
                    {SeatsTab && available.includes("seats") && (
                      <TabsContent value="seats" className="min-w-0">
                        <Suspense fallback={<Skeleton className="h-40" />}>
                          <SeatsTab classCode={code} />
                        </Suspense>
                      </TabsContent>
                    )}
                    <TabsContent value="overview" className="min-w-0">
                      <ClassOverview code={code} />
                    </TabsContent>
                    <TabsContent value="students" className="min-w-0">
                      <StudentRoster current={current} />
                    </TabsContent>
                    {available.includes("checks") && (
                      <TabsContent value="checks" className="min-w-0">
                        <ClassChecks
                          current={current}
                          creating={!!search.new && search.view !== "pending"}
                          pending={search.view === "pending"}
                          onCreatingChange={setCreating}
                          onPendingChange={(pending) =>
                            void navigate({ search: { tab: "checks", view: pending ? "pending" : undefined } })
                          }
                        />
                      </TabsContent>
                    )}
                    {available.includes("exams") && (
                      <TabsContent value="exams" className="min-w-0">
                        <ExamsPanel current={current} creating={!!search.new} onCreatingChange={setCreating} />
                      </TabsContent>
                    )}
                    <TabsContent value="points" className="min-w-0">
                      <ClassPoints current={current} />
                    </TabsContent>
                  </Tabs>
                </div>
              )
            }}
          </QueryState>
        )
      }
    </QueryState>
  )
}
