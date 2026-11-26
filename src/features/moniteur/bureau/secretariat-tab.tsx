// Tab 4 « Disponibilités & secrétariat » (M8): the request form (a slot for a student, or an
// unavailability), « Suivi de mes demandes & validations secrétariat » with each status and the
// secretary's comment, and the unavailabilities already on the planning.

import Link from "next/link";
import { CalendarOff, CalendarRange, ChevronRight, Inbox, MessageSquareText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { leavePeriod } from "@/features/moniteur/leaves-section";
import { getInstructorLeaves, getInstructorSecretariat } from "@/lib/api/moniteur";
import { isReadOnly } from "@/lib/api/subscription-status";
import { cn } from "@/lib/cn";
import { dayKey, formatDate, formatDateLong, formatTimeRange } from "@/lib/format";
import { addDays, weekdayOf } from "@/lib/paris-time";
import type { InstructorLeave, SecretariatRequest } from "@/lib/types";
import { REQUEST_STATUS_META, atTimeLabel } from "./meta";
import { PanelHeading } from "./pieces";
import type { SecretariatQuery } from "./params";
import { RequestForm } from "./request-form";

/** « Créneau de rattrapage proposé — Inès Haddad », « Indisponibilité : Rendez-vous médical ». */
function requestTitle(request: SecretariatRequest): string {
  if (request.kind === "creneau_eleve") {
    const who = request.student ? ` — ${request.student.firstName} ${request.student.lastName}` : "";
    return `Créneau élève proposé${who}`;
  }
  return "Indisponibilité";
}

/** What the secretariat answered, in words. */
function decisionLine(request: SecretariatRequest, now: string): string {
  if (request.status === "en_attente") return "En attente de validation par le secrétariat";
  const by = request.decidedBy ? ` par ${request.decidedBy}` : "";
  const when = request.decidedAt ? ` ${atTimeLabel(request.decidedAt, now)}` : "";
  if (request.status === "refusee") return `Refusée${by}${when}`;
  const outcome = request.kind === "creneau_eleve" ? "leçon ajoutée au planning" : "période bloquée sur votre planning";
  return `Validée${by}${when} : ${outcome}`;
}

/** One request of « Suivi de mes demandes ». Also used by the Terrain « Mes indisponibilités ». */
export function RequestItem({ request, now, headingLevel: Heading = "h3" }: { request: SecretariatRequest; now: string; headingLevel?: "h3" | "h4" }) {
  const status = REQUEST_STATUS_META[request.status];
  const titleId = `demande-${request.id}`;
  return (
    <article aria-labelledby={titleId} className="rounded-2xl border border-line bg-surface p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Heading id={titleId} className="min-w-0 text-sm font-bold text-ink">
          {requestTitle(request)}
          <span className="block font-semibold text-ink-muted">{request.object}</span>
        </Heading>
        <Badge tone={status.tone} icon={status.icon}>
          {status.label}
        </Badge>
      </div>
      <p className="mt-1.5 text-sm font-semibold text-brand tabular-nums">
        {formatDateLong(request.start)} · {formatTimeRange(request.start, request.end)}
      </p>
      {request.details && <p className="mt-1 text-sm whitespace-pre-line text-ink-muted">{request.details}</p>}
      <p className="mt-2 text-xs text-ink-subtle">
        Envoyée le {formatDate(request.createdAt)} · <span className="font-semibold text-ink-muted">{decisionLine(request, now)}</span>
      </p>
      {request.secretaryComment && (
        <p
          className={cn(
            "mt-2 flex items-start gap-2 rounded-xl px-3 py-2 text-sm",
            request.status === "refusee" ? "bg-danger-soft text-ink" : "bg-subtle text-ink",
          )}
        >
          <MessageSquareText className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
          <span>
            <span className="font-semibold">Commentaire du secrétariat : </span>
            {request.secretaryComment}
          </span>
        </p>
      )}
      {request.status === "validee" && request.lessonId && (
        <Link
          href={`/moniteur/lecons/${request.lessonId}`}
          className="-mx-2 mt-1.5 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft"
        >
          Voir la leçon
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
    </article>
  );
}

/** The leaves on the planning (validated by the office, or entered by the reception), current and upcoming. */
export function ValidatedLeaves({ leaves, now }: { leaves: InstructorLeave[]; now: string }) {
  if (leaves.length === 0) {
    return <p className="text-sm text-ink-muted">Aucune indisponibilité à venir sur votre planning.</p>;
  }
  return (
    <ul className="space-y-2">
      {leaves.map((leave) => (
        <li key={leave.id} className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-3.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
            <CalendarOff className="size-4" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-ink">{leave.reason}</span>
              {leave.start <= now && <Badge tone="warning">En cours</Badge>}
            </span>
            <span className="mt-0.5 block text-sm text-ink-muted">{leavePeriod(leave)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Render inside <Suspense> after the "planning.voir" check. */
export async function SecretariatTab({ query }: { query: SecretariatQuery }) {
  const [{ now, requests, students }, { leaves }, readOnly] = await Promise.all([getInstructorSecretariat(), getInstructorLeaves(), isReadOnly()]);
  const today = dayKey(now);
  const pending = requests.filter((r) => r.status === "en_attente").length;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] xl:items-start">
      <section aria-labelledby="demande-titre">
        <Card className="p-4 sm:p-5">
          <p className="eyebrow">Coordination avec le bureau</p>
          <h2 id="demande-titre" className="mt-1 text-xl font-extrabold tracking-[-0.02em] text-ink">
            Transmettre une demande au secrétariat
          </h2>
          <div className="mt-4">
            {readOnly ? (
              <ReadOnlyNotice>
                L&apos;espace de l&apos;auto-école est en lecture seule : aucune demande ne peut être envoyée en ligne pour le moment.
                Prévenez l&apos;accueil par téléphone.
              </ReadOnlyNotice>
            ) : (
              <RequestForm
                // Students and preselection change with the URL: start from them again.
                key={`${query.kind}-${query.studentId ?? ""}`}
                students={students}
                today={today}
                defaultDay={nextWorkingDay(today)}
                defaultKind={query.kind}
                defaultStudentId={query.studentId}
              />
            )}
          </div>
        </Card>
      </section>

      <div className="space-y-6">
        <section aria-labelledby="suivi-demandes-titre">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="suivi-demandes-titre" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
                Suivi de mes demandes
              </h2>
              <p className="text-sm text-ink-muted">{pending > 0 ? `${pending} en attente` : "Aucune en attente"}</p>
            </div>
            {requests.length === 0 ? (
              <EmptyState icon={Inbox} title="Aucune demande envoyée" description="Vos demandes au secrétariat et leurs réponses s'afficheront ici." />
            ) : (
              <ul className="mt-4 space-y-3">
                {requests.map((request) => (
                  <li key={request.id}>
                    <RequestItem request={request} now={now} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        <section aria-labelledby="indispos-validees-titre">
          <Card className="p-4 sm:p-5">
            <PanelHeading as="h2" id="indispos-validees-titre" className="flex items-center gap-2">
              <CalendarRange className="size-4" aria-hidden />
              Mes indisponibilités sur le planning
            </PanelHeading>
            <p className="mt-1 mb-3 text-sm text-ink-muted">Validées par le bureau ou saisies par l&apos;accueil : les élèves ne peuvent pas réserver ces créneaux.</p>
            <ValidatedLeaves leaves={leaves} now={now} />
          </Card>
        </section>
      </div>
    </div>
  );
}

export function SecretariatTabSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] xl:items-start">
      <Card className="p-4 sm:p-5">
        <LoadingLabel>Chargement de vos demandes…</LoadingLabel>
        <Skeleton className="h-3 w-40" />
        <Skeleton className="mt-2 h-7 w-72 max-w-full" />
        <Skeleton className="mt-4 h-14 w-full rounded-2xl" />
        <Skeleton className="mt-4 h-12 w-full rounded-2xl" />
        <div className="mt-4 space-y-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-19 rounded-xl" />
          ))}
        </div>
        <Skeleton className="mt-4 h-12 w-full rounded-xl" />
      </Card>
      <div className="space-y-6">
        <Card className="p-4 sm:p-5">
          <Skeleton className="h-7 w-60" />
          <div className="mt-4 space-y-3">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-32 rounded-2xl" />
            ))}
          </div>
        </Card>
        <Skeleton className="h-36 rounded-3xl" />
      </div>
    </div>
  );
}

/** The day after `today`, skipping Sunday (the school is closed: no slot for a student then). */
export function nextWorkingDay(today: string): string {
  const next = addDays(today, 1);
  return weekdayOf(next) === 0 ? addDays(next, 1) : next;
}
