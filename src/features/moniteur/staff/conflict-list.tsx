"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { Building2, CalendarDays, CircleCheck, TabletSmartphone } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { LESSON_STATUS_META, LESSON_TYPE_META } from "@/features/planning/lesson-meta";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import type { SyncConflict, SyncConflictDecision } from "@/lib/types";
import { resolveConflictAction } from "./actions";
import { INITIAL_CONFLICT_DECISION_STATE, type ConflictDecisionState } from "./action-state";
import { CONFLICT_CODE_META, OPERATION_LABELS, RESOLUTION_META, acceptConsequence, missingRightText, planningDayHref, whenLabel } from "./meta";

const fullName = (person: { firstName: string; lastName: string }) => `${person.firstName} ${person.lastName}`.trim();
const at = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

const smallLink =
  "-mx-1 inline-flex min-h-8 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-brand hover:bg-brand-soft";

type ConflictListProps = {
  /** Oldest first. */
  open: SyncConflict[];
  /** The latest resolved, latest first. */
  resolved: SyncConflict[];
  /** Ids of the open conflicts the person may arbitrate (they have its `decisionRight`). */
  decidable: string[];
  /** The school's space is read-only (unpaid subscription). */
  readOnly: boolean;
};

/**
 * « Conflits de synchronisation » (M12): what an instructor's tablet sent about a lesson the office
 * had already changed (closed, invoiced, moved…). Nothing was overwritten: the secretariat keeps the
 * office version or accepts the tablet's, behind a confirmation. Then the latest resolved.
 */
