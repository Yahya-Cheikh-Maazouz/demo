"use client";

import { createContext, useContext, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/cn";

const Collapsed = createContext(false);
type SidebarMode = "expanded" | "rail" | "hidden";

/** True while the sidebar is reduced to its icon rail or hidden. */
export const useSidebarCollapsed = () => useContext(Collapsed);

/** Desktop breakpoints for the sidebar, its matching opener, and the page offset. */
export type SidebarBreakpoint = { show: string; hide: string; toggle: string; pad: string; railPad?: string };
const FROM_LG: SidebarBreakpoint = { show: "lg:flex", hide: "lg:hidden", toggle: "lg:flex", pad: "lg:pl-64", railPad: "lg:pl-[4.5rem]" };

// 1024–1279 px: the open sidebar would leave too little room for the tables and the planning.
const NARROW_DESKTOP = "(min-width: 64rem) and (max-width: 79.99rem)";
const onNarrowChange = (notify: () => void) => {
  const query = window.matchMedia(NARROW_DESKTOP);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};

type SidebarFrameProps = {
  brand: ReactNode;
  nav: ReactNode;
  user: ReactNode;
  breakpoint?: SidebarBreakpoint;
  /** First click reduces the sidebar to icons; a second control can still hide it completely. */
  iconRail?: boolean;
  /** Reserves the opener's space for roles without a desktop header when the sidebar is hidden. */
  hiddenContentPad?: string;
  children: ReactNode;
};

/**
 * Desktop sidebar of every space (from `lg` by default). Account spaces can reduce it to an icon
 * rail, then hide it completely to give the page the full viewport width.
 */
export function SidebarFrame({ brand, nav, user, breakpoint = FROM_LG, iconRail = false, hiddenContentPad, children }: SidebarFrameProps) {
  const narrow = useSyncExternalStore(onNarrowChange, () => window.matchMedia(NARROW_DESKTOP).matches, () => false);
  const [chosen, setMode] = useState<SidebarMode | null>(null);
  const mode = chosen ?? (iconRail && narrow ? "rail" : "expanded");
  const toggleRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const reduced = mode !== "expanded";
  const ToggleIcon = mode === "hidden" ? PanelLeftOpen : mode === "rail" ? PanelLeftClose : iconRail ? PanelLeftClose : Menu;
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
          <div className={cn("flex h-14 shrink-0 items-center gap-1.5 px-3.5", mode === "rail" && "justify-center px-2")}>
            <button
              ref={toggleRef}
              type="button"
              onClick={() => {
                if (mode === "expanded") changeMode(iconRail ? "rail" : "hidden", toggleRef);
                else if (mode === "rail") changeMode("hidden", openerRef);
              }}
              aria-expanded={mode === "expanded"}
              aria-controls="primary-sidebar"
              aria-label={mode === "expanded" ? (iconRail ? "Réduire le menu latéral" : "Masquer le menu latéral") : "Masquer le menu et agrandir la page"}
              title={mode === "expanded" ? (iconRail ? "Réduire le menu latéral" : "Masquer le menu latéral") : "Masquer le menu et agrandir la page"}
              className="flex size-(--button-height) shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-brand/10 hover:text-ink"
            >
              <ToggleIcon className="size-5" aria-hidden />
            </button>
            <div className="min-w-0 group-data-[collapsed]/sidebar:hidden">{brand}</div>
          </div>
          {/* Keyed: a streamed nav would hydrate reduced over its expanded HTML and keep the labels in sight. */}
          <nav key={String(reduced)} aria-label="Navigation principale" className="group-data-[collapsed]/sidebar:px-2 flex min-h-0 flex-1 flex-col overflow-hidden px-3 py-2">
            {nav}
          </nav>
          <div className={cn("border-t border-line p-3", mode === "rail" && "flex justify-center p-2")}>
            {user}
          </div>
        </aside>
        <div
          className={cn(
            mode === "expanded" ? breakpoint.pad : mode === "rail" ? breakpoint.railPad ?? "" : "",
            mode === "hidden" && hiddenContentPad,
          )}
        >
          {children}
        </div>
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
              "fixed top-3 left-3 z-50 hidden size-(--button-height) items-center justify-center rounded-xl border border-line bg-surface text-ink-muted shadow-card transition-colors hover:bg-brand/10 hover:text-ink print:hidden",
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
