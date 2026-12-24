"use client";

import { useActionState, useRef, useState } from "react";
import { CircleAlert, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import { formatDateLong, formatDuration, formatTime } from "@/lib/format";
import { motifsLabel, STAFF_CANCEL_REASON_LABELS, STAFF_CANCEL_REASONS } from "@/lib/planning-motifs";
import type { PlanningLesson, StaffCancelReason } from "@/lib/types";
import { cancelLessonAction, declarePresenceAction, deleteLessonAction } from "./actions";
import { INITIAL_AGENDA_STATE, type AgendaActionState } from "./agenda-state";

const COMMENT_MAX = 300;

/** « Jules Durand · Conduite · mardi 1 décembre à 08:00 ». */
function lessonLine(lesson: PlanningLesson): string {
  return `${lesson.student.firstName} ${lesson.student.lastName} · ${motifsLabel(lesson)} · ${formatDateLong(lesson.start).toLowerCase()} à ${formatTime(lesson.start)}`;
}

type LessonDialogProps = {
  open: boolean;
  onClose: () => void;
  lesson: PlanningLesson;
  /** Success: the confirmation message (the sheet passes it to the board). */
  onDone: (message: string) => void;
};

/**
 * « Annuler la séance » (staff, V-3): the motif (Véhicule indisponible, Moniteur absent, Demande de
 * l'élève, Intempéries, Autre) and a comment. Possible at any time: never charged and never
 * presented as late. The lesson stays visible on the planning, greyed, with its motif.
 */
export function CancelLessonDialog({ open, onClose, lesson, onDone }: LessonDialogProps) {
  const [reason, setReason] = useState<StaffCancelReason | "">("");
  const [comment, setComment] = useState("");
  const [state, formAction] = useActionState(async (previous: AgendaActionState, formData: FormData) => {
    const next = await cancelLessonAction(previous, formData);
    if (next.status === "success") onDone(next.message ?? "Séance annulée.");
    return next;
  }, INITIAL_AGENDA_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  // No motif chosen: back to the first motif.
  useFocusAfterError(formRef, state, state.fieldErrors?.reason ? "reason" : undefined, alertRef);

  const reasonError = state.fieldErrors?.reason;
  const commentError = state.fieldErrors?.comment;
  const otherError = state.status === "error" && !reasonError && !commentError ? state.message : undefined;

  return (
    <Dialog open={open} onClose={onClose} title="Annuler la séance" description={lessonLine(lesson)}>
      <form key={state.attempt ?? 0} ref={formRef} action={formAction} noValidate className="space-y-4">
        <input type="hidden" name="lessonId" value={lesson.id} />
        <fieldset aria-describedby={reasonError ? "cancel-reason-error" : undefined} data-invalid={reasonError ? true : undefined}>
          <legend className="text-sm font-semibold text-ink">
            Motif d&apos;annulation
            <span className="text-danger" aria-hidden>
              {" "}
              *
            </span>
          </legend>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
            {STAFF_CANCEL_REASONS.map((kind) => (
              <label
                key={kind}
                className={cn(
                  "flex min-h-(--button-height) cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2 text-sm font-semibold text-ink transition-colors",
                  reason === kind ? "border-brand bg-brand-soft" : "border-line-strong bg-surface hover:bg-subtle",
                )}
              >
                <input
                  type="radio"
                  name="reason"
                  value={kind}
                  checked={reason === kind}
                  // The asterisk is visual only (the form is noValidate: the server checks it).
                  required
                  onChange={() => setReason(kind)}
                  className="size-4 shrink-0 accent-brand"
                />
                {STAFF_CANCEL_REASON_LABELS[kind]}
              </label>
            ))}
          </div>
          {reasonError && (
            <p id="cancel-reason-error" className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {reasonError}
            </p>
          )}
        </fieldset>

        <Field
          label={reason === "autre" ? "Précisez le motif" : "Commentaire (facultatif)"}
          required={reason === "autre"}
          error={commentError}
          hint={`${comment.length} / ${COMMENT_MAX} caractères. Visible dans la fiche de la séance.`}
        >
          {({ id, describedBy, invalid, required }) => (
            <textarea
              id={id}
              name="comment"
              rows={3}
              maxLength={COMMENT_MAX}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              aria-required={required || undefined}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              className={cn(inputStyles, "h-auto py-2.5")}
            />
          )}
        </Field>

        <p className="rounded-xl bg-subtle px-3.5 py-2.5 text-sm text-ink-muted">
          La séance reste visible sur le planning, grisée, avec ce motif. Le moniteur, le véhicule et le créneau de l&apos;élève
          sont libérés et aucune heure n&apos;est décomptée.
        </p>

        {otherError && (
          <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
            <Alert tone="danger" role="alert">
              {otherError}
            </Alert>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Garder la séance
          </Button>
          <SubmitButton variant="danger" pendingLabel="Annulation…">
            Annuler la séance
          </SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * « Supprimer » (erreur de saisie): our own confirmation, never the browser's. The lesson leaves
 * every view; charged hours are re-credited first and the deletion is audited.
 */
export function DeleteLessonDialog({ open, onClose, lesson, onDone }: LessonDialogProps) {
  const [state, formAction] = useActionState(async (previous: AgendaActionState, formData: FormData) => {
    const next = await deleteLessonAction(previous, formData);
    if (next.status === "success") onDone(next.message ?? "Rendez-vous supprimé.");
    return next;
  }, INITIAL_AGENDA_STATE);
  const charged = lesson.chargedHours ?? 0;

  return (
    <Dialog open={open} onClose={onClose} title="Supprimer ce rendez-vous ?" description={lessonLine(lesson)}>
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="lessonId" value={lesson.id} />
        <div className="space-y-2 text-sm text-ink-muted">
          <p>
            À utiliser pour une <span className="font-semibold text-ink">erreur de saisie</span> : le rendez-vous disparaît du
            planning, de la fiche et de l&apos;espace de l&apos;élève. La suppression reste tracée dans le journal d&apos;activité.
          </p>
          {charged > 0 && (
            <p>
              {formatDuration(charged)} {charged > 1 ? "débitées seront recréditées" : "débitée sera recréditée"} à l&apos;élève avant
              la suppression.
            </p>
          )}
          <p>Pour garder une trace de la séance, utilisez plutôt « Annuler la séance ».</p>
        </div>

        {state.status === "error" && state.message && (
          <Alert tone="danger" role="alert">
            {state.message}
          </Alert>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Garder le rendez-vous
          </Button>
          <SubmitButton variant="danger" icon={<Trash2 className="size-4" aria-hidden />} pendingLabel="Suppression…">
            Supprimer
          </SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * « Absence excusée » (client's review §10): an absence that is not billed removes the lesson from
 * the planning. Our own confirmation, as for « Supprimer »; debited hours are re-credited.
 */
export function ExcusedAbsenceDialog({ open, onClose, lesson, onDone }: LessonDialogProps) {
  const [state, formAction] = useActionState(async (previous: AgendaActionState, formData: FormData) => {
    const next = await declarePresenceAction(previous, formData);
    if (next.status === "success") onDone(next.message ?? "Absence excusée.");
    return next;
  }, INITIAL_AGENDA_STATE);
  const charged = lesson.chargedHours ?? 0;

  return (
    <Dialog open={open} onClose={onClose} title="Absence excusée, non facturée ?" description={lessonLine(lesson)}>
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="lessonId" value={lesson.id} />
        <input type="hidden" name="presence" value="excusee" />
        <div className="space-y-2 text-sm text-ink-muted">
          <p>
            L&apos;élève a prévenu ou justifié son absence : la séance n&apos;est <span className="font-semibold text-ink">pas facturée</span> et
            le rendez-vous est supprimé du planning. La suppression reste tracée dans le journal d&apos;activité.
          </p>
          {charged > 0 && (
            <p>
              {formatDuration(charged)} {charged > 1 ? "débitées seront recréditées" : "débitée sera recréditée"} à l&apos;élève.
            </p>
          )}
          <p>Si l&apos;absence est facturée, utilisez plutôt « Marquer absent ».</p>
        </div>

        {state.status === "error" && state.message && (
          <Alert tone="danger" role="alert">
            {state.message}
          </Alert>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Garder le rendez-vous
          </Button>
          <SubmitButton variant="danger" icon={<Trash2 className="size-4" aria-hidden />} pendingLabel="Suppression…">
            Excuser et supprimer
          </SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}
