import { Link, Navigate } from "@tanstack/react-router"
import { Empty, QueryState } from "@/web/components/common"
import { Button } from "@/web/components/ui/button"
import { rememberedClass, useClasses } from "@/web/lib/class"

export function LegacyClassPage({
  tab,
  code,
  creating,
  pending,
}: {
  tab: "checks" | "exams" | "points"
  code?: string
  creating?: boolean
  pending?: boolean
}) {
  const classes = useClasses()
  return (
    <QueryState query={classes}>
      {(rows) => {
        const target = code
          ? rows.find((c) => c.code === code)
          : (rows.find((c) => c.code === rememberedClass()) ?? rows[0])
        return target ? (
          <Navigate
            to="/classes/$code"
            params={{ code: target.code }}
            search={{ tab, view: pending ? "pending" : undefined, new: creating }}
            replace
          />
        ) : (
          <Empty
            action={
              <Button asChild size="sm">
                <Link to="/settings" hash="import-roster" hashScrollIntoView>
                  管理名册
                </Link>
              </Button>
            }
          >
            {code ? `找不到班级「${code}」。` : "先导入班级和学生名册。"}
          </Empty>
        )
      }}
    </QueryState>
  )
}
