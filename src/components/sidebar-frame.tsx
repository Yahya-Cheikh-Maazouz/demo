"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Menu } from "lucide-react";
import { cn } from "@/lib/cn";

const Collapsed = createContext(false);

/** The desktop sidebar is reduced to its icons: its links then show their label as a tooltip. */
export const useSidebarCollapsed = () => useContext(Collapsed);

/** When the sidebar shows, and the page's left padding beside it, open and reduced (literal classes for Tailwind). */
export type SidebarBreakpoint = { show: string; pad: string; padCollapsed: string };
const FROM_LG: SidebarBreakpoint = { show: "lg:flex", pad: "lg:pl-64", padCollapsed: "lg:pl-18" };

type SidebarFrameProps = { brand: ReactNode; nav: ReactNode; user: ReactNode; breakpoint?: SidebarBreakpoint; children: ReactNode };

/**
 * Desktop sidebar of every space (from `lg` by default) and the page beside it. « ☰ » reduces the sidebar to a rail of icons
 * and the page takes the freed width (client's review). Not remembered across reloads: a stored
 * choice would make the page jump on its first paint. `data-collapsed` lets the server-rendered
 * parts (navigation labels, user block) hide their text.
 */
export function SidebarFrame({ brand, nav, user, breakpoint = FROM_LG, children }: SidebarFrameProps) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <Collapsed value={collapsed}>
      <div data-collapsed={collapsed || undefined} className="group/sidebar">
        <aside className={cn("fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-sidebar-soft", breakpoint.show, collapsed ? "w-18" : "w-64")}>
          <div className="flex h-20 items-center gap-1.5 px-3.5">
            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              aria-expanded={!collapsed}
              aria-label="Menu latéral"
              title={collapsed ? "Déployer le menu" : "Réduire le menu"}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-brand/10 hover:text-ink"
            >
              <Menu className="size-5" aria-hidden />
            </button>
            <div className={cn("min-w-0", collapsed && "hidden")}>{brand}</div>
          </div>
          <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-3 py-2">
            {nav}
          </nav>
          <div className="border-t border-line p-3">{user}</div>
        </aside>
        <div className={collapsed ? breakpoint.padCollapsed : breakpoint.pad}>{children}</div>
      </div>
    </Collapsed>
  );
}
