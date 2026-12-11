"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, Check, Inbox, ShieldAlert, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { LESSON_TYPE_META } from "@/features/planning/lesson-meta";
import { cn } from "@/lib/cn";
import { formatDate, formatTime, initials } from "@/lib/format";
import type { Permission, SecretariatRequest, SecretariatRequestKind } from "@/lib/types";
import { decideRequestAction } from "./actions";
import { INITIAL_REQUEST_DECISION_STATE, type RequestDecisionState, type RequestOutcome } from "./action-state";
import { REQUEST_KIND_META, REQUEST_STATUS_META, lessonsCount, missingRightText, planningDayHref, whenLabel } from "./meta";

const COMMENT_MAX = 500;

const fullName = (person: { firstName: string; lastName: string }) => `${person.firstName} ${person.lastName}`.trim();
const at = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

const linkStyle = "font-semibold text-ink underline-offset-2 hover:text-brand hover:underline";
const smallLink =
  "-mx-1 inline-flex min-h-8 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-brand hover:bg-brand-soft";

type RequestListProps = {
  /** Oldest first: the instructor waiting the longest comes first. */
  pending: SecretariatRequest[];
  /** The latest decided, latest first. */
  decided: SecretariatRequest[];
  /** The API's now (ISO): a slot already past cannot be validated any more. */
  now: string;
  /**
   * The planning right of each kind of request (validate or refuse): `allowed` per kind, and the
   * right named when it is missing ("planning.gerer" for a slot, "planning.indisponibilites" for an
   * unavailability).
   */
  decide: Record<SecretariatRequestKind, { allowed: boolean; right: Permission }>;
  /** "planning.forcer": may validate a slot despite a conflict. */
  canForce: boolean;
  /** The school's space is read-only (unpaid subscription). */
  readOnly: boolean;
};

/**
 * « Demandes des moniteurs » (M8): the requests waiting for the secretariat (a catch-up slot
 * proposed for a student, an unavailability), each with « Valider » / « Refuser » behind a
 * confirmation, then the latest decided. After a decision the request leaves the list; what it
 * produced (the lesson created, or the lessons to move after an unavailability) stays shown above.
 */
