import { createFileRoute, Link } from "@tanstack/react-router"
import { PageHeader, QueryState } from "@/web/components/common"
import { StudentDetails, StudentPointQuickAdd, StudentProfileSections } from "@/web/components/student-profile"
import { Button } from "@/web/components/ui/button"
import { useOp } from "@/web/lib/ops"

export const Route = createFileRoute("/students/$id")({ component: StudentPage })

// 学生档案：基本信息 + 各功能模块的卡片（在模块的 web.tsx 里声明 ProfileCard）
function StudentPage() {
  const { id } = Route.useParams()
  const profile = useOp("students.profile", { student: Number(id) })

  return (
    <QueryState query={profile}>
      {(p) => (
        <div className="space-y-6">
          <div>
            <Link
              to="/students"
              className="no-print mb-1.5 inline-flex items-center text-xs text-muted-foreground hover:text-foreground hover:underline"
            >
              ← 学生档案
            </Link>
            <PageHeader
              title={p.student.name}
              subtitle={<StudentDetails student={p.student} />}
              actions={
                <>
                  <StudentPointQuickAdd student={p.student} />
                  <Button size="sm" variant="outline" onClick={() => window.print()}>
                    打印档案
                  </Button>
                </>
              }
            />
          </div>
          <StudentProfileSections profile={p} />
        </div>
      )}
    </QueryState>
  )
}
