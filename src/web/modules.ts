import type { ComponentType } from "react"
import { checksWeb } from "@/modules/checks/web"
import { examsWeb } from "@/modules/exams/web"
import { notesWeb } from "@/modules/notes/web"
import { pointsWeb } from "@/modules/points/web"
import { seatsWeb } from "@/modules/seats/web"
import type { OpData } from "@/server/registry"

// 网页端的模块登记表：和 src/server/registry.ts 的 modules 一一对应（没有网页内容的模块可以不写）。
// 每个模块在自己的 web.tsx 里声明学生档案卡片。页面文件仍放在 src/web/routes/ 下。

export type WebModule = {
  id: string
  /** 学生档案里的卡片：数据来自 students.profile 的 sections[模块 id] */
  ProfileCard?: ComponentType<{ profile: OpData<"students.profile">; compact?: boolean }>
  ClassTab?: ComponentType<{ classCode: string }>
}

export const webModules: WebModule[] = [examsWeb, checksWeb, pointsWeb, notesWeb, seatsWeb]
