import { createFileRoute, Navigate } from "@tanstack/react-router"
import { QueryState } from "@/web/components/common"
import { useOp } from "@/web/lib/ops"

export const Route = createFileRoute("/students/$id")({ component: StudentRedirectPage })

function StudentRedirectPage() {
  const { id } = Route.useParams()
  const profile = useOp("students.profile", { student: Number(id) })

  return (
    <div className="p-6">
      <QueryState query={profile}>
        {(p) => (
          <Navigate
            to="/classes/$code"
            params={{ code: p.student.classCode }}
            search={{ tab: "roster", student: p.student.id }}
            replace
          />
        )}
      </QueryState>
    </div>
  )
}
