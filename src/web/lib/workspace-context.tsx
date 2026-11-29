import { createContext, useContext } from "react"

export type QuickPointsPreset = {
  classCode?: string
  studentIds?: number[]
  defaultDirection?: -1 | 1
}

export type NewCheckPreset = {
  classCode?: string
  subject?: string
}

export type StudentSheetTarget = {
  id: number
  name: string
}

export type WorkspaceContextValue = {
  openQuickPoints: (preset?: QuickPointsPreset) => void
  openCommandSearch: () => void
  openStudentSheet: (student: StudentSheetTarget | null) => void
  openNewCheck: (preset?: NewCheckPreset) => void
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export const WorkspaceProvider = WorkspaceContext.Provider

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error("useWorkspace must be used within WorkspaceProvider")
  return ctx
}
