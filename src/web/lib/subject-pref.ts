import { useCallback, useEffect, useState } from "react"

const GLOBAL_SUBJECT_KEY = "banji.preferredSubject"

function storageKey(scope?: string) {
  return scope ? `banji.subjectFilter.${scope}` : GLOBAL_SUBJECT_KEY
}

export function readPreferredSubject(scope?: string): string {
  try {
    if (scope) {
      const scoped = localStorage.getItem(storageKey(scope))
      if (scoped !== null) return scoped
    }
    return localStorage.getItem(GLOBAL_SUBJECT_KEY) ?? ""
  } catch {
    return ""
  }
}

export function writePreferredSubject(value: string, scope?: string) {
  try {
    localStorage.setItem(GLOBAL_SUBJECT_KEY, value)
    if (scope) localStorage.setItem(storageKey(scope), value)
  } catch {
    // 浏览器禁用本地存储时静默回退
  }
}

/** 记住老师上次选的学科筛选（仅浏览器偏好，不绑定职责）。空字符串表示「全部学科」。 */
export function useSubjectFilter(scope?: string) {
  const [subject, setSubjectState] = useState<string>(() => readPreferredSubject(scope))

  useEffect(() => {
    setSubjectState(readPreferredSubject(scope))
  }, [scope])

  const setSubject = useCallback(
    (next: string) => {
      setSubjectState(next)
      writePreferredSubject(next, scope)
    },
    [scope],
  )

  return [subject, setSubject] as const
}
