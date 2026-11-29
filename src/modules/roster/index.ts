import { defineModule } from "@/server/core/module"
import { classes, groups, students } from "@/server/db/schema"
import {
  createClass,
  createStudent,
  importRoster,
  listClasses,
  listGroups,
  resolveStudentsOp,
  setStudentGroup,
  updateStudent,
} from "./ops"

// 「名册」核心模块：班级、学生、分组。其他模块都建立在它上面。

export const rosterModule = defineModule({
  id: "roster",
  title: "名册",
  description: "班级、学生、分组",
  core: true,
  ops: [
    listClasses,
    createClass,
    resolveStudentsOp,
    createStudent,
    updateStudent,
    listGroups,
    setStudentGroup,
    importRoster,
  ],
  tables: [classes, groups, students],
})
