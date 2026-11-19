"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CalendarSearch, CarFront, Search, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { dayKey, formatDateLong, formatTimeRange } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import type { FreeSlot, Instructor, Vehicle } from "@/lib/types";
import { findFreeSlotsAction } from "./actions";
import { INITIAL_SLOT_FINDER_STATE } from "./agenda-state";
import type { StudentChoice } from "./lesson-form";

/** Slots shown before "Afficher plus". */
const PAGE_SIZE = 20;

const DURATIONS = [
  { value: "1", label: "1 h" },
  { value: "1.5", label: "1 h 30" },
  { value: "2", label: "2 h" },
];
const MOMENTS = [
  { value: "tous", label: "Toute la journée" },
  { value: "matin", label: "Matin" },
  { value: "apres-midi", label: "Après-midi" },
  { value: "soir", label: "Soir" },
];

type Criteria = {
  moniteur: string;
  du: string;
  au: string;
  duree: string;
  vehicule: string;
  moment: string;
  eleve: string;
};

type SlotFinderProps = {
  open: boolean;
  onClose: () => void;
  todayKey: string;
  /** Instructor selected in the planning, preselected here. */
  instructorId?: string;
  instructors: Instructor[];
  vehicles: Vehicle[];
  /** Empty without "eleves.voir": no student criterion. */
  students: StudentChoice[];
  /** "Réserver" only with the right to create lessons. */
  canBook: boolean;
  onBook: (slot: FreeSlot, studentId: string | null) => void;
  /** Set after a lesson booked from here was saved: the search runs again and says so. */
  notice: { id: number; message: string } | null;
};

/**
 * "Trouver un créneau" (client feedback of 10 Nov 2026): free slots of the instructors for a
 * period, a duration, a gearbox or vehicle and a moment of the day, each with "Réserver", in a side
 * panel so the planning stays in view. The API applies the planning's own conflict rules.
 */
