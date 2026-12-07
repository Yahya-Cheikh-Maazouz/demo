"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { CalendarSync, CalendarX, CircleCheck, Info, Paperclip, Send, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonStyles } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import { formatDateLong, formatFileSize, formatHours, formatTimeRange } from "@/lib/format";
import type { LateCancellationReason, Lesson } from "@/lib/types";
import { LESSON_TYPE_META } from "../lesson-meta";
import { INITIAL_RESERVATION_STATE, type ReservationActionState } from "./action-state";
import { cancelReservationAction, reportLessonAction } from "./actions";
import { atLabel, noticeHoursOf, type CancelMode } from "./model";
import { checkProof, MAX_PROOF_LABEL, PROOF_ACCEPT, PROOF_COMMENT_MAX, PROOF_REASONS } from "./proof-rules";
import { instructorLabel, withInstructorLabel } from "@/lib/planning-motifs";

export type CancelIntent = "cancel" | "report";

type CancelDialogProps = {
  /** null: closed. */
  lesson: Lesson | null;
  mode: CancelMode | null;
  intent: CancelIntent;
  /** Changes on every opening: a fresh form, without the error of a previous attempt. */
  openKey: number;
  onClose: () => void;
  /** Called with the confirmation once the lesson is cancelled (the caller closes and announces). */
  onDone: (message: string) => void;
};

/** "Conduite, lundi 16 novembre, 17:00 – 18:00, avec Sophie Laurent" */
function describe(lesson: Lesson): string {
  return `${LESSON_TYPE_META[lesson.type].label}, ${formatDateLong(lesson.start).toLowerCase()}, ${formatTimeRange(lesson.start, lesson.end)}, ${withInstructorLabel(lesson)}`;
}

/**
 * Confirmation of « Annuler la leçon », « Retirer ma demande » or « Reporter », opened from the
 * details drawer. On time: free, the credit comes back. Late with the rule « justificatif »: the
 * student declares the absence with a proof (reason, comment, PDF/JPG/PNG of 5 Mo at most).
 * The rule « blocage » (and an exam) never opens it: the drawer shows the agency's phone instead.
 */
export function CancelDialog({ lesson, mode, intent, openKey, onClose, onDone }: CancelDialogProps) {
  let title = "Annuler cette leçon ?";
  let content: ReactNode = null;
  if (lesson && mode) {
    if (intent === "report") {
      title = "Reporter cette leçon ?";
      content = <ReportForm key={openKey} lesson={lesson} onKeep={onClose} />;
    } else if (mode === "justificatif") {
      title = "Annulation tardive";
      content = <ProofForm key={openKey} lesson={lesson} onKeep={onClose} onDone={onDone} />;
    } else if (mode === "request" || mode === "free" || mode === "late_free") {
      if (mode === "request") title = "Retirer cette demande ?";
      content = <ConfirmForm key={openKey} lesson={lesson} mode={mode} onKeep={onClose} onDone={onDone} />;
    }
  }
  return (
    <Dialog open={content !== null} onClose={onClose} title={title} description={lesson ? describe(lesson) : undefined}>
      {content}
    </Dialog>
  );
}

function ErrorAlert({ state, alertRef }: { state: ReservationActionState; alertRef: RefObject<HTMLDivElement | null> }) {
  if (state.status !== "error" || !state.message) return null;
  return (
    <div ref={alertRef} tabIndex={-1} className="mt-4 rounded-2xl outline-none">
      <Alert key={state.attempt} tone="danger" role="alert" title="L'annulation n'a pas abouti">
        {state.message}
      </Alert>
    </div>
  );
}

function useFocusOnError(state: ReservationActionState) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === "error") ref.current?.focus();
  }, [state]);
  return ref;
}

