import type { OpData } from "@/server/registry"
import { useOp } from "./ops"

const KEY = "banji.currentClass"

export type ClassSummary = OpData<"classes.list">[number]

export function useClasses() {
  return useOp("classes.list", {})
}

export function rememberClass(code: string) {
  localStorage.setItem(KEY, code)
}

export function rememberedClass() {
  return localStorage.getItem(KEY)
}
