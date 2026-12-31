"use client";

// The 4 tabs of the lesson sheet (M11): big cards with a number, a title and a live subtitle
// (« Progression : 78 % », « 3 schémas enregistrés »). WAI-ARIA tabs: arrows, Home and End move
// between them and select (automatic activation), the panels are labelled by their tab. Two per row
// on a phone, the four on one row when the sheet is wide enough (container query).

import { useRef, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

export type SheetTabItem<T extends string> = { id: T; title: string; subtitle: string; icon: LucideIcon };

export const tabId = (prefix: string, id: string) => `${prefix}-onglet-${id}`;
export const panelId = (prefix: string, id: string) => `${prefix}-panneau-${id}`;

export function SheetTabs<T extends string>({
  items,
  active,
  onSelect,
  idPrefix,
  label,
}: {
  items: ReadonlyArray<SheetTabItem<T>>;
  active: T;
  onSelect: (id: T) => void;
  idPrefix: string;
  label: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = items.length - 1;
    const target =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? (index + 1) % items.length
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? (index - 1 + items.length) % items.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (target === null) return;
    event.preventDefault();
    onSelect(items[target].id);
    refs.current[target]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className="grid grid-cols-2 gap-2 @3xl:grid-cols-4">
      {items.map((item, index) => {
        const selected = item.id === active;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={tabId(idPrefix, item.id)}
            aria-selected={selected}
            aria-controls={panelId(idPrefix, item.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(item.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "flex min-h-16 items-center gap-3 rounded-2xl border p-3 text-left pc:py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
              selected ? "border-brand bg-brand text-on-brand shadow-sm" : "border-line bg-surface text-ink hover:bg-subtle",
            )}
          >
            <span
              aria-hidden
              className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl pc:size-8", selected ? "bg-on-brand/15" : "bg-subtle text-ink-muted")}
            >
              <Icon className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm leading-tight font-bold">
                {index + 1}. {item.title}
              </span>
              <span className={cn("mt-0.5 block text-xs leading-tight", selected ? "text-on-brand/85" : "text-ink-muted")}>{item.subtitle}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