/** On time, a request, or late on a lesson without paid hours: one click, free. */
function ConfirmForm({
  lesson,
  mode,
  onKeep,
  onDone,
}: {
  lesson: Lesson;
  mode: Extract<CancelMode, "request" | "free" | "late_free">;
  onKeep: () => void;
  onDone: (message: string) => void;
}) {
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });
  const [state, formAction] = useActionState(async (prev: ReservationActionState, formData: FormData) => {
    const next = await cancelReservationAction(prev, formData);
    if (next.status === "success") onDoneRef.current(next.message ?? "Leçon annulée.");
    return next;
  }, INITIAL_RESERVATION_STATE);
  const errorRef = useFocusOnError(state);
  const request = mode === "request";

  return (
    <form action={formAction}>
      <input type="hidden" name="lessonId" value={lesson.id} />
      {request ? (
        <Alert tone="success" icon={CircleCheck} title="Retrait gratuit">
          Votre moniteur n&apos;a pas encore confirmé cette demande : vous pouvez la retirer sans frais. Le crédit réservé
          vous est restitué.
        </Alert>
      ) : mode === "free" ? (
        <Alert tone="success" icon={CircleCheck} title="Annulation gratuite">
          <p>
            Vous annulez plus de {formatHours(noticeHoursOf(lesson))} avant la leçon (annulation gratuite jusqu&apos;au{" "}
            {atLabel(lesson.freeCancellationUntil)}).
          </p>
          <p className="mt-1">Votre crédit vous est restitué tout de suite, le créneau est libéré et votre moniteur est prévenu.</p>
        </Alert>
      ) : (
        <Alert tone="info" icon={Info} title="Annulation sans frais">
          Le délai d&apos;annulation gratuite est dépassé, mais cette leçon n&apos;utilise pas d&apos;heure payée : son
          annulation est sans frais. Votre moniteur est prévenu.
        </Alert>
      )}

      <ErrorAlert state={state} alertRef={errorRef} />

      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onKeep}>
          {request ? "Garder ma demande" : "Garder la leçon"}
        </Button>
        <SubmitButton variant="danger" icon={<CalendarX className="size-4" aria-hidden />} pendingLabel="Annulation…">
          {request ? "Retirer ma demande" : "Annuler la leçon"}
        </SubmitButton>
      </div>
    </form>
  );
}

/** « Reporter »: free cancellation, then section 1 with the same instructor (the action redirects). */
function ReportForm({ lesson, onKeep }: { lesson: Lesson; onKeep: () => void }) {
  const [state, formAction] = useActionState(reportLessonAction, INITIAL_RESERVATION_STATE);
  const errorRef = useFocusOnError(state);
  const instructor = instructorLabel(lesson);
  return (
    <form action={formAction}>
      <input type="hidden" name="lessonId" value={lesson.id} />
      <Alert tone="success" icon={CircleCheck} title="Report gratuit">
        <p>
          {lesson.status === "a_confirmer" ? "Votre demande sera retirée" : "Cette leçon sera annulée"} sans frais et votre
          crédit restitué.
        </p>
        <p className="mt-1">Vous choisirez ensuite un nouveau créneau avec {instructor}.</p>
      </Alert>

      <ErrorAlert state={state} alertRef={errorRef} />

      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onKeep}>
          {lesson.status === "a_confirmer" ? "Garder ma demande" : "Garder la leçon"}
        </Button>
        <SubmitButton icon={<CalendarSync className="size-4" aria-hidden />} pendingLabel="Report…">
          Choisir un nouveau créneau
        </SubmitButton>
      </div>
    </form>
  );
}