export function RequestList({ pending, decided, now, decide, canForce, readOnly }: RequestListProps) {
  const [outcome, setOutcome] = useState<RequestOutcome | null>(null);

  return (
    <div className="space-y-1">
      {outcome && <OutcomeNotice outcome={outcome} onDismiss={() => setOutcome(null)} />}

      {pending.length === 0 ? (
        <p className="flex items-center gap-1.5 py-0.5 text-sm text-ink-muted">
          <Inbox className="size-4 shrink-0" aria-hidden />
          Aucune demande en attente
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {pending.map((request) => (
            <PendingRequest
              key={request.id}
              request={request}
              now={now}
              decide={decide[request.kind]}
              canForce={canForce}
              readOnly={readOnly}
              onDone={setOutcome}
            />
          ))}
        </ul>
      )}

      {decided.length > 0 && (
        <section className="border-t border-line pt-1">
          <h3 id="demandes-moniteurs-traitees" className="text-sm leading-tight font-semibold text-ink-muted">
            Traitées récemment
          </h3>
          <ul className="mt-0.5 divide-y divide-line">
            {decided.map((request) => (
              <DecidedRequest key={request.id} request={request} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** What the last decision produced. Focused when it appears: the clicked button is gone with its request. */
function OutcomeNotice({ outcome, onDismiss }: { outcome: RequestOutcome; onDismiss: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [outcome]);
  const tone = outcome.decision === "refusee" ? "neutral" : outcome.lessonsToMove.length > 0 ? "warning" : "success";

  return (
    <div ref={ref} tabIndex={-1} className="outline-none">
      <Alert
        tone={tone}
        role="status"
        title={outcome.decision === "refusee" ? "Demande refusée" : outcome.kind === "creneau_eleve" ? "Créneau validé" : "Indisponibilité validée"}
        action={
          <Button size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight" variant="ghost" onClick={onDismiss}>
            Masquer ce message
          </Button>
        }
      >
        <p>{outcome.message}</p>
        {outcome.lesson && (
          <Link href={planningDayHref(outcome.lesson.start, outcome.instructor.id)} className={smallLink}>
            <CalendarDays className="size-4" aria-hidden />
            Voir la leçon au planning
          </Link>
        )}
        {outcome.lessonsToMove.length > 0 && (
          <ul aria-label={`${lessonsCount(outcome.lessonsToMove.length)} à déplacer`} className="mt-1 space-y-1">
            {outcome.lessonsToMove.map((lesson) => (
              <li key={lesson.lessonId} className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 rounded-xl bg-surface px-2 py-2">
                <span className="min-w-0 text-ink">
                  <span className="font-semibold">{lesson.studentName}</span>
                  <span className="text-ink-muted">
                    {" "}
                    · {LESSON_TYPE_META[lesson.type].label} · {whenLabel(lesson)}
                  </span>
                </span>
                <Link href={planningDayHref(lesson.start, outcome.instructor.id)} className={smallLink}>
                  Déplacer au planning
                  <span className="sr-only">
                    {" "}
                    : leçon de {lesson.studentName}, {whenLabel(lesson)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Alert>
    </div>
  );
}

function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs font-medium text-ink-subtle">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

function PendingRequest({
  request,
  now,
  decide,
  canForce,
  readOnly,
  onDone,
}: {
  request: SecretariatRequest;
  now: string;
  decide: { allowed: boolean; right: Permission };
  canForce: boolean;
  readOnly: boolean;
  onDone: (outcome: RequestOutcome) => void;
}) {
  const kind = REQUEST_KIND_META[request.kind];
  const instructor = fullName(request.instructor);
  const past = Date.parse(request.start) <= Date.parse(now);

  return (
    <li className="py-1 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-1.5">
        <div className="flex min-w-0 items-start gap-1.5">
          <Avatar size="sm" initials={initials(request.instructor.firstName, request.instructor.lastName)} />
          <div className="min-w-0">
            <p className="font-semibold text-ink">{instructor}</p>
            <p className="mt-0.5 text-sm text-ink-muted">{request.object}</p>
          </div>
        </div>
        <Badge className="px-1.5! py-0.5!" tone="brand" icon={kind.icon}>
          {kind.label}
        </Badge>
      </div>

      <dl className="mt-1 grid gap-y-0.5 rounded-xl bg-subtle/60 p-2 text-sm leading-tight">
        <Fact label="Quand">
          <span className="font-semibold tabular-nums">{whenLabel(request)}</span>
        </Fact>
        {request.kind === "creneau_eleve" && (
          <Fact label="Élève">
            {request.student ? (
              <Link href={`/gestion/eleves/${request.student.id}`} className={linkStyle}>
                {fullName(request.student)}
                <span className="sr-only"> (ouvrir la fiche élève)</span>
              </Link>
            ) : (
              <span className="text-ink-subtle">Élève introuvable</span>
            )}
          </Fact>
        )}
        {request.details && (
          <Fact label="Précisions du moniteur">
            <span className="whitespace-pre-line">« {request.details} »</span>
          </Fact>
        )}
        <Fact label="Envoyée le">
          <time dateTime={request.createdAt}>{at(request.createdAt)}</time>
        </Fact>
      </dl>

      {past && request.kind === "creneau_eleve" && (
        <p className="mt-1.5 flex items-start gap-1.5 text-sm text-warning">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Ce créneau est déjà passé : il ne peut plus être ajouté au planning. Refusez la demande en l&apos;expliquant au moniteur.
        </p>
      )}

      {readOnly ? (
        <ReadOnlyNotice className="mt-1.5">L&apos;abonnement de l&apos;auto-école est impayé : les demandes ne peuvent pas être traitées pour le moment.</ReadOnlyNotice>
      ) : decide.allowed ? (
        <RequestDecision request={request} canForce={canForce} onDone={onDone} className="mt-1.5" />
      ) : (
        <p className="mt-1.5 text-sm text-ink-subtle">{missingRightText("Valider ou refuser cette demande", decide.right)}</p>
      )}
    </li>
  );
}

type Decision = "validee" | "refusee";

function dialogText(request: SecretariatRequest, decision: Decision): { title: string; description: string } {
  const instructor = fullName(request.instructor);
  if (decision === "refusee") {
    return {
      title: "Refuser la demande ?",
      description: `${request.instructor.firstName} verra « Refusée » avec votre commentaire dans le suivi de ses demandes. Rien ne change au planning.`,
    };
  }
  if (request.kind === "creneau_eleve") {
    const student = request.student ? fullName(request.student) : "l'élève";
    return {
      title: "Valider ce créneau ?",
      description: `Une leçon de conduite de ${student} avec ${instructor} est ajoutée au planning : ${whenLabel(request).toLowerCase()}. ${request.instructor.firstName} verra « Validée par le bureau ».`,
    };
  }
  return {
    title: "Valider cette indisponibilité ?",
    description: `${instructor} est indisponible ${whenLabel(request).toLowerCase()} : la période est bloquée au planning. Les leçons déjà prévues sur cette période vous sont ensuite listées pour les déplacer.`,
  };
}

/**
 * « Valider » / « Refuser », each behind a confirmation with a comment for the instructor (required
 * to refuse). A slot in conflict with the planning lists the conflicts; the gérant
 * ("planning.forcer") may validate it anyway.
 */
function RequestDecision({
  request,
  canForce,
  onDone,
  className,
}: {
  request: SecretariatRequest;
  canForce: boolean;
  onDone: (outcome: RequestOutcome) => void;
  className?: string;
}) {
  const [decision, setDecision] = useState<Decision>("validee");
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [openedAtAttempt, setOpenedAtAttempt] = useState(0);
  const [state, formAction] = useActionState(async (prev: RequestDecisionState, formData: FormData) => {
    const result = await decideRequestAction(prev, formData);
    if (result.status === "success" && result.outcome) {
      setOpen(false);
      onDone(result.outcome);
    }
    return result;
  }, INITIAL_REQUEST_DECISION_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  useFocusAfterError(formRef, state, undefined, alertRef);

  // Only the results of this opening of the dialog (not those of a previous decision).
  const own = state.status === "error" && (state.attempt ?? 0) > openedAtAttempt;
  const errors = own ? state.fieldErrors : undefined;
  const fieldError = Boolean(errors && Object.keys(errors).length > 0);
  const conflicts = own && state.code === "conflit" ? (state.conflicts ?? []) : [];
  const refuse = decision === "refusee";
  const text = dialogText(request, decision);

  const start = (next: Decision) => {
    setOpenedAtAttempt(state.attempt ?? 0);
    setDecision(next);
    setOpen(true);
  };

  return (
    <>
      <div className={cn("flex flex-col gap-1.5 sm:flex-row sm:flex-wrap", className)}>
        <Button size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight" icon={<Check className="size-4" aria-hidden />} aria-haspopup="dialog" onClick={() => start("validee")}>
          Valider
          <span className="sr-only"> la demande de {fullName(request.instructor)}</span>
        </Button>
        <Button size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight" variant="secondary" icon={<X className="size-4" aria-hidden />} aria-haspopup="dialog" onClick={() => start("refusee")}>
          Refuser
          <span className="sr-only"> la demande de {fullName(request.instructor)}</span>
        </Button>
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} title={text.title} description={text.description}>
        <form ref={formRef} key={state.attempt ?? 0} action={formAction} noValidate className="space-y-1.5">
          <input type="hidden" name="requestId" value={request.id} />
          <input type="hidden" name="decision" value={decision} />

          {own && state.message && !fieldError && (
            <div ref={alertRef} tabIndex={-1} className="outline-none">
              <Alert tone="danger" role="alert" title={conflicts.length > 0 ? state.message : undefined}>
                {conflicts.length > 0 ? (
                  <>
                    <ul className="list-disc space-y-1 pl-4">
                      {conflicts.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    <p className="mt-1">
                      {canForce
                        ? "Vous pouvez valider malgré tout : la leçon sera ajoutée en conflit, à régler ensuite au planning."
                        : "Seul le gérant peut valider un créneau en conflit. Refusez la demande ou proposez un autre créneau au moniteur."}
                    </p>
                  </>
                ) : (
                  state.message
                )}
              </Alert>
            </div>
          )}

          <Field
            label={
              refuse ? (
                "Motif du refus, lu par le moniteur"
              ) : (
                <>
                  Commentaire pour le moniteur <span className="font-normal text-ink-subtle">(facultatif)</span>
                </>
              )
            }
            required={refuse}
            error={errors?.comment}
            hint={`${comment.length} / ${COMMENT_MAX} caractères`}
          >
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                name="comment"
                rows={3}
                maxLength={COMMENT_MAX}
                required={refuse}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                placeholder={refuse ? "Par exemple : pas de véhicule libre ce jour-là, proposez le mardi suivant." : "Par exemple : leçon ajoutée, l'élève est prévenu."}
                className={cn(inputStyles, "h-auto py-1.5")}
              />
            )}
          </Field>

          <p className="text-sm text-ink-muted">La décision est inscrite au journal de l&apos;auto-école.</p>

          <div className="flex flex-col-reverse gap-1.5 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight" variant="secondary" onClick={() => setOpen(false)}>
              Retour
            </Button>
            {refuse ? (
              <SubmitButton size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight" variant="danger" name="force" value="0" icon={<X className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
                Refuser la demande
              </SubmitButton>
            ) : (
              <>
                {conflicts.length > 0 && canForce && (
                  <SubmitButton size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight" variant="secondary" name="force" value="1" icon={<ShieldAlert className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
                    Valider malgré le conflit
                  </SubmitButton>
                )}
                <SubmitButton size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight" name="force" value="0" icon={<Check className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
                  {request.kind === "creneau_eleve" ? "Valider et ajouter au planning" : "Valider l'indisponibilité"}
                </SubmitButton>
              </>
            )}
          </div>
        </form>
      </Dialog>
    </>
  );
}

function DecidedRequest({ request }: { request: SecretariatRequest }) {
  const status = REQUEST_STATUS_META[request.status];
  const kind = REQUEST_KIND_META[request.kind];
  const subject = request.kind === "creneau_eleve" && request.student ? ` (${fullName(request.student)})` : "";
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-1.5 gap-y-0.5 py-1 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="font-semibold text-ink">
          {fullName(request.instructor)}
          <span className="font-normal text-ink-muted">
            {" "}
            · {kind.label}
            {subject}
          </span>
        </p>
        <p className="mt-0.5 text-sm text-ink-muted tabular-nums">{whenLabel(request)}</p>
        {request.decidedAt && (
          <p className="mt-0.5 text-xs text-ink-subtle">
            Décidée le <time dateTime={request.decidedAt}>{at(request.decidedAt)}</time>
            {request.decidedBy ? ` par ${request.decidedBy}` : ""}
          </p>
        )}
        {request.secretaryComment && <p className="mt-0.5 text-sm whitespace-pre-line text-ink-muted">« {request.secretaryComment} »</p>}
        {request.status === "validee" && (
          <Link href={planningDayHref(request.start, request.instructor.id)} className={smallLink}>
            <CalendarDays className="size-4" aria-hidden />
            {request.kind === "creneau_eleve" ? "Voir la leçon au planning" : "Voir le planning de ce jour"}
            <span className="sr-only">
              {" "}
              ({fullName(request.instructor)}, {whenLabel(request)})
            </span>
          </Link>
        )}
      </div>
      <Badge className="px-1.5! py-0.5!" tone={status.tone} icon={status.icon}>
        {status.label}
      </Badge>
    </li>
  );
}
