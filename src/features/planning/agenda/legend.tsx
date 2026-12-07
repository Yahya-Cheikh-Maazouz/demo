"use client";

import { Check, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { LEGEND_CATEGORIES, type LegendCategory } from "./agenda-range";
import { CATEGORY_STYLE } from "./motif-meta";

type LegendProps = {
  active: LegendCategory | null;
  onChange: (category: LegendCategory | null) => void;
};

/**
 * The legend is the category filter (A03): one category at a time, a second click on the active
 * one or « Afficher tout » releases it (V-12). Each category shows the pictogram and colour of its
 * cards; the pressed state shows a check, a border, a tint and bold text (never colour alone), and
 * the other buttons keep their full contrast (they still switch the filter).
 */
export function Legend({ active, onChange }: LegendProps) {
  return (
    // From lg it stays pinned over the grid while the page scrolls, on one line (scrolls sideways if
    // needed): the days' header is pinned right under it, at its fixed height (lg:top-13 in time-grid).
    <div
      role="group"
      aria-label="Légende : filtrer les créneaux par catégorie"
      className="flex flex-wrap items-center gap-1.5 lg:sticky lg:top-0 lg:z-30 lg:-mx-1 lg:h-13 lg:flex-nowrap lg:overflow-x-auto lg:bg-canvas lg:px-1"
    >
      {LEGEND_CATEGORIES.map((category) => {
        const meta = CATEGORY_STYLE[category];
        const pressed = active === category;
        return (
          <button
            key={category}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(pressed ? null : category)}
            title={pressed ? "Cliquer à nouveau pour tout afficher" : `N'afficher que : ${meta.label}`}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
              pressed
                ? cn("font-bold text-ink ring-2", meta.pressed)
                : "border-transparent text-ink-muted hover:border-line hover:bg-surface hover:text-ink",
            )}
          >
            {pressed ? (
              <Check className={cn("size-3.5", meta.text)} aria-hidden strokeWidth={3} />
            ) : (
              <meta.icon className={cn("size-4 shrink-0", meta.text)} aria-hidden strokeWidth={2.25} />
            )}
            {meta.label}
          </button>
        );
      })}
      {active && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-xs font-bold text-brand underline-offset-2 hover:bg-brand-soft hover:underline"
        >
          <X className="size-3.5" aria-hidden strokeWidth={2.75} />
          Afficher tout
        </button>
      )}
    </div>
  );
}
