"use client";

import { Check, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { LEGEND_CATEGORIES, type LegendCategory } from "./agenda-range";
import { CATEGORY_STYLE, HATCH_STYLE } from "./motif-meta";

type LegendProps = {
  active: LegendCategory | null;
  onChange: (category: LegendCategory | null) => void;
};

/**
 * The legend is the category filter (A03): one category at a time, a second click on the active
 * one or « Afficher tout » releases it (V-12). Colours match the cards; the pressed state shows a
 * check, a border, a tint and bold text (never colour alone), and the other buttons keep their full
 * contrast (they still switch the filter).
 */
export function Legend({ active, onChange }: LegendProps) {
  return (
    <div role="group" aria-label="Légende : filtrer les créneaux par catégorie" className="flex flex-wrap items-center gap-1.5">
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
              <span
                aria-hidden
                className={cn("size-3 rounded-[4px]", category === "indisponibilite" ? "border border-motif-indisponibilite bg-motif-indisponibilite-soft" : meta.swatch)}
                style={category === "indisponibilite" ? HATCH_STYLE : undefined}
              />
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
