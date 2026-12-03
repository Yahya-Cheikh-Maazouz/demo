"use client";

import Link from "next/link";
import { useState } from "react";
import { FileCheck, Paperclip } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate, formatDateLong, formatHours, formatTime, formatTimeRange, initials } from "@/lib/format";
import type { LateCancellationReview } from "@/lib/types";
import { LESSON_TYPE_META } from "../lesson-meta";
import { LateCancellationDecision } from "./late-cancellation-decision";
import { hoursBetween, JUSTIFICATION_DECISION_META, LATE_CANCELLATION_REASON_LABELS } from "./lesson-outcome";
import { instructorLabel } from "@/lib/planning-motifs";

const at = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

function StudentLink({ review }: { review: LateCancellationReview }) {
  const name = `${review.student.firstName} ${review.student.lastName}`.trim();
  return (
    <Link
      href={`/gestion/eleves/${review.student.id}`}
      className="font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
    >
      {name}
      <span className="sr-only"> (ouvrir la fiche élève)</span>
    </Link>
  );
}

function LessonLine({ review }: { review: LateCancellationReview }) {
  const { lesson } = review;
  return (
    <p className="mt-0.5 text-sm text-ink-muted">
      {LESSON_TYPE_META[lesson.type].label} du {formatDateLong(lesson.start).toLowerCase()} · {formatTimeRange(lesson.start, lesson.end)} ·{" "}
      {instructorLabel(lesson)}
    </p>
  );
}

function PendingReview({ review, canDecide, onDone }: { review: LateCancellationReview; canDecide: boolean; onDone: (message: string) => void }) {
  const { lesson, justification } = review;
  const decision = JUSTIFICATION_DECISION_META[justification.decision];
  const cancelledAt = lesson.cancellation?.at ?? justification.uploadedAt;
  const noticeHours = hoursBetween(lesson.freeCancellationUntil, lesson.start);
  const hours = lesson.chargedHours ?? lesson.durationHours;

  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar initials={initials(review.student.firstName, review.student.lastName)} />
          <div className="min-w-0">
            <StudentLink review={review} />
            <LessonLine review={review} />
          </div>
        </div>
        <Badge tone={decision.tone} icon={decision.icon}>
          {decision.label}
        </Badge>
      </div>

      <dl className="mt-4 grid gap-x-6 gap-y-3 rounded-2xl bg-subtle/60 p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium text-ink-subtle">Motif</dt>
          <dd className="font-semibold text-ink">{LATE_CANCELLATION_REASON_LABELS[justification.reason]}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-ink-subtle">Annulée par l&apos;élève</dt>
          <dd className="text-ink">
            le <time dateTime={cancelledAt}>{at(cancelledAt)}</time>, {formatHours(hoursBetween(cancelledAt, lesson.start))} avant la leçon
            <span className="text-ink-muted"> (annulation gratuite jusqu&apos;à {formatHours(noticeHours)} avant)</span>
          </dd>
        </div>
        {justification.comment && (
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium text-ink-subtle">Commentaire de l&apos;élève</dt>
            <dd className="whitespace-pre-line text-ink">« {justification.comment} »</dd>
          </div>
        )}
        <div>
          <dt className="text-xs font-medium text-ink-subtle">Justificatif</dt>
          <dd className="flex min-w-0 items-center gap-1.5 text-ink">
            <Paperclip className="size-3.5 shrink-0 text-ink-subtle" aria-hidden />
            <span className="truncate">{justification.fileName}</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-ink-subtle">Envoyé le</dt>
          <dd className="text-ink">
            <time dateTime={justification.uploadedAt}>{at(justification.uploadedAt)}</time>
          </dd>
        </div>
      </dl>

      <p className="mt-3 text-sm text-ink-muted">
        En attendant votre décision, {formatHours(hours)} {hours > 1 ? "restent décomptées" : "reste décomptée"} du solde de l&apos;élève.
      </p>
      {canDecide ? (
        <LateCancellationDecision
          className="mt-3"
          lessonId={review.lessonId}
          studentName={`${review.student.firstName} ${review.student.lastName}`.trim()}
          hours={hours}
          onDone={onDone}
        />
      ) : (
        <p className="mt-3 text-sm text-ink-subtle">Seule une personne qui gère les dossiers élèves peut accepter ou refuser ce justificatif.</p>
      )}
    </li>
  );
}

function DecidedReview({ review }: { review: LateCancellationReview }) {
  const { justification } = review;
  const decision = JUSTIFICATION_DECISION_META[justification.decision];
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <StudentLink review={review} />
        <LessonLine review={review} />
        {justification.decidedAt && (
          <p className="mt-0.5 text-xs text-ink-subtle">
            Décidé le <time dateTime={justification.decidedAt}>{at(justification.decidedAt)}</time>
            {justification.decidedBy ? ` par ${justification.decidedBy}` : ""}
          </p>
        )}
      </div>
      <Badge tone={decision.tone} icon={decision.icon}>
        {decision.label}
      </Badge>
    </li>
  );
}

/**
 * Late cancellations declared with a proof: the ones waiting for a decision (with accept / refuse),
 * then the latest decided. The confirmation stays shown after the row leaves the list.
 */
export function LateCancellationList({
  pending,
  decided,
  canDecide,
}: {
  pending: LateCancellationReview[];
  decided: LateCancellationReview[];
  canDecide: boolean;
}) {
  const [feedback, setFeedback] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      {feedback && (
        <Alert tone="success" role="status">
          {feedback}
        </Alert>
      )}

      {pending.length === 0 ? (
        <EmptyState
          icon={FileCheck}
          title="Aucun justificatif à examiner"
          description="Quand un élève annule une leçon trop tard en joignant un justificatif, sa demande apparaît ici."
          className="py-6"
        />
      ) : (
        <ul className="divide-y divide-line">
          {pending.map((review) => (
            <PendingReview key={review.lessonId} review={review} canDecide={canDecide} onDone={setFeedback} />
          ))}
        </ul>
      )}

      {decided.length > 0 && (
        <section aria-labelledby="justificatifs-traites" className="border-t border-line pt-4">
          <h3 id="justificatifs-traites" className="eyebrow mb-3">
            Traités récemment
          </h3>
          <ul className="divide-y divide-line">
            {decided.map((review) => (
              <DecidedReview key={review.lessonId} review={review} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
