"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { CalendarDays, CalendarPlus, CircleCheck, MessageSquareQuote, TabletSmartphone, UserX } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { SubmitButton } from "@/components/ui/submit-button";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { agendaHref } from "@/features/planning/agenda/agenda-range";
import { LESSON_TYPE_META } from "@/features/planning/lesson-meta";
import { cn } from "@/lib/cn";
import { dayKey, formatDate, formatHours, formatTime } from "@/lib/format";
import { fieldCancelLabel } from "@/lib/pedagogy";
import type { FieldCancellationNotice, Permission } from "@/lib/types";
import { handleFieldCancellationAction } from "./actions";
import { INITIAL_FIELD_CANCELLATION_STATE } from "./action-state";
import { missingRightText, planningDayHref, whenLabel } from "./meta";

const fullName = (person: { firstName: string; lastName: string }) => `${person.firstName} ${person.lastName}`.trim();
const at = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

const smallLink = "-mx-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-brand hover:bg-brand-soft";

type FieldCancellationListProps = {
  /** To handle, latest first. */
  open: FieldCancellationNotice[];
  /** The latest handled. */
  handled: FieldCancellationNotice[];
  now: string;
  /** May « Marquer comme traitée » (`handleRight`, "planning.modifier"). */
  canHandle: boolean;
  handleRight: Permission;
  readOnly: boolean;
};

export function FieldCancellationList({ open, handled, now, canHandle, handleRight, readOnly }: FieldCancellationListProps) {
  const [state, formAction] = useActionState(handleFieldCancellationAction, INITIAL_FIELD_CANCELLATION_STATE);
  const feedbackRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The clicked button left with its row: bring keyboard and screen-reader users to the result.
    if (state.status !== "idle") feedbackRef.current?.focus();
  }, [state]);

  return (
    <div className="space-y-5">
      {state.status !== "idle" && state.message && (
        <div key={state.attempt} ref={feedbackRef} tabIndex={-1} className="outline-none">
          <Alert tone={state.status === "success" ? "success" : "danger"} role={state.status === "success" ? "status" : "alert"}>
            {state.message}
          </Alert>
        </div>
      )}

      {open.length === 0 ? (
        <EmptyState
          icon={CircleCheck}
          title="Aucune annulation à traiter"
          description="Quand un moniteur signale une annulation ou une absence depuis sa tablette, elle apparaît ici aussitôt synchronisée."
          className="py-6"
        />
      ) : (
        <ul className="divide-y divide-line">
          {open.map((notice) => (
            <li key={notice.lessonId} className="py-5 first:pt-0 last:pb-0">
              <NoticeBody notice={notice} now={now} />
              {readOnly ? (
                <ReadOnlyNotice className="mt-3">L&apos;abonnement de l&apos;auto-école est impayé : rien ne peut être modifié pour le moment.</ReadOnlyNotice>
              ) : canHandle ? (
                <form action={formAction} className="mt-3">
                  <input type="hidden" name="lessonId" value={notice.lessonId} />
                  <SubmitButton variant="secondary" icon={<CircleCheck className="size-4" aria-hidden />} pendingLabel="Enregistrement…">
                    Marquer comme traitée<span className="sr-only"> : {fullName(notice.student)}</span>
                  </SubmitButton>
                </form>
              ) : (
                <p className="mt-3 text-sm text-ink-subtle">{missingRightText("La marquer comme traitée", handleRight)}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {handled.length > 0 && (
        <details className="border-t border-line pt-2">
          <summary id="annulations-traitees" className="min-h-11 rounded-lg px-2 py-3 text-sm leading-5 font-semibold text-ink-muted hover:bg-subtle">
            Traitées récemment
          </summary>
          <ul className="mt-2 divide-y divide-line">
            {handled.map((notice) => (
              <li key={notice.lessonId} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {fullName(notice.student)}
                    <span className="font-normal text-ink-muted"> · {fieldCancelLabel(notice.reason, notice.lesson)}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-ink-subtle">
                    Leçon du {whenLabel(notice.lesson).toLowerCase()} · traitée le <time dateTime={notice.handled!.at}>{at(notice.handled!.at)}</time> par{" "}
                    {notice.handled!.by}
                  </p>
                </div>
                <Badge tone="neutral" icon={CircleCheck}>
                  Traitée
                </Badge>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Who, which lesson, the reason and the comment, the hours rule, and the planning links. */
function NoticeBody({ notice, now }: { notice: FieldCancellationNotice; now: string }) {
  const type = LESSON_TYPE_META[notice.lesson.type];
  const Icon = notice.noShow ? UserX : TabletSmartphone;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-ink">
            <Link href={`/gestion/eleves/${notice.student.id}`} className="underline-offset-2 hover:text-brand hover:underline">
              {fullName(notice.student)}
              <span className="sr-only"> (ouvrir la fiche élève)</span>
            </Link>
            <span className="font-normal text-ink-muted"> · avec {fullName(notice.instructor)}</span>
          </p>
          <p className="mt-0.5 text-sm text-ink-muted tabular-nums">
            {type.label} · {whenLabel(notice.lesson)}
          </p>
        </div>
        <Badge tone={notice.noShow ? "danger" : "warning"} icon={Icon}>
          {fieldCancelLabel(notice.reason, notice.lesson)}
        </Badge>
      </div>
      {notice.comment && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-subtle/60 px-3.5 py-3 text-sm text-ink">
          <MessageSquareQuote className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
          <span>
            <span className="sr-only">Commentaire du moniteur : </span>« {notice.comment} »
          </span>
        </p>
      )}
      <p className="mt-2 text-sm text-ink-muted">
        Signalée par {notice.reportedBy} le <time dateTime={notice.reportedAt}>{at(notice.reportedAt)}</time> ·{" "}
        <span className={cn("font-semibold", notice.chargedHours > 0 ? "text-warning" : "text-ink")}>
          {notice.chargedHours > 0
            ? `${formatHours(notice.chargedHours)} ${notice.chargedHours > 1 ? "décomptées" : "décomptée"} du solde`
            : "aucune heure décomptée"}
        </span>
      </p>
      <div className="mt-1 flex flex-wrap gap-x-4">
        <Link href={planningDayHref(notice.lesson.start, notice.instructor.id)} className={smallLink}>
          <CalendarDays className="size-4" aria-hidden />
          Voir au planning
        </Link>
        <Link href={agendaHref({ view: "semaine", date: dayKey(now), instructor: notice.instructor.id })} className={smallLink}>
          <CalendarPlus className="size-4" aria-hidden />
          Reprogrammer<span className="sr-only"> la leçon de {fullName(notice.student)}</span>
        </Link>
      </div>
    </>
  );
}