export function SlotFinder({
  open,
  onClose,
  todayKey,
  instructorId,
  instructors,
  vehicles,
  students,
  canBook,
  onBook,
  notice,
}: SlotFinderProps) {
  const [state, formAction] = useActionState(findFreeSlotsAction, INITIAL_SLOT_FINDER_STATE);
  const [criteria, setCriteria] = useState<Criteria>({
    moniteur: instructorId ?? "tous",
    du: todayKey,
    au: addDays(todayKey, 6),
    duree: "2",
    vehicule: "tous",
    moment: "tous",
    eleve: "",
  });
  const [shown, setShown] = useState(PAGE_SIZE);
  // A new result goes back to the first page (adjusted during render, not in an effect).
  const [pagedState, setPagedState] = useState(state);
  if (pagedState !== state) {
    setPagedState(state);
    if (state.status === "success") setShown(PAGE_SIZE);
  }
  const formRef = useRef<HTMLFormElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const lastSearch = useRef<FormData | null>(null);
  const set = (name: keyof Criteria) => (value: string) => setCriteria((previous) => ({ ...previous, [name]: value }));
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const result = state.result;

  // A new result: the focus on its count (also after a booking, when the "Réserver" button that
  // had the focus may be gone). An invalid search: the first invalid field.
  useEffect(() => {
    if (state.status === "success") {
      resultsRef.current?.focus();
    } else if (state.status === "error") {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [state]);

  // A lesson was booked from the list: search again with the same criteria.
  const noticeId = notice?.id;
  useEffect(() => {
    if (noticeId === undefined || !lastSearch.current) return;
    const formData = lastSearch.current;
    startTransition(() => formAction(formData));
  }, [noticeId, formAction]);

  const days = groupByDay(result?.slots.slice(0, shown) ?? []);
  const studentName = students.find((s) => s.id === criteria.eleve)?.name;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="drawer"
      title="Trouver un créneau"
      description="Les congés, les RDV, les véhicules et les horaires d'ouverture sont pris en compte."
    >
      <form
        ref={formRef}
        key={state.attempt ?? 0}
        action={(formData) => {
          lastSearch.current = formData;
          formAction(formData);
        }}
        className="space-y-4"
        noValidate
      >
        <Field label="Moniteur" error={errors.moniteur}>
          {({ id, describedBy, invalid }) => (
            <select
              id={id}
              name="moniteur"
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className={inputStyles}
              value={criteria.moniteur}
              onChange={(event) => set("moniteur")(event.target.value)}
            >
              <option value="tous">Tous les moniteurs</option>
              {instructors.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.firstName} {i.lastName}
                </option>
              ))}
            </select>
          )}
        </Field>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-ink">Période</legend>
          <div className="grid grid-cols-2 gap-3">
            <Field label={<span className="font-medium text-ink-muted">Du</span>} error={errors.du}>
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  type="date"
                  name="du"
                  min={todayKey}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={cn(inputStyles, "px-2.5")}
                  value={criteria.du}
                  onChange={(event) => set("du")(event.target.value)}
                />
              )}
            </Field>
            <Field label={<span className="font-medium text-ink-muted">Au</span>} error={errors.au}>
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  type="date"
                  name="au"
                  min={criteria.du || todayKey}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={cn(inputStyles, "px-2.5")}
                  value={criteria.au}
                  onChange={(event) => set("au")(event.target.value)}
                />
              )}
            </Field>
          </div>
        </fieldset>

        <ChoiceGroup legend="Durée" name="duree" options={DURATIONS} value={criteria.duree} onChange={set("duree")} error={errors.duree} />

        <Field label="Boîte ou véhicule" error={errors.vehicule}>
          {({ id, describedBy, invalid }) => (
            <select
              id={id}
              name="vehicule"
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className={inputStyles}
              value={criteria.vehicule}
              onChange={(event) => set("vehicule")(event.target.value)}
            >
              <option value="tous">{studentName ? "Boîte de l'élève" : "Tous les véhicules"}</option>
              <option value="manuelle">Boîte manuelle</option>
              <option value="automatique">Boîte automatique</option>
              <optgroup label="Un véhicule précis">
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} ({v.gearbox})
                  </option>
                ))}
              </optgroup>
              <option value="aucun">Sans véhicule (leçon de code)</option>
            </select>
          )}
        </Field>

        <ChoiceGroup legend="Moment" name="moment" options={MOMENTS} value={criteria.moment} onChange={set("moment")} error={errors.moment} />

        {students.length > 0 && (
          <Field label="Élève (facultatif)" hint="Écarte aussi les heures où l'élève a déjà une leçon." error={errors.eleve}>
            {({ id, describedBy, invalid }) => (
              <select
                id={id}
                name="eleve"
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={inputStyles}
                value={criteria.eleve}
                onChange={(event) => set("eleve")(event.target.value)}
              >
                <option value="">Tous les élèves</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}

        {state.status === "error" && !state.fieldErrors && state.message && (
          <Alert tone="danger" role="alert" icon={TriangleAlert}>
            {state.message}
          </Alert>
        )}

        <SubmitButton fullWidth icon={<Search className="size-4" aria-hidden />} pendingLabel="Recherche…">
          Rechercher
        </SubmitButton>
      </form>

      {result && (
        <section aria-labelledby="creneaux-libres" className="mt-6 border-t border-line pt-5">
          <h3 id="creneaux-libres" ref={resultsRef} tabIndex={-1} className="text-base font-bold text-ink focus:outline-none">
            {result.slots.length === 0
              ? "Aucun créneau libre"
              : `${result.truncated ? "Plus de " : ""}${result.slots.length} ${result.slots.length > 1 ? "créneaux libres" : "créneau libre"}`}
          </h3>
          <p className="mt-0.5 text-sm text-ink-muted">
            Du {formatDateLong(`${result.query.from}T12:00:00Z`).toLowerCase()} au {formatDateLong(`${result.query.to}T12:00:00Z`).toLowerCase()}
            {result.query.studentId && studentName ? `, pour ${studentName}` : ""}.
          </p>

          <div aria-live="polite" className="empty:hidden">
            {notice && (
              <Alert key={notice.id} tone="success" className="mt-3">
                {notice.message} La liste est à jour.
              </Alert>
            )}
          </div>

          {result.slots.length === 0 ? (
            <div className="mt-4 flex gap-3 rounded-2xl border border-dashed border-line-strong p-4 text-sm text-ink-muted">
              <CalendarSearch className="mt-0.5 size-5 shrink-0 text-ink-subtle" aria-hidden />
              <p>Élargissez la période, choisissez une autre durée ou un autre moment de la journée, ou tous les moniteurs.</p>
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              {days.map(({ day, slots }) => (
                <div key={day}>
                  <h4 className="eyebrow">{formatDateLong(`${day}T12:00:00Z`)}</h4>
                  <ul className="mt-2 space-y-2">
                    {slots.map((slot) => (
                      <SlotRow
                        key={`${slot.instructor.id}-${slot.start}`}
                        slot={slot}
                        canBook={canBook}
                        onBook={() => onBook(slot, result.query.studentId)}
                      />
                    ))}
                  </ul>
                </div>
              ))}
              {result.slots.length > shown && (
                <Button variant="secondary" fullWidth onClick={() => setShown((n) => n + PAGE_SIZE)}>
                  Afficher plus de créneaux ({result.slots.length - shown} de plus)
                </Button>
              )}
              {result.truncated && result.slots.length <= shown && (
                <p className="text-sm text-ink-muted">D&apos;autres créneaux sont libres : réduisez la période pour les voir.</p>
              )}
            </div>
          )}
        </section>
      )}
    </Dialog>
  );
}

function SlotRow({ slot, canBook, onBook }: { slot: FreeSlot; canBook: boolean; onBook: () => void }) {
  const instructor = `${slot.instructor.firstName} ${slot.instructor.lastName}`;
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
      <div className="min-w-0 flex-1">
        <p className="font-bold text-ink tabular-nums">{formatTimeRange(slot.start, slot.end)}</p>
        <p className="flex min-w-0 items-center gap-1.5 text-sm text-ink-muted">
          <span className="truncate">{instructor}</span>
          <span aria-hidden>·</span>
          {slot.vehicle ? (
            <span className="flex min-w-0 items-center gap-1">
              <CarFront className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{slot.vehicle.label}</span>
            </span>
          ) : (
            <span>Sans véhicule</span>
          )}
        </p>
      </div>
      {canBook && (
        <Button variant="secondary" onClick={onBook} aria-haspopup="dialog" className="shrink-0">
          Réserver
          <span className="sr-only">
            {" "}
            le {formatDateLong(slot.start).toLowerCase()}, {formatTimeRange(slot.start, slot.end)}, avec {instructor}
          </span>
        </Button>
      )}
    </li>
  );
}

/** Radio buttons drawn as chips, in a fieldset. */
function ChoiceGroup({
  legend,
  name,
  options,
  value,
  onChange,
  error,
}: {
  legend: ReactNode;
  name: string;
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const errorId = useId();
  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className="mb-1.5 text-sm font-semibold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <label
              key={option.value}
              className={cn(
                "inline-flex h-11 cursor-pointer items-center rounded-xl px-3.5 text-sm font-semibold transition-colors",
                "has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/25",
                checked ? "bg-brand text-on-brand shadow-sm" : "border border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                aria-invalid={error ? true : undefined}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          );
        })}
      </div>
      {error && (
        <p id={errorId} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function groupByDay(slots: FreeSlot[]): Array<{ day: string; slots: FreeSlot[] }> {
  const groups: Array<{ day: string; slots: FreeSlot[] }> = [];
  for (const slot of slots) {
    const day = dayKey(slot.start);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.slots.push(slot);
    else groups.push({ day, slots: [slot] });
  }
  return groups;
}
