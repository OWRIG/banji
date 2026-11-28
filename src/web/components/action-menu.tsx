import { ChevronDownIcon } from "lucide-react"
import { DropdownMenu } from "radix-ui"
import { Button } from "@/web/components/ui/button"

export type ActionMenuItem = {
  label: string
  onSelect: () => void
  disabled?: boolean
}

/** 收纳次要操作的下拉菜单（导出、打印、删除等） */
export function ActionMenu({
  label = "更多",
  items,
  danger,
}: {
  label?: string
  items: ActionMenuItem[]
  danger?: ActionMenuItem
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button size="sm" variant="outline" className="gap-1">
          {label}
          <ChevronDownIcon className="size-3.5 text-muted-foreground" aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-36 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.label}
              disabled={item.disabled}
              onSelect={item.onSelect}
              className="flex cursor-pointer items-center rounded-sm px-2.5 py-2 text-sm outline-none select-none focus:bg-muted data-[disabled]:pointer-events-none data-[disabled]:opacity-50 md:py-1.5"
            >
              {item.label}
            </DropdownMenu.Item>
          ))}
          {danger && (
            <>
              <DropdownMenu.Separator className="my-1 h-px bg-border" />
              <DropdownMenu.Item
                disabled={danger.disabled}
                onSelect={danger.onSelect}
                className="flex cursor-pointer items-center rounded-sm px-2.5 py-2 text-sm text-destructive outline-none select-none focus:bg-destructive/10 focus:text-destructive data-[disabled]:pointer-events-none data-[disabled]:opacity-50 md:py-1.5"
              >
                {danger.label}
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