/** Late cancellation with the school rule « justificatif »: reason, comment and proof file. */
function ProofForm({ lesson, onKeep, onDone }: { lesson: Lesson; onKeep: () => void; onDone: (message: string) => void }) {
  const [reason, setReason] = useState<LateCancellationReason | "">("");
  const [comment, setComment] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  // The action reads the latest values through refs (it may run with the closure of an earlier render).
  const fileRef = useRef<File | null>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });

  const [state, formAction] = useActionState(async (prev: ReservationActionState, formData: FormData) => {
    // The file lives in the state (the form is remounted after each attempt): add it to the form data.
    if (fileRef.current) formData.set("proof", fileRef.current);
    const next = await cancelReservationAction(prev, formData);
    if (next.status === "success") onDoneRef.current(next.message ?? "Demande d'annulation envoyée.");
    return next;
  }, INITIAL_RESERVATION_STATE);

  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useFocusAfterError(formRef, state, undefined, errorRef);

  // Attempt whose proof error no longer applies: a new file was chosen since.
  const [proofErrorSeen, setProofErrorSeen] = useState<number | undefined>(undefined);

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const hasFieldError = Boolean(errors && Object.values(errors).some(Boolean));
  const proofError = fileError ?? (proofErrorSeen === state.attempt ? undefined : errors?.proof);
  const hours = formatHours(lesson.durationHours);
  const notice = formatHours(noticeHoursOf(lesson));

  const choose = (files: FileList | null) => {
    const chosen = files?.[0] ?? null;
    const problem = chosen ? checkProof(chosen) : null;
    setFileError(problem);
    setProofErrorSeen(state.attempt);
    const next = chosen && !problem ? chosen : null;
    fileRef.current = next;
    setFile(next);
  };

  return (
    // Remounted on every result: React resets a form's DOM after an action, even controlled fields.
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} noValidate className="space-y-5">
      <input type="hidden" name="lessonId" value={lesson.id} />
      <input type="hidden" name="withProof" value="1" />

      <Alert tone="warning" icon={TriangleAlert} title={`Délai d'annulation de ${notice} dépassé`}>
        <p>L&apos;annulation gratuite était possible jusqu&apos;au {atLabel(lesson.freeCancellationUntil)}.</p>
        <p className="mt-1">
          Vous pouvez déclarer votre absence avec un justificatif (certificat médical, convocation…) : la leçon est annulée
          et votre moniteur prévenu, mais{" "}
          <strong className="font-semibold text-ink">
            {lesson.durationHours > 1 ? `les ${hours} restent dues` : `l'heure reste due`}
          </strong>{" "}
          tant que l&apos;auto-école n&apos;a pas accepté votre justificatif.
        </p>
      </Alert>

      <Field label="Motif de l'absence" required error={errors?.reason}>
        {({ id, describedBy, invalid }) => (
          <select
            id={id}
            name="reason"
            aria-required
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className={inputStyles}
            value={reason}
            onChange={(event) => setReason(event.target.value as LateCancellationReason | "")}
          >
            <option value="" disabled>
              Choisir un motif
            </option>
            {PROOF_REASONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field
        label={reason === "autre" ? "Précisez le motif" : "Commentaire (facultatif)"}
        required={reason === "autre"}
        error={errors?.comment}
        hint={`${PROOF_COMMENT_MAX} caractères au plus.`}
      >
        {({ id, describedBy, invalid }) => (
          <textarea
            id={id}
            name="comment"
            rows={3}
            maxLength={PROOF_COMMENT_MAX}
            aria-required={reason === "autre" || undefined}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            placeholder="Par exemple : rendez-vous médical imprévu"
            // min-h wins over the 44px height of inputStyles whatever the class order.
            className={cn(inputStyles, "min-h-24 resize-y py-3 leading-relaxed")}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
        )}
      </Field>

      <Field
        label="Justificatif"
        required
        error={proofError ?? undefined}
        hint={`PDF, JPG ou PNG, ${MAX_PROOF_LABEL} au plus. Une photo lisible suffit.`}
      >
        {({ id, describedBy, invalid }) => (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {/* No name: the chosen file is added to the form data by the action. */}
            <input
              id={id}
              type="file"
              accept={PROOF_ACCEPT}
              aria-required
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className="peer sr-only"
              onChange={(event) => {
                choose(event.target.files);
                // Lets the student pick the same file again after an error.
                event.target.value = "";
              }}
            />
            <label
              htmlFor={id}
              className={cn(
                buttonStyles({ variant: "secondary" }),
                "cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand",
              )}
            >
              <Paperclip className="size-4" aria-hidden />
              {file ? "Changer de fichier" : "Choisir un fichier"}
            </label>
            <span aria-live="polite" className="min-w-0 text-sm break-all text-ink-muted">
              {file ? (
                <>
                  <span className="font-semibold text-ink">{file.name}</span> · {formatFileSize(file.size)}
                </>
              ) : (
                "Aucun fichier choisi"
              )}
            </span>
          </div>
        )}
      </Field>

      {state.status === "error" && state.message && !hasFieldError && (
        <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert key={state.attempt} tone="danger" role="alert" title="L'annulation n'a pas abouti">
            {state.message}
          </Alert>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onKeep}>
          Garder la leçon
        </Button>
        <SubmitButton variant="danger" icon={<Send className="size-4" aria-hidden />} pendingLabel="Envoi…">
          Envoyer ma demande d&apos;annulation
        </SubmitButton>
      </div>
    </form>
  );
}
