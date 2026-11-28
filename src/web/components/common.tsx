import type { UseQueryResult } from "@tanstack/react-query"
import { cn } from "cn"
import { SearchIcon, XIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Button } from "@/web/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/web/components/ui/card"
import { EmptyContent, EmptyDescription, EmptyHeader, Empty as EmptyRoot } from "@/web/components/ui/empty"
import { Input } from "@/web/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/web/components/ui/select"
import { Skeleton } from "@/web/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/web/components/ui/toggle-group"
import { useCurrentClass } from "@/web/lib/class"

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="wrap-anywhere text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
    </div>
  )
}

export function SectionCard({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {actions && <CardAction className="no-print">{actions}</CardAction>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export function StudentSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative w-48 max-w-full">
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        aria-label="搜索姓名或学号"
        placeholder="搜索姓名/学号"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="pr-9 pl-8 max-md:h-10 [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="清空搜索"
          onClick={() => onChange("")}
          className="absolute inset-y-0 right-0 h-full"
        >
          <XIcon aria-hidden />
        </Button>
      )}
    </div>
  )
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <EmptyRoot className="border py-8 md:p-8">
      <EmptyHeader>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent className="no-print">{action}</EmptyContent>}
    </EmptyRoot>
  )
}

/** 列表三种状态：加载中、出错、有数据 */
export function QueryState<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.isLoading)
    return (
      <div role="status" className="space-y-2">
        <span className="sr-only">加载中…</span>
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-3/4" />
      </div>
    )
  if (query.isError)
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        加载失败：{query.error.message}
      </p>
    )
  if (query.data === undefined) return null
  return <>{children(query.data)}</>
}

export function ChoiceGroup<V extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: V
  options: readonly { value: V; label: ReactNode }[]
  onChange: (value: V) => void
  className?: string
}) {
  return (
    <div className={cn("max-w-full overflow-x-auto p-1 -m-1", className)}>
      <ToggleGroup
        type="single"
        aria-label={label}
        value={value}
        variant="outline"
        spacing={0}
        onValueChange={(v) => {
          const option = options.find((option) => option.value === v)
          if (option) onChange(option.value)
        }}
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            className="whitespace-nowrap px-3 max-md:min-h-10 data-on:bg-accent data-on:text-accent-foreground"
          >
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

const directions = [
  { value: "deduct", label: "扣分" },
  { value: "add", label: "加分" },
] as const

export function PointDirection({ value, onChange }: { value: -1 | 1; onChange: (value: -1 | 1) => void }) {
  return (
    <ChoiceGroup
      label="记分方式"
      value={value < 0 ? "deduct" : "add"}
      options={directions}
      onChange={(next) => onChange(next === "deduct" ? -1 : 1)}
    />
  )
}

/** 班级切换：所有按班查看的页面共用，选择会被记住 */
export function ClassTabs({
  allowAll,
  value,
  onChange,
}: {
  allowAll?: boolean
  value?: string | null
  onChange?: (code: string | null) => void
}) {
  const { classes, current, setCode } = useCurrentClass()
  const selected = value !== undefined ? value : (current?.code ?? null)
  const pick = (code: string | null) => {
    if (code) setCode(code)
    onChange?.(code)
  }
  if (classes.length < 2 && !allowAll) return null
  return (
    <div className="no-print mb-4">
      <ChoiceGroup
        label="班级"
        value={selected ?? NONE}
        options={[
          ...(allowAll ? [{ value: NONE, label: "全部" }] : []),
          ...classes.map((c) => ({ value: c.code, label: c.name })),
        ]}
        onChange={(code) => pick(code === NONE ? null : code)}
      />
    </div>
  )
}

export function Stat({ label, value, warning }: { label: string; value: ReactNode; warning?: boolean }) {
  return (
    <Card size="sm" className="gap-1">
      <CardHeader>
        <CardDescription className="text-xs whitespace-nowrap">{label}</CardDescription>
      </CardHeader>
      <CardContent className={cn("text-lg font-semibold tracking-tight tabular-nums", warning && "text-warning")}>
        {value}
      </CardContent>
    </Card>
  )
}

/** 积分显示：+3 / -1 / 0 */
export function Delta({ n, className }: { n: number; className?: string }) {
  return (
    <span className={cn("tabular-nums", n > 0 && "text-success", n < 0 && "text-destructive", className)}>
      {n > 0 ? `+${n}` : n}
    </span>
  )
}

// Radix Select 不允许空字符串作为选项值，"不限/默认"这类选项用这个占位值代替
const NONE = "__none__"

/**
 * 下拉选择（统一样式，替代原生 select）。
 * options 的 value 可以是空字符串，表示"全部/默认"。
 */
export function Picker({
  value,
  onChange,
  options,
  label,
  className,
  id,
}: {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  label: string
  className?: string
  id?: string
}) {
  return (
    <Select value={value === "" ? NONE : value} onValueChange={(v) => onChange(v === NONE ? "" : v)}>
      <SelectTrigger id={id} aria-label={label} className={cn("max-w-full max-md:min-h-10", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {options.map((o) => (
          <SelectItem key={o.value || NONE} value={o.value || NONE}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
