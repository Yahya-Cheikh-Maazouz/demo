"use client";

import { useActionState, useState, type ReactNode } from "react";
import { BookOpen, CalendarCheck, ClipboardCheck, CreditCard, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { PURCHASE_HREF } from "@/features/paiements/links";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import { INITIAL_PLANNING_STATE } from "../action-state";
import { requestLessonAction } from "../actions";

type SlotPickerProps = {
  /** Free 1-hour slots of the selected day, soonest first (at least one). */
  slots: Array<{ start: string; end: string }>;
  /** "lundi 16 novembre". */
  dayLabel: string;
  instructorId: string;
  instructorName: string;
  /** Office applied by the API: the meeting point of the lesson. */
  office: string;
  /** Search params of the page to come back to after the booking (mois, jour, moniteur, agence, vue). */
  returnParams: Record<string, string>;
  /** Small line under the slots (weekly quota), or null. */
  footnote: string | null;
};

/** A way out next to an error of the API, when there is one. */
function errorAction(code: string | undefined): ReactNode {
  switch (code) {
    case "solde_insuffisant":
      return (
        <ButtonLink href={PURCHASE_HREF} variant="secondary" icon={<CreditCard className="size-4" aria-hidden />}>
          Recharger mon forfait
        </ButtonLink>
      );
    case "evaluation_requise":
      // Neutral: the student may have to take it, sign the sheet or wait for the school (the API's message says which).
      return (
        <ButtonLink href="/eleve/evaluation" variant="secondary" icon={<ClipboardCheck className="size-4" aria-hidden />}>
          Voir mon évaluation
        </ButtonLink>
      );
    case "code_requis":
      return (
        <ButtonLink href="#cours-de-code" variant="secondary" icon={<BookOpen className="size-4" aria-hidden />}>
          Voir les cours de code
        </ButtonLink>
      );
    default:
      return undefined;
  }
}

/**
 * « Créneaux disponibles »: 1-hour slots as radio cards, then « Réserver ce créneau » (disabled
 * until a slot is chosen). The Server Action books it and comes back with the confirmation banner;
 * on an error the message stays here (role="alert") and, when the slot was just taken, the API's
 * data is refreshed so the list no longer offers it. Key it on the day and the instructor.
 */
export function SlotPicker({ slots, dayLabel, instructorId, instructorName, office, returnParams, footnote }: SlotPickerProps) {
  const [state, formAction] = useActionState(requestLessonAction, INITIAL_PLANNING_STATE);
  const [selected, setSelected] = useState<string | null>(null);
  // After a refresh the chosen slot may be gone: nothing is chosen any more.
  const chosen = slots.find((slot) => slot.start === selected) ?? null;

  return (
    // A new key per attempt: React resets the form after the action, the controlled radios are re-rendered.
    <form key={state.attempt ?? 0} action={formAction} className="flex flex-col">
      <input type="hidden" name="instructorId" value={instructorId} />
      <input type="hidden" name="office" value={office} />
      {Object.entries(returnParams).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}

      <fieldset>
        <legend className="sr-only">
          Horaires disponibles le {dayLabel} avec {instructorName}
        </legend>
        <div className="grid grid-cols-2 gap-2.5">
          {slots.map((slot) => {
            const checked = slot.start === chosen?.start;
            return (
              <label
                key={slot.start}
                className={cn(
                  "flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors",
                  checked ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-line-strong bg-surface hover:border-brand/60",
                )}
              >
                <span className="min-w-0 tabular-nums">
                  <span className="font-bold text-ink">{formatTime(slot.start)}</span>
                  <span className="text-xs text-ink-subtle"> – {formatTime(slot.end)}</span>
                </span>
                <input
                  type="radio"
                  name="start"
                  value={slot.start}
                  checked={checked}
                  onChange={() => setSelected(slot.start)}
                  className="size-5 shrink-0 cursor-pointer accent-brand"
                />
              </label>
            );
          })}
        </div>
      </fieldset>

      <p aria-live="polite" className="mt-4 rounded-xl border border-line bg-subtle/60 px-3.5 py-3 text-sm text-ink-muted">
        {chosen ? (
          <>
            Créneau choisi : <strong className="font-semibold text-ink">{dayLabel}</strong>, de{" "}
            <strong className="font-semibold text-ink tabular-nums">{formatTime(chosen.start)}</strong> à{" "}
            <strong className="font-semibold text-ink tabular-nums">{formatTime(chosen.end)}</strong> avec {instructorName}.
          </>
        ) : (
          "Sélectionnez une heure pour continuer."
        )}
      </p>

      {state.status === "error" && (
        <Alert tone="danger" role="alert" icon={TriangleAlert} className="mt-3" action={errorAction(state.code)}>
          {state.message}
        </Alert>
      )}

      <SubmitButton
        size="lg"
        fullWidth
        disabled={!chosen}
        className="mt-4"
        pendingLabel="Réservation en cours…"
        icon={<CalendarCheck className="size-5" aria-hidden />}
      >
        Réserver ce créneau
      </SubmitButton>
      {footnote && <p className="mt-2 text-center text-xs text-ink-subtle">{footnote}</p>}
    </form>
  );
}
