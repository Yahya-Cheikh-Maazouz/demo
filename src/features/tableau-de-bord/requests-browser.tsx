"use client";

import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type RequestEntry = {
  /** Anchor of the kind (« annulations-terrain »), linked from « Alertes à traiter ». */
  id: string;
  title: string;
  icon: ReactNode;
  /** « 1 annulation terrain à traiter », the row of « Alertes à traiter »; null when nothing waits. */
  summary: string | null;
  /** What the card's own header said beyond the count (« Heures décomptées. »). */
  note: string | null;
  count: number;
  panel: ReactNode;
};

const idOf = (href: string | null | undefined) => href?.match(/^(?:\/gestion)?#(.+)$/)?.[1];

const NAV =
  "inline-flex min-h-10 items-center justify-center gap-1 rounded-md border border-line bg-surface text-xs font-semibold text-ink transition-[background-color,border-color,transform] duration-150 ease-out hover:border-brand/40 hover:bg-brand-soft active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-40 motion-reduce:transform-none";

/** Brings a newly shown panel into view when its top is off screen or low (phone: under the menu). */
function reveal(id: string) {
  requestAnimationFrame(() => {
    const panel = document.getElementById(id);
    if (!panel) return;
    const { top } = panel.getBoundingClientRect();
    if (top >= 0 && top <= window.innerHeight * 0.6) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
  });
}

/**
 * « Demandes à traiter » as a master-detail: the kinds on the left, those waiting first with their
 * summary and count, and the selected kind on the right under one header (title, summary,
 * « Précédente / Suivante »). When a decision empties the shown kind, the next one waiting comes up
 * by itself. Vertical tabs (arrows, Home, End). The « Alertes à traiter » rows (#anchor links)
 * select their kind and bring the section into view.
 */
export function RequestsBrowser({ entries, labelledBy }: { entries: RequestEntry[]; labelledBy: string }) {
  const ordered = [...entries.filter((entry) => entry.count > 0), ...entries.filter((entry) => entry.count === 0)];
  const [selected, setSelected] = useState(ordered[0].id);
  // Where the gliding selection sits; null until measured (the server render marks the row itself).
  const [mark, setMark] = useState<{ top: number; height: number } | null>(null);
  const [notice, setNotice] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const tabs = useRef(new Map<string, HTMLButtonElement>());
  const idsKey = ordered.map((entry) => entry.id).join(" ");

  useLayoutEffect(() => {
    const list = listRef.current;
    const tab = tabs.current.get(selected);
    if (!list || !tab) return;
    const place = () => setMark({ top: tab.offsetTop, height: tab.offsetHeight });
    place();
    const observer = new ResizeObserver(place);
    observer.observe(list);
    return () => observer.disconnect();
  }, [selected, idsKey]);

  // A decision refreshes the page with new counts: when the shown kind has nothing left, the next
  // kind waiting comes up by itself (its tab takes the focus the decided request's button had).
  const [seen, setSeen] = useState(entries);
  const [focusTo, setFocusTo] = useState<{ id: string } | null>(null);
  if (seen !== entries) {
    setSeen(entries);
    const before = seen.find((entry) => entry.id === selected)?.count ?? 0;
    const after = entries.find((entry) => entry.id === selected)?.count ?? 0;
    if (before > 0 && after === 0) {
      const next = entries.find((entry) => entry.count > 0);
      setNotice(next ? `Demandes traitées. Suivante : ${next.title}.` : "Tout est traité.");
      if (next) {
        setSelected(next.id);
        setFocusTo({ id: next.id });
      }
    }
  }
  useEffect(() => {
    if (focusTo) tabs.current.get(focusTo.id)?.focus({ preventScroll: true });
  }, [focusTo]);

  useEffect(() => {
    const ids = new Set(idsKey.split(" "));
    const show = (id: string) => {
      setSelected(id);
      rootRef.current?.scrollIntoView({ block: "start" });
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      const id = idOf(link?.getAttribute("href"));
      if (!id || !ids.has(id)) return;
      event.preventDefault();
      show(id);
    };
    const fromHash = () => {
      const id = idOf(window.location.hash);
      if (id && ids.has(id)) show(id);
    };
    fromHash();
    document.addEventListener("click", onClick, true);
    window.addEventListener("hashchange", fromHash);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("hashchange", fromHash);
    };
  }, [idsKey]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = ordered.findIndex((entry) => entry.id === selected);
    const moves: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: ordered.length - 1 };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const entry = ordered[(next + ordered.length) % ordered.length];
    setSelected(entry.id);
    tabs.current.get(entry.id)?.focus();
  };

  // « Précédente / Suivante »: the tab of the new kind takes the focus, as if chosen in the menu.
  const goTo = (id: string) => {
    setSelected(id);
    tabs.current.get(id)?.focus({ preventScroll: true });
    reveal(id);
  };

  return (
    <div ref={rootRef} className="grid flex-1 scroll-mt-28 lg:scroll-mt-16 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <p role="status" className="sr-only">
        {notice}
      </p>
      <div
        ref={listRef}
        role="tablist"
        aria-orientation="vertical"
        aria-labelledby={labelledBy}
        onKeyDown={onKeyDown}
        className="relative flex flex-col border-b border-line bg-subtle/40 lg:rounded-bl-[11px] lg:border-r lg:border-b-0"
      >
        {/* The one selection: it glides to the chosen row and, on wide screens, covers the divider so the row opens into the detail. */}
        {mark && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 bg-surface shadow-[0_1px_2px_rgb(17_33_30/0.06)] transition-[transform,height] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-brand motion-reduce:transition-none lg:-right-px"
            style={{ transform: `translateY(${mark.top}px)`, height: mark.height }}
          />
        )}
        {ordered.map((entry) => {
          const active = entry.id === selected;
          return (
            <button
              key={entry.id}
              ref={(node) => {
                if (node) tabs.current.set(entry.id, node);
                else tabs.current.delete(entry.id);
              }}
              type="button"
              role="tab"
              id={`${entry.id}-onglet`}
              aria-selected={active}
              aria-controls={entry.id}
              tabIndex={active ? 0 : -1}
              onClick={() => {
                setSelected(entry.id);
                reveal(entry.id);
              }}
              className={cn(
                "group/tab relative flex min-h-12 items-start gap-2.5 border-b border-line/60 px-3 py-2 text-left transition-colors duration-150 ease-out last:border-b-0 focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand",
                !active && "hover:bg-surface/60 active:bg-surface/80",
                active && !mark && "bg-surface lg:-mr-px",
              )}
            >
              {active && !mark && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-brand" />}
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border transition-colors duration-150 ease-out",
                  active ? "border-brand bg-brand text-on-brand shadow-sm" : "border-line bg-surface text-ink-muted group-hover/tab:text-ink",
                )}
              >
                {entry.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block leading-5 font-semibold text-balance", entry.count > 0 || active ? "text-ink" : "text-ink-muted")}>{entry.title}</span>
                <span className="block text-xs leading-4 text-pretty text-ink-muted">{entry.summary ?? "Rien en attente"}</span>
              </span>
              {entry.count > 0 ? (
                // Keyed by the count: a new figure pops in, so a decision is seen to land.
                <span
                  key={entry.count}
                  aria-hidden
                  className="mt-0.5 min-w-5 rounded-full bg-warning-soft px-1.5 text-center text-xs leading-5 font-bold text-warning tabular-nums transition-[scale,opacity] duration-200 ease-out starting:scale-50 starting:opacity-0 motion-reduce:transition-none"
                >
                  {entry.count}
                </span>
              ) : (
                <Check aria-hidden className="mt-1 size-4 shrink-0 text-success" />
              )}
            </button>
          );
        })}
      </div>
      {ordered.map((entry, index) => {
        const previous = ordered[index - 1];
        const next = ordered[index + 1];
        return (
          <div
            key={entry.id}
            id={entry.id}
            role="tabpanel"
            aria-labelledby={`${entry.id}-onglet`}
            hidden={entry.id !== selected}
            tabIndex={0}
            // Enter: a short fade and rise, so the eye sees the detail change without losing its place.
            className="min-w-0 scroll-mt-20 p-2 text-sm outline-none transition-[opacity,translate,filter] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand starting:translate-y-1 starting:opacity-0 starting:blur-[2px] motion-reduce:transition-none lg:scroll-mt-6 lg:p-3"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-2">
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand text-on-brand shadow-sm *:size-4">
                {entry.icon}
              </span>
              <div className="min-w-0 flex-1 basis-48">
                <h3 className="text-base leading-tight font-semibold tracking-[-0.01em] text-balance text-ink">{entry.title}</h3>
                <p className="mt-0.5 text-xs text-pretty text-ink-muted">
                  {entry.summary ?? "Rien en attente"}
                  {entry.note && ` · ${entry.note}`}
                </p>
              </div>
              {ordered.length > 1 && (
                <nav aria-label="Autres demandes" className="flex shrink-0 items-center gap-1">
                  <span className="px-1 text-xs font-medium text-ink-muted tabular-nums">
                    {index + 1} / {ordered.length}
                  </span>
                  <button
                    type="button"
                    disabled={!previous}
                    onClick={() => previous && goTo(previous.id)}
                    aria-label={previous ? `Précédente : ${previous.title}` : "Précédente"}
                    className={cn(NAV, "size-10")}
                  >
                    <ChevronLeft aria-hidden className="size-4" />
                  </button>
                  <button type="button" disabled={!next} onClick={() => next && goTo(next.id)} className={cn(NAV, "pr-2 pl-3")}>
                    Suivante
                    {next && <span className="sr-only"> : {next.title}</span>}
                    <ChevronRight aria-hidden className="size-4" />
                  </button>
                </nav>
              )}
            </div>
            {/* The kind's own card without its header: the one above says it all. */}
            <div className="*:rounded-lg! *:shadow-none! [&_[data-card-header]]:hidden">{entry.panel}</div>
          </div>
        );
      })}
    </div>
  );
}
