import { ChevronDownIcon, EllipsisIcon } from "lucide-react"
import type { Ref } from "react"
import { Button } from "@/web/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/web/components/ui/dropdown-menu"

export type ActionMenuItem = {
  label: string
  onSelect: () => void
  disabled?: boolean
}

/** 页面工具栏用文字按钮，记录行内用省略号。 */
export function ActionMenu({
  label = "更多",
  items,
  danger,
  iconOnly = false,
  size = "sm",
  triggerRef,
}: {
  label?: string
  items: ActionMenuItem[]
  danger?: ActionMenuItem
  iconOnly?: boolean
  size?: "sm" | "default"
  triggerRef?: Ref<HTMLButtonElement>
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        {iconOnly ? (
          <Button
            ref={triggerRef}
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={label}
            className="max-md:size-9"
          >
            <EllipsisIcon aria-hidden />
          </Button>
        ) : (
          <Button ref={triggerRef} type="button" size={size} variant="outline">
            {label}
            <ChevronDownIcon data-icon="inline-end" aria-hidden />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) => (
          <DropdownMenuItem key={item.label} disabled={item.disabled} onSelect={item.onSelect}>
            {item.label}
          </DropdownMenuItem>
        ))}
        {danger && (
          <>
            {items.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem variant="destructive" disabled={danger.disabled} onSelect={danger.onSelect}>
              {danger.label}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
