import { createFileRoute, Link, Navigate } from "@tanstack/react-router"
import { Empty, QueryState } from "@/web/components/common"
import { Button } from "@/web/components/ui/button"
import { rememberedClass, useClasses } from "@/web/lib/class"

export const Route = createFileRoute("/students/")({ component: StudentsRedirectPage })

function StudentsRedirectPage() {
  const classes = useClasses()
  return (
    <div className="p-6">
      <QueryState query={classes}>
        {(rows) => {
          const target = rows.find((c) => c.code === rememberedClass()) ?? rows[0]
          if (target) {
            return <Navigate to="/classes/$code" params={{ code: target.code }} search={{ tab: "roster" }} replace />
          }
          return (
            <Empty
              action={
                <Button asChild size="sm">
                  <Link to="/settings" hash="import-roster">
                    导入名册
                  </Link>
                </Button>
              }
            >
              还没有班级和学生，先导入名册吧。
            </Empty>
          )
        }}
      </QueryState>
    </div>
  )
}
