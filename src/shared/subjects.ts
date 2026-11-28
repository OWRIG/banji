export const DEFAULT_SUBJECT = "英语"

export const schoolSubjects = [
  "语文",
  "数学",
  DEFAULT_SUBJECT,
  "物理",
  "化学",
  "生物",
  "道德与法治",
  "历史",
  "地理",
  "体育",
  "音乐",
  "美术",
  "信息科技",
  "劳动",
  "科学",
] as const

const aliases = new Map([
  ["语", "语文"],
  ["chinese", "语文"],
  ["数", "数学"],
  ["math", "数学"],
  ["mathematics", "数学"],
  ["英", DEFAULT_SUBJECT],
  ["english", DEFAULT_SUBJECT],
  ["道法", "道德与法治"],
  ["政治", "道德与法治"],
  ["体育与健康", "体育"],
  ["信息技术", "信息科技"],
])

export function normalizeSubject(value: string): string {
  const name = value.trim()
  return aliases.get(name.toLowerCase()) ?? name
}
