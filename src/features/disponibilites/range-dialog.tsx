"use client";

import { useRef, useState, type FormEvent } from "react";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { DAYS, DAY_END, DAY_START, STEP, hourLabel, rangeLabel, type Day } from "@/lib/availability";

/** A range of the week being edited: `id` stays the same while its hours change. Minutes since midnight. */
export type WeekRange = { id: number; day: Day; start: number; end: number };

/** What the dialog sets: a range of a day, or a shortcut (`label`) for the days to tick. */
export type DialogTarget = { start: number; end: number } & ({ day: Day; id: number | null } | { label: string });

const STARTS = Array.from({ length: (DAY_END - DAY_START) / STEP }, (_, i) => DAY_START + i * STEP);

type Errors = { start?: string; end?: string; days?: string };

/** Exact hours of a range, or a shortcut with its days: nothing changes before the confirmation. */
export function RangeDialog({
  target,
  week,
  onClose,
  onRange,
  onShortcut,
}: {
  target: DialogTarget;
  week: WeekRange[];
  onClose: () => void;
  onRange: (id: number | null, day: Day, start: number, end: number) => void;
  onShortcut: (days: Day[], start: number, end: number) => void;
}) {
  const [start, setStart] = useState(target.start);
  const [end, setEnd] = useState(target.end);
  const [days, setDays] = useState<Day[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const shortcut = "label" in target;

  function check(): Errors {
    const found: Errors = {};
    if (shortcut && days.length === 0) found.days = "Cochez au moins un jour.";
    if (end <= start) found.end = "La fin doit être après le début.";
    else if (!shortcut) {
      const clash = week.find((r) => r.day === target.day && r.id !== target.id && r.start < end && start < r.end);
      if (clash) {
        const label = rangeLabel(clash.start, clash.end);
        found.start = clash.start === start && clash.end === end ? `La plage ${label} existe déjà.` : `Cet horaire chevauche la plage ${label}.`;
      }
    }
    return found;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = check();
    setErrors(found);
    const first = found.days ? "jour" : found.start ? "debut" : found.end ? "fin" : null;
    if (first) return formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    if (shortcut) onShortcut(days, start, end);
    else onRange(target.id, target.day, start, end);
  }

  const title = shortcut ? target.label : `${target.id === null ? "Ajouter une plage" : "Modifier la plage"} · ${target.day}`;
  const select = (name: "debut" | "fin", value: number, options: number[], onChange: (value: number) => void) => (
    <Field label={name === "debut" ? "Début" : "Fin"} error={name === "debut" ? errors.start : errors.end}>
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          name={name}
          value={value}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          data-autofocus={!shortcut && name === "debut" ? "" : undefined}
          className={inputStyles}
          onChange={(event) => {
            onChange(Number(event.target.value));
            setErrors({});
          }}
        >
          {options.map((minutes) => (
            <option key={minutes} value={minutes}>
              {hourLabel(minutes)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={
        shortcut
          ? "Cochez les jours concernés et ajustez les horaires. Les autres jours ne changent pas."
          : "30 minutes au minimum, entre 7 h et 21 h."
      }
    >
      <form ref={formRef} onSubmit={submit} noValidate className="space-y-4">
        {shortcut && (
          <fieldset aria-describedby={errors.days ? "jours-erreur" : undefined}>
            <legend className="text-sm font-semibold text-ink">Jours à modifier</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {DAYS.map((day) => (
                <label
                  key={day}
                  className="inline-flex h-(--button-height) cursor-pointer items-center gap-2 rounded-xl border border-line-strong px-3 text-sm font-semibold text-ink hover:bg-subtle has-checked:border-brand has-checked:bg-brand-soft"
                >
                  <input
                    type="checkbox"
                    name="jour"
                    className="size-4 accent-brand"
                    checked={days.includes(day)}
                    onChange={(event) => {
                      setDays(DAYS.filter((d) => (d === day ? event.target.checked : days.includes(d))));
                      setErrors({});
                    }}
                  />
                  {day}
                </label>
              ))}
            </div>
            {errors.days && (
              <p id="jours-erreur" className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {errors.days}
              </p>
            )}
          </fieldset>
        )}

        <div className="grid grid-cols-2 items-start gap-3">
          {select("debut", start, STARTS, setStart)}
          {select("fin", end, STARTS.map((m) => m + STEP), setEnd)}
        </div>

        {shortcut && (
          <div aria-live="polite">
            {days.length > 0 && end > start && (
              <ul className="space-y-1 rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-sm text-ink-muted">
                {days.map((day) => {
                  const replaced = week.filter((r) => r.day === day).sort((a, b) => a.start - b.start);
                  return (
                    <li key={day}>
                      <span className="font-semibold text-ink">
                        {day} : {rangeLabel(start, end)}
                      </span>
                      {replaced.length > 0 && (
                        <span className="text-warning"> · remplace {replaced.map((r) => rangeLabel(r.start, r.end)).join(", ")}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit">{shortcut ? "Appliquer aux jours cochés" : target.id === null ? "Ajouter" : "Enregistrer"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
