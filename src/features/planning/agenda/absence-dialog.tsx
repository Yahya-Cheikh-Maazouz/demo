"use client";

import { useActionState, useRef, useState } from "react";
import { UserX } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import { formatDateLong, formatDuration, formatTimeRange } from "@/lib/format";
import { ABSENCE_REASON_MAX, absenceOf, countsHours, instructorLabel } from "@/lib/planning-motifs";
import type { Lesson } from "@/lib/types";
import { declarePresenceAction } from "./actions";
import { INITIAL_AGENDA_STATE, type AgendaActionState } from "./agenda-state";

type Decision = "absent" | "excusee";

const CHOICES: ReadonlyArray<{ value: Decision; label: string; hint: string }> = [
  { value: "excusee", label: "Excusée", hint: "La durée est rendue à l'élève." },
  { value: "absent", label: "Non excusée", hint: "La durée est débitée une seule fois." },
];

const plural = (hours: number, one: string) => `${formatDuration(hours)} ${one}${hours > 1 ? "s" : ""}`;

/** What the decision moves on the balance: the lesson already holds its hours, reserved or debited. */
function effectOf(lesson: Lesson, decision: Decision, available: number) {
  const counts = countsHours(lesson);
  const decided = absenceOf(lesson) !== null;
  const held = !counts ? 0 : decided ? (lesson.chargedHours ?? 0) : lesson.durationHours;
  const next = counts && decision === "absent" ? lesson.durationHours : 0;
  const label = !counts
    ? "Cette séance ne consomme pas d'heures de conduite."
    : next < held
      ? plural(held - next, "restituée")
      : next > held
        ? `${formatDuration(next - held)} à déduire`
        : next > 0
          ? `${plural(next, "déjà déduite")} ${decided ? "pour cette absence" : "à la réservation"}`
          : "Aucune heure à déduire";
  return { after: available + held - next, label };
}

/**
 * « Absence de l'élève », excused or not: the effect on the balance is shown before the decision.
 * Shared by the planning's lesson sheet and the student file, where a decision is corrected.
 */
export function AbsenceDialog({
  open,
  onClose,
  lesson,
  studentName,
  available,
  initial,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  lesson: Lesson;
  studentName: string;
  /** Bookable hours now (Balance.afterReservationsHours). */
  available: number;
  initial: Decision;
  onDone: (message: string, decision: Decision) => void;
}) {
  const [decision, setDecision] = useState<Decision>(initial);
  const [reason, setReason] = useState("");
  const [state, formAction] = useActionState(async (previous: AgendaActionState, formData: FormData) => {
    const next = await declarePresenceAction(previous, formData);
    if (next.status === "success") {
      const moved = next.chargedHours ?? 0;
      onDone(`${next.message ?? "Absence enregistrée."}${moved > 0 ? ` ${plural(moved, "débitée")}.` : moved < 0 ? ` ${plural(-moved, "recréditée")}.` : ""}`, decision);
    }
    return next;
  }, INITIAL_AGENDA_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const current = absenceOf(lesson);
  const reasonError = state.code === "invalide" ? state.message : undefined;
  useFocusAfterError(formRef, state, reasonError ? "reason" : undefined, alertRef);
  const { after, label } = effectOf(lesson, decision, available);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={current ? "Corriger l'absence" : "Absence de l'élève"}
      description={`${studentName} · ${formatDateLong(lesson.start).toLowerCase()}, ${formatTimeRange(lesson.start, lesson.end)} · ${formatDuration(lesson.durationHours)} · ${instructorLabel(lesson)}`}
    >
      <form ref={formRef} action={formAction} noValidate className="space-y-4">
        <input type="hidden" name="lessonId" value={lesson.id} />
        <input type="hidden" name="seen" value={current ?? lesson.status} />
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Décision</legend>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
            {CHOICES.map((choice) => (
              <label
                key={choice.value}
                className={cn(
                  "flex min-h-(--button-height) cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors",
                  decision === choice.value ? "border-brand bg-brand-soft" : "border-line-strong bg-surface hover:bg-subtle",
                )}
              >
                <input type="radio" name="presence" value={choice.value} checked={decision === choice.value} onChange={() => setDecision(choice.value)} className="mt-0.5 size-4 shrink-0 accent-brand" />
                <span>
                  <span className="block font-semibold text-ink">{choice.label}</span>
                  <span className="block text-ink-muted">{choice.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <Field label={current ? "Motif de la correction" : "Motif (facultatif)"} required={current !== null} error={reasonError} hint="Visible par l'équipe seulement.">
          {({ id, describedBy, invalid, required }) => (
            <textarea
              id={id}
              name="reason"
              rows={2}
              maxLength={ABSENCE_REASON_MAX}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              aria-required={required || undefined}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className={cn(inputStyles, "h-auto py-2.5")}
            />
          )}
        </Field>

        <div aria-live="polite" className="rounded-xl bg-subtle px-3.5 py-2.5 text-sm">
          <p className="font-semibold text-ink">{current === decision ? "Décision déjà enregistrée : rien ne change." : label}</p>
          <p className="text-ink-muted tabular-nums">
            Heures disponibles : {formatDuration(available)} avant, {formatDuration(after)} après. Aucune heure de conduite effectuée n&apos;est ajoutée.
          </p>
        </div>

        {state.status === "error" && !reasonError && state.message && (
          <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
            <Alert tone="danger" role="alert">
              {state.message}
            </Alert>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <SubmitButton disabled={current === decision} icon={<UserX className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
            Enregistrer la décision
          </SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}
