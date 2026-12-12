"use client";

import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/cn";

const Collapsed = createContext(false);
type SidebarMode = "expanded" | "rail" | "hidden";

/** True while the sidebar is reduced to its icon rail or hidden. */
export const useSidebarCollapsed = () => useContext(Collapsed);

/** Desktop breakpoints for the sidebar, its matching opener, and the page offset. */
export type SidebarBreakpoint = { show: string; hide: string; toggle: string; pad: string; railPad?: string };
const FROM_LG: SidebarBreakpoint = { show: "lg:flex", hide: "lg:hidden", toggle: "lg:flex", pad: "lg:pl-64", railPad: "lg:pl-[4.5rem]" };

type SidebarFrameProps = {
  brand: ReactNode;
  nav: ReactNode;
  user: ReactNode;
  breakpoint?: SidebarBreakpoint;
  /** First click reduces the sidebar to icons; a second control can still hide it completely. */
  iconRail?: boolean;
  children: ReactNode;
};

/**
 * Desktop sidebar of every space (from `lg` by default). The gérant space can reduce it to an icon
 * rail, then hide it completely to give the page the full viewport width.
 */
export function SidebarFrame({ brand, nav, user, breakpoint = FROM_LG, iconRail = false, children }: SidebarFrameProps) {
  const [mode, setMode] = useState<SidebarMode>("expanded");
  const toggleRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const reduced = mode !== "expanded";
  const ToggleIcon = mode === "expanded" ? (iconRail ? PanelLeftClose : Menu) : PanelLeftOpen;
  const changeMode = (next: SidebarMode, focusRef: RefObject<HTMLButtonElement | null>) => {
    setMode(next);
    window.requestAnimationFrame(() => focusRef.current?.focus());
  };

  return (
    <Collapsed value={reduced}>
      <div data-sidebar-mode={mode} data-collapsed={reduced || undefined} className="group/sidebar">
        <aside
          id="primary-sidebar"
          className={cn(
            "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-sidebar-soft",
            mode === "hidden" ? breakpoint.hide : breakpoint.show,
            mode === "rail" ? "w-[4.5rem]" : "w-64",
          )}
        >
          <div className={cn("flex h-20 items-center gap-1.5 px-3.5", mode === "rail" && "justify-center px-2")}>
            <button
              ref={toggleRef}
              type="button"
              onClick={() => changeMode(mode === "expanded" ? (iconRail ? "rail" : "hidden") : "expanded", toggleRef)}
              aria-expanded={mode === "expanded"}
              aria-controls="primary-sidebar"
              aria-label={mode === "expanded" ? (iconRail ? "Réduire le menu latéral" : "Masquer le menu latéral") : "Afficher le menu complet"}
              title={mode === "expanded" ? (iconRail ? "Réduire le menu latéral" : "Masquer le menu latéral") : "Afficher le menu complet"}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-brand/10 hover:text-ink"
            >
              <ToggleIcon className="size-5" aria-hidden />
            </button>
            <div className="min-w-0 group-data-[collapsed]/sidebar:hidden">{brand}</div>
          </div>
          <nav aria-label="Navigation principale" className="group-data-[collapsed]/sidebar:px-2 flex-1 overflow-y-auto px-3 py-2">
            {nav}
          </nav>
          {mode === "rail" && (
            <div className="px-2 pb-2">
              <button
                type="button"
                onClick={() => changeMode("hidden", openerRef)}
                aria-expanded={true}
                aria-controls="primary-sidebar"
                aria-label="Masquer le menu et agrandir la page"
                title="Masquer le menu et agrandir la page"
                className="flex size-10 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-brand/10 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
              >
                <PanelLeftClose className="size-5" aria-hidden />
              </button>
            </div>
          )}
          <div className={cn("border-t border-line p-3", mode === "rail" && "flex justify-center p-2")}>
            {user}
          </div>
        </aside>
        <div className={mode === "expanded" ? breakpoint.pad : mode === "rail" ? breakpoint.railPad ?? "" : ""}>{children}</div>
        {mode === "hidden" && (
          <button
            ref={openerRef}
            type="button"
            onClick={() => changeMode("expanded", toggleRef)}
            aria-expanded={false}
            aria-controls="primary-sidebar"
            aria-label="Ouvrir le menu latéral"
            title="Ouvrir le menu latéral"
            className={cn(
              "fixed top-3 left-3 z-50 hidden size-11 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted shadow-card transition-colors hover:bg-brand/10 hover:text-ink print:hidden",
              breakpoint.toggle,
            )}
          >
            <Menu className="size-5" aria-hidden />
          </button>
        )}
      </div>
    </Collapsed>
  );
}
