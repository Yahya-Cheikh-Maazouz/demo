"use client";

import { useId } from "react";
import { CircleAlert, CircleCheck, Repeat, TriangleAlert } from "lucide-react";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import { ISO_WEEKDAY_LABELS } from "@/lib/planning-motifs";
import type { DraftOccurrence } from "@/lib/types";
import { shortDay } from "./availability";

/** « Durée du rythme »: 2 to 12 weeks (P5; the prototype's 2 · 4 · 6 · 8 left out a series of 3 weeks, V13). */
export const SERIES_WEEKS: readonly number[] = Array.from({ length: 11 }, (_, i) => i + 2);

const WEEKDAY_CHIPS: Array<{ day: number; short: string }> = [
  { day: 1, short: "Lun." },
  { day: 2, short: "Mar." },
  { day: 3, short: "Mer." },
  { day: 4, short: "Jeu." },
  { day: 5, short: "Ven." },
  { day: 6, short: "Sam." },
  { day: 7, short: "Dim." },
];

type SeriesFieldsProps = {
  repeat: boolean;
  weekdays: number[];
  weeks: number;
  onRepeatChange: (repeat: boolean) => void;
  onToggleWeekday: (day: number) => void;
  onWeeksChange: (weeks: number) => void;
  /** The planned occurrences with their own findings (last check), null while unknown. */
  occurrences: DraftOccurrence[] | null;
  error?: string;
};

/**
 * « Répéter cette séance chaque semaine » (R06, creation only): weekdays as toggle chips, « Durée du
 * rythme », and the planned occurrences, each with its check. A blocked occurrence is named by its
 * date and reason; the series is saved atomically.
 */
export function SeriesFields({ repeat, weekdays, weeks, onRepeatChange, onToggleWeekday, onWeeksChange, occurrences, error }: SeriesFieldsProps) {
  const blocked = occurrences?.filter((o) => o.issues.some((i) => i.blocking)).length ?? 0;
  const ids = { weekdays: useId(), weeks: useId() };
  const errorId = `${ids.weekdays}-error`;
  return (
    <div className={cn("rounded-2xl border p-3.5", repeat ? "border-brand/30 bg-brand-soft/40" : "border-line bg-surface")}>
      <label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm font-semibold text-ink">
        <input
          type="checkbox"
          checked={repeat}
          onChange={(event) => onRepeatChange(event.target.checked)}
          className="size-5 shrink-0 accent-brand"
        />
        <Repeat className="size-4 shrink-0 text-ink-subtle" aria-hidden />
        Répéter cette séance chaque semaine
      </label>

      {repeat && (
        <div className="mt-3 space-y-3 pl-8">
          {/* The group carries the error (toggle buttons cannot): useFocusAfterError lands on its first chip. */}
          <fieldset aria-describedby={error ? errorId : undefined} data-invalid={error ? true : undefined}>
            <legend className="text-sm font-semibold text-ink">Jours de la semaine</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {WEEKDAY_CHIPS.map(({ day, short }) => {
                const on = weekdays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    aria-label={ISO_WEEKDAY_LABELS[day]}
                    title={ISO_WEEKDAY_LABELS[day]}
                    onClick={() => onToggleWeekday(day)}
                    className={cn(
                      "inline-flex h-10 min-w-12 items-center justify-center rounded-full border px-3 text-sm font-semibold transition-colors",
                      on ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface text-ink-muted hover:bg-subtle hover:text-ink",
                    )}
                  >
                    {short}
                  </button>
                );
              })}
            </div>
            {error && (
              <p id={errorId} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {error}
              </p>
            )}
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor={ids.weeks} className="text-sm font-semibold text-ink">
              Durée du rythme
            </label>
            <select
              id={ids.weeks}
              className={cn(inputStyles, "h-10 w-auto")}
              value={weeks}
              onChange={(event) => onWeeksChange(Number(event.target.value))}
            >
              {SERIES_WEEKS.map((n) => (
                <option key={n} value={n}>
                  {n} semaines
                </option>
              ))}
              {!SERIES_WEEKS.includes(weeks) && <option value={weeks}>{weeks} semaine{weeks > 1 ? "s" : ""}</option>}
            </select>
          </div>

          {occurrences && occurrences.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-ink">
                {occurrences.length} séance{occurrences.length > 1 ? "s" : ""} prévue{occurrences.length > 1 ? "s" : ""}
                {blocked > 0 && (
                  <span className="font-medium text-danger">
                    {" "}
                    · {blocked} bloquée{blocked > 1 ? "s" : ""}. La série ne peut pas être enregistrée tant qu&apos;une séance reste bloquée.
                  </span>
                )}
              </p>
              <ol className="mt-1.5 max-h-48 space-y-1 overflow-y-auto rounded-xl border border-line bg-surface p-2 text-sm">
                {occurrences.map((occurrence) => {
                  const blocking = occurrence.issues.filter((i) => i.blocking);
                  const warnings = occurrence.issues.filter((i) => !i.blocking);
                  const tone = blocking.length > 0 ? "danger" : warnings.length > 0 ? "warning" : "success";
                  const Icon = tone === "danger" ? CircleAlert : tone === "warning" ? TriangleAlert : CircleCheck;
                  return (
                    <li key={occurrence.start} className="flex items-start gap-2 rounded-lg px-1.5 py-1">
                      <Icon
                        className={cn("mt-0.5 size-4 shrink-0", tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-success")}
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="font-semibold text-ink tabular-nums">
                          {shortDay(occurrence.date)} · {formatTime(occurrence.start)}–{formatTime(occurrence.end)}
                        </span>
                        <span className={cn("block", tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-ink-muted")}>
                          {blocking.length > 0
                            ? `Bloquée : ${blocking.map((i) => i.message).join(" ")}`
                            : warnings.length > 0
                              ? `À vérifier : ${warnings.map((i) => i.message).join(" ")}`
                              : "Libre"}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