export function ConflictList({ open, resolved, decidable, readOnly }: ConflictListProps) {
  const [feedback, setFeedback] = useState<{ id: number; message: string } | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The clicked button left with its conflict: bring keyboard and screen-reader users to the result.
    if (feedback) feedbackRef.current?.focus();
  }, [feedback]);

  return (
    <div className="space-y-1">
      {feedback && (
        <div ref={feedbackRef} tabIndex={-1} className="outline-none">
          <Alert tone="success" role="status">
            {feedback.message}
          </Alert>
        </div>
      )}

      {open.length === 0 ? (
        <p className="flex items-center gap-1.5 py-0.5 text-sm text-ink-muted">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          Aucun conflit à arbitrer
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {open.map((conflict) => (
            <OpenConflict
              key={conflict.id}
              conflict={conflict}
              canDecide={decidable.includes(conflict.id)}
              readOnly={readOnly}
              onDone={(message) => setFeedback((current) => ({ id: (current?.id ?? 0) + 1, message }))}
            />
          ))}
        </ul>
      )}

      {resolved.length > 0 && (
        <section aria-labelledby="conflits-resolus" className="border-t border-line pt-1">
          <h3 id="conflits-resolus" className="mb-0.5 text-sm leading-tight font-semibold text-ink-muted">
            Résolus récemment
          </h3>
          <ul className="divide-y divide-line">
            {resolved.map((conflict) => (
              <ResolvedConflict key={conflict.id} conflict={conflict} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** « Leçon de conduite du jeudi 26 novembre · 10:00 – 12:00 », or the student alone. */
function Subject({ conflict }: { conflict: SyncConflict }) {
  const { lesson, student } = conflict;
  return (
    <p className="mt-0.5 text-sm text-ink-muted">
      {student && (
        <>
          <Link href={`/gestion/eleves/${student.id}`} className="font-semibold text-ink underline-offset-2 hover:text-brand hover:underline">
            {fullName(student)}
            <span className="sr-only"> (ouvrir la fiche élève)</span>
          </Link>
          {lesson && " · "}
        </>
      )}
      {lesson && (
        <span className="tabular-nums">
          {LESSON_TYPE_META[lesson.type].label} · {whenLabel(lesson)}
        </span>
      )}
    </p>
  );
}

function OpenConflict({
  conflict,
  canDecide,
  readOnly,
  onDone,
}: {
  conflict: SyncConflict;
  canDecide: boolean;
  readOnly: boolean;
  onDone: (message: string) => void;
}) {
  const code = CONFLICT_CODE_META[conflict.code];
  const lessonStatus = conflict.lesson ? LESSON_STATUS_META[conflict.lesson.status] : null;

  return (
    <li className="py-1 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-1.5">
        <div className="min-w-0">
          <p className="font-semibold text-ink">
            Tablette de {fullName(conflict.instructor)}
            <span className="font-normal text-ink-muted"> · {OPERATION_LABELS[conflict.operation.type]}</span>
          </p>
          <Subject conflict={conflict} />
        </div>
        <Badge className="px-1.5! py-0.5!" tone={code.tone} icon={code.icon}>
          {code.label}
        </Badge>
      </div>

      <p className="mt-1.5 text-sm text-ink-muted">{code.hint}</p>

      <div className="mt-1 grid gap-1.5">
        <div role="group" aria-label="Version du bureau" className="rounded-2xl border border-line bg-subtle/60 p-2 text-sm">
          <p className="flex items-center gap-1.5 font-semibold text-ink">
            <Building2 className="size-4 text-ink-subtle" aria-hidden />
            Version du bureau
          </p>
          {lessonStatus && (
            <p className="mt-1">
              <Badge className="px-1.5! py-0.5!" tone={lessonStatus.tone} icon={lessonStatus.icon}>
                <span className="sr-only">Statut de la leçon : </span>
                {lessonStatus.label}
              </Badge>
            </p>
          )}
          <p className="mt-1 text-ink">{conflict.reason}</p>
        </div>
        <div role="group" aria-label="Version de la tablette" className="rounded-2xl border border-brand/25 bg-brand-soft/50 p-2 text-sm">
          <p className="flex items-center gap-1.5 font-semibold text-ink">
            <TabletSmartphone className="size-4 text-brand" aria-hidden />
            Version de la tablette
          </p>
          <p className="mt-1 text-ink">{conflict.tabletSummary}</p>
          <p className="mt-1 text-xs text-ink-subtle">
            Saisie sur la tablette le <time dateTime={conflict.operation.clientTimestamp}>{at(conflict.operation.clientTimestamp)}</time>, reçue le{" "}
            <time dateTime={conflict.createdAt}>{at(conflict.createdAt)}</time>
          </p>
        </div>
      </div>

      {conflict.lesson && (
        <Link href={planningDayHref(conflict.lesson.start, conflict.instructor.id)} className={cn(smallLink, "mt-1")}>
          <CalendarDays className="size-4" aria-hidden />
          Voir la leçon au planning
        </Link>
      )}

      {conflict.code === "SCHEDULE_UPDATED_BY_OFFICE" ? (
        // The instructor's decision (confirm on the moved lesson, or remove the entry): shown for information only.
        <p className="mt-1.5 flex items-start gap-1.5 rounded-2xl bg-info-soft p-2 text-sm text-ink">
          <TabletSmartphone className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
          En attente de {conflict.instructor.firstName} : sa tablette lui demande de confirmer ou de retirer cette saisie. Rien n&apos;est appliqué
          d&apos;ici là.
        </p>
      ) : readOnly ? (
        <ReadOnlyNotice className="mt-1.5">L&apos;abonnement de l&apos;auto-école est impayé : les conflits ne peuvent pas être arbitrés pour le moment.</ReadOnlyNotice>
      ) : canDecide ? (
        <ConflictDecision conflict={conflict} onDone={onDone} className="mt-1.5" />
      ) : (
        <p className="mt-1.5 text-sm text-ink-subtle">{missingRightText("Arbitrer ce conflit", conflict.decisionRight)}</p>
      )}
    </li>
  );
}

const DECISION_TEXT: Record<SyncConflictDecision, { title: string; submit: string }> = {
  garder_bureau: { title: "Garder la version du bureau ?", submit: "Garder la version du bureau" },
  accepter_tablette: { title: "Accepter la version de la tablette ?", submit: "Accepter la version de la tablette" },
};

/** « Garder la version du bureau » / « Accepter la version de la tablette », each behind a confirmation. */
function ConflictDecision({ conflict, onDone, className }: { conflict: SyncConflict; onDone: (message: string) => void; className?: string }) {
  const [decision, setDecision] = useState<SyncConflictDecision>("garder_bureau");
  const [open, setOpen] = useState(false);
  const [openedAtAttempt, setOpenedAtAttempt] = useState(0);
  const [state, formAction] = useActionState(async (prev: ConflictDecisionState, formData: FormData) => {
    const result = await resolveConflictAction(prev, formData);
    if (result.status === "success" && result.outcome) {
      setOpen(false);
      onDone(result.outcome.message);
    }
    return result;
  }, INITIAL_CONFLICT_DECISION_STATE);
  const alertRef = useRef<HTMLDivElement>(null);
  const own = state.status === "error" && (state.attempt ?? 0) > openedAtAttempt;
  useEffect(() => {
    if (own) alertRef.current?.focus();
  }, [own, state]);

  const start = (next: SyncConflictDecision) => {
    setOpenedAtAttempt(state.attempt ?? 0);
    setDecision(next);
    setOpen(true);
  };
  const keep = decision === "garder_bureau";
  const description = keep
    ? `La saisie de la tablette est écartée : la leçon reste telle que le bureau l'a enregistrée. ${conflict.instructor.firstName} le voit à sa prochaine synchronisation.`
    : acceptConsequence(conflict);

  return (
    <>
      <div className={cn("flex flex-col gap-1.5 sm:flex-row sm:flex-wrap", className)}>
        <Button size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight" variant="secondary" icon={<Building2 className="size-4" aria-hidden />} aria-haspopup="dialog" onClick={() => start("garder_bureau")}>
          {/* Narrow request columns: the label wraps instead of overflowing the card. */}
          <span className="whitespace-normal">Garder la version du bureau</span>
        </Button>
        <Button size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight" icon={<TabletSmartphone className="size-4" aria-hidden />} aria-haspopup="dialog" onClick={() => start("accepter_tablette")}>
          <span className="whitespace-normal">Accepter la version de la tablette</span>
        </Button>
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} title={DECISION_TEXT[decision].title} description={description}>
        <form key={state.attempt ?? 0} action={formAction} className="space-y-1.5">
          <input type="hidden" name="conflictId" value={conflict.id} />
          <input type="hidden" name="decision" value={decision} />
          {own && state.message && (
            <div ref={alertRef} tabIndex={-1} className="outline-none">
              <Alert tone="danger" role="alert">
                {state.message}
              </Alert>
            </div>
          )}
          <dl className="space-y-1 rounded-2xl bg-subtle/60 p-2 text-sm">
            <div>
              <dt className="text-xs font-medium text-ink-subtle">Version du bureau</dt>
              <dd className="text-ink">{conflict.reason}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-ink-subtle">Version de la tablette</dt>
              <dd className="text-ink">{conflict.tabletSummary}</dd>
            </div>
          </dl>
          <p className="text-sm text-ink-muted">La décision est définitive et inscrite au journal de l&apos;auto-école.</p>
          <div className="flex flex-col-reverse gap-1.5 sm:flex-row sm:justify-end">
            <Button size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight" variant="secondary" onClick={() => setOpen(false)}>
              Retour
            </Button>
            <SubmitButton size="sm" className="h-auto! min-h-8 px-2! py-1 leading-tight"
              variant={keep ? "secondary" : "primary"}
              icon={keep ? <Building2 className="size-4" aria-hidden /> : <TabletSmartphone className="size-4" aria-hidden />}
              pendingLabel="Enregistrement…"
            >
              {DECISION_TEXT[decision].submit}
            </SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}

function ResolvedConflict({ conflict }: { conflict: SyncConflict }) {
  const resolution = conflict.resolution ? RESOLUTION_META[conflict.resolution.decision] : null;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-1.5 gap-y-0.5 py-1 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="font-semibold text-ink">
          Tablette de {fullName(conflict.instructor)}
          <span className="font-normal text-ink-muted"> · {OPERATION_LABELS[conflict.operation.type]}</span>
        </p>
        <Subject conflict={conflict} />
        {conflict.resolution && (
          <p className="mt-0.5 text-xs text-ink-subtle">
            Le <time dateTime={conflict.resolution.at}>{at(conflict.resolution.at)}</time> par {conflict.resolution.by}
          </p>
        )}
      </div>
      {resolution && (
        <Badge className="px-1.5! py-0.5!" tone={resolution.tone} icon={resolution.icon}>
          {resolution.label}
        </Badge>
      )}
    </li>
  );
}
