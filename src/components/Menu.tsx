import { useState, type ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";
import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";

export type MenuItem = { label: string; onSelect: () => void; destructive?: boolean; icon?: LucideIcon } | "-";

export function WithMenu({
  items,
  ...props
}: { items: () => MenuItem[] } & ComponentProps<typeof ContextMenuTrigger>) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  return (
    <ContextMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setMounted(true);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) setMounted(false);
      }}
    >
      <ContextMenuTrigger {...props} />
      {mounted && (
        <ContextMenuPrimitive.Portal>
          <ContextMenuPrimitive.Backdrop className="fixed inset-0 z-40 bg-black/25 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        </ContextMenuPrimitive.Portal>
      )}
      {mounted && (
        <ContextMenuContent className="min-w-52">
          {items().map((it, i) =>
            it === "-" ? (
              <ContextMenuSeparator key={i} />
            ) : (
              <ContextMenuItem key={i} variant={it.destructive ? "destructive" : "default"} onClick={it.onSelect}>
                {it.icon && <it.icon />}
                {it.label}
              </ContextMenuItem>
            ),
          )}
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}
