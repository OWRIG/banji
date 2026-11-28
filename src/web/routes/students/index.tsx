import { createFileRoute } from "@tanstack/react-router"
import { PageHeader } from "@/web/components/common"
import { StudentRoster } from "@/web/components/student-roster"

export const Route = createFileRoute("/students/")({ component: StudentsPage })

function StudentsPage() {
  return (
    <>
      <PageHeader title="学生" subtitle="跨班搜索姓名或学号，点姓名查看档案。" />
      <StudentRoster />
    </>
  )
}
