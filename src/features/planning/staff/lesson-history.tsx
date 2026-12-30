import type { ReactNode } from "react";
import { CalendarSync, CircleCheck, Paperclip, TabletSmartphone, UserX } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatDateLong, formatHours, formatTime, formatTimeRange } from "@/lib/format";
import { fieldCancelLabel } from "@/lib/pedagogy";
import type { CancellationJustification, Lesson } from "@/lib/types";
import { LateCancellationDecision } from "./late-cancellation-decision";
import { hoursBetween, hoursWord, JUSTIFICATION_DECISION_META, LATE_CANCELLATION_REASON_LABELS } from "./lesson-outcome";

const at = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

function Item({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-xs font-medium text-ink-subtle">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

/**
 * A lesson the staff moved: « Déplacé — en attente de la confirmation de l'élève » until the
 * student acknowledges the new time, then when they did. Nothing for a lesson never moved.
 */
export function LessonRescheduleNote({ lesson }: { lesson: Pick<Lesson, "status" | "rescheduled"> }) {
  const moved = lesson.rescheduled;
  if (!moved || (lesson.status !== "confirme" && lesson.status !== "attente_paiement")) return null;
  const previous = `${formatDateLong(moved.previousStart)} · ${formatTimeRange(moved.previousStart, moved.previousEnd)}`;

  if (moved.acknowledgedAt === null) {
    return (
      <Alert tone="info" icon={CalendarSync} title="Déplacé — en attente de la confirmation de l'élève">
        Ancien horaire : {previous}. Déplacé le <time dateTime={moved.at}>{at(moved.at)}</time> : l&apos;élève voit « Déplacé »
        jusqu&apos;à ce qu&apos;il confirme le nouvel horaire.
      </Alert>
    );
  }
  return (
    <p className="flex items-start gap-2 text-sm text-ink-muted">
      <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
      <span>
        Déplacé, nouvel horaire confirmé par l&apos;élève le <time dateTime={moved.acknowledgedAt}>{at(moved.acknowledgedAt)}</time>.
        Ancien horaire : {previous}.
      </span>
    </p>
  );
}

function JustificationDetails({
  lessonId,
  justification,
  hours,
  studentName,
  canReview,
  onDone,
}: {
  lessonId: string;
  justification: CancellationJustification;
  hours: number;
  studentName: string;
  canReview: boolean;
  onDone?: (message: string) => void;
}) {
  const decision = JUSTIFICATION_DECISION_META[justification.decision];
  return (
    <div className="space-y-3 rounded-xl bg-subtle/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">Justificatif de l&apos;élève</p>
        <Badge tone={decision.tone} icon={decision.icon}>
          {decision.label}
        </Badge>
      </div>
      <dl className="grid gap-x-4 gap-y-2.5 text-sm sm:grid-cols-2">
        <Item label="Motif">{LATE_CANCELLATION_REASON_LABELS[justification.reason]}</Item>
        <Item label="Envoyé le">
          <time dateTime={justification.uploadedAt}>{at(justification.uploadedAt)}</time>
        </Item>
        {justification.comment && (
          <Item label="Commentaire" wide>
            <span className="whitespace-pre-line">« {justification.comment} »</span>
          </Item>
        )}
        <Item label="Fichier" wide>
          <span className="flex min-w-0 items-center gap-1.5">
            <Paperclip className="size-3.5 shrink-0 text-ink-subtle" aria-hidden />
            <span className="truncate">{justification.fileName}</span>
          </span>
        </Item>
        {justification.decision !== "en_attente" && justification.decidedAt && (
          <Item label="Décision" wide>
            {justification.decision === "acceptee" ? "Acceptée" : "Refusée"} le{" "}
            <time dateTime={justification.decidedAt}>{at(justification.decidedAt)}</time>
            {justification.decidedBy ? ` par ${justification.decidedBy}` : ""}
          </Item>
        )}
      </dl>
      {justification.decision === "en_attente" &&
        (canReview ? (
          <LateCancellationDecision lessonId={lessonId} studentName={studentName} hours={hours} confirm="inline" onDone={onDone} />
        ) : (
          <p className="text-sm text-ink-subtle">En attente de la décision d&apos;une personne qui gère les dossiers élèves.</p>
        ))}
    </div>
  );
}

/** « Signalée sur la tablette par Sophie Laurent : Incident véhicule / météo », with the instructor's comment. */
function FieldReport({ lesson }: { lesson: Lesson }) {
  const field = lesson.cancellation?.field;
  if (!field) return null;
  return (
    <div className="rounded-xl bg-subtle/60 px-3.5 py-3 text-sm">
      <p className="flex items-start gap-2 text-ink">
        <TabletSmartphone className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
        <span>
          Signalée sur la tablette par {field.reportedBy} le <time dateTime={field.reportedAt}>{at(field.reportedAt)}</time> :{" "}
          <span className="font-semibold">{fieldCancelLabel(field.reason, lesson)}</span>
        </span>
      </p>
      {field.comment && <p className="mt-1.5 pl-6 text-ink-muted">« {field.comment} »</p>}
    </div>
  );
}

/**
 * How a cancelled lesson was cancelled, for the staff: a no-show, a refused request, or who
 * cancelled, when, in time or late, what the balance counts, and the student's proof with its
 * decision (accept / refuse while it waits, for the people who may decide).
 */
export function LessonCancellationDetails({
  lesson,
  studentName,
  canReview,
  onDone,
}: {
  lesson: Lesson;
  studentName: string;
  /** "eleves.gerer": may accept or refuse a proof. */
  canReview: boolean;
  onDone?: (message: string) => void;
}) {
  if (lesson.status !== "annule") return null;
  const charged = lesson.chargedHours ?? 0;

  if (lesson.excused) {
    return (
      <div className="space-y-3">
        <Alert tone="neutral" icon={UserX} title="Absence excusée">
          Aucune heure décomptée du solde de l&apos;élève.
        </Alert>
        <FieldReport lesson={lesson} />
      </div>
    );
  }
  if (lesson.noShow) {
    return (
      <div className="space-y-3">
        <Alert tone="danger" icon={UserX} title="Absence non justifiée">
          L&apos;élève ne s&apos;est pas présenté : {formatHours(charged)} {hoursWord(charged, "décomptée", "décomptées")} de son solde.
        </Alert>
        <FieldReport lesson={lesson} />
      </div>
    );
  }
  const cancellation = lesson.cancellation;
  if (!cancellation) {
    return <p className="text-sm text-ink-muted">Demande de l&apos;élève refusée : aucune heure décomptée.</p>;
  }

  const notice = hoursBetween(lesson.freeCancellationUntil, lesson.start);
  const before = hoursBetween(cancellation.at, lesson.start);
  return (
    <section aria-labelledby="panel-annulation" className="space-y-3 rounded-2xl border border-line p-4">
      <h3 id="panel-annulation" className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">
        Annulation
      </h3>
      <dl className="grid gap-x-4 gap-y-2.5 text-sm sm:grid-cols-2">
        <Item label="Annulée par">{cancellation.by === "eleve" ? "L'élève, depuis son espace" : "L'agence"}</Item>
        <Item label="Le">
          <time dateTime={cancellation.at}>{at(cancellation.at)}</time>
        </Item>
        <Item label="Délai">
          {cancellation.late ? (
            <span className="font-semibold text-warning">Tardive : {formatHours(before)} avant la leçon</span>
          ) : (
            <span className="font-semibold text-success">Dans les temps</span>
          )}
          <span className="block text-ink-muted">Annulation gratuite jusqu&apos;à {formatHours(notice)} avant.</span>
        </Item>
        <Item label="Solde de l'élève">
          {charged > 0 ? `${formatHours(charged)} ${hoursWord(charged, "décomptée", "décomptées")}` : "Aucune heure décomptée"}
        </Item>
      </dl>
      <FieldReport lesson={lesson} />
      {cancellation.justification && (
        <JustificationDetails
          lessonId={lesson.id}
          justification={cancellation.justification}
          hours={charged > 0 ? charged : lesson.durationHours}
          studentName={studentName}
          canReview={canReview}
          onDone={onDone}
        />
      )}
    </section>
  );
}
