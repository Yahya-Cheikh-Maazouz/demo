import Link from "next/link";
import { FileClock, Hourglass, UserCheck, UserX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getLateCancellationReviews, getRecentNoShows, getStaffUser } from "@/lib/api/gestion";
import { formatDateLong, formatHours, formatTimeRange } from "@/lib/format";
import { can } from "@/lib/permissions";
import { LESSON_TYPE_META } from "../lesson-meta";
import { LateCancellationList } from "./late-cancellation-list";
import { instructorLabel } from "@/lib/planning-motifs";

const DECIDED_LIMIT = 3;

/**
 * « Justificatifs d'annulation tardive » of the gestion home: the proofs waiting for a decision
 * (accept re-credits the hours, refuse keeps them due), then the latest decided. Needs
 * "eleves.voir" to be shown, "eleves.gerer" to decide. Render inside <Suspense>.
 */
export async function LateCancellationsCard() {
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return null;
  const reviews = await getLateCancellationReviews();
  const pending = reviews.filter((r) => r.justification.decision === "en_attente");
  const decided = reviews
    .filter((r) => r.justification.decision !== "en_attente")
    .sort((a, b) => (b.justification.decidedAt ?? "").localeCompare(a.justification.decidedAt ?? ""))
    .slice(0, DECIDED_LIMIT);

  return (
    <Card>
      <CardHeader
        title="Justificatifs d'annulation tardive"
        description="L'heure reste due tant que vous n'avez pas accepté le justificatif de l'élève."
        icon={<FileClock className="size-5" aria-hidden />}
        compact
        action={
          pending.length > 0 ? (
            <Badge tone="warning" icon={Hourglass}>
              {pending.length} à examiner
            </Badge>
          ) : undefined
        }
      />
      <CardBody compact disclosure="Examiner les justificatifs">
        <LateCancellationList pending={pending} decided={decided} canDecide={can(user, "eleves.gerer")} />
      </CardBody>
    </Card>
  );
}

export function LateCancellationsCardSkeleton() {
  return (
    <Card className="p-5">
      <LoadingLabel>Chargement des justificatifs d&apos;annulation…</LoadingLabel>
      <div className="flex items-start gap-3">
        <Skeleton className="size-9 rounded-xl" />
        <div className="flex-1">
          <Skeleton className="h-5 w-64 max-w-full" />
          <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        </div>
      </div>
      <Skeleton className="mt-6 h-72 w-full rounded-2xl sm:h-60" />
    </Card>
  );
}

/**
 * « Absences non justifiées » of the last 7 days (instructor's émargement or agency): the hour is
 * consumed; the gérant may want to call the student. Needs "eleves.voir". Render inside <Suspense>.
 */
export async function RecentNoShowsCard() {
  const user = await getStaffUser();
  if (!can(user, "eleves.voir")) return null;
  const noShows = await getRecentNoShows();

  return (
    <Card>
      <CardHeader
        title="Absences non justifiées"
        description="Les 7 derniers jours. L'heure est décomptée du solde de l'élève."
        icon={<UserX className="size-5" aria-hidden />}
        compact
        action={
          noShows.length > 0 ? (
            <Badge tone="danger" icon={UserX}>
              {noShows.length}
            </Badge>
          ) : undefined
        }
      />
      <CardBody compact>
        {noShows.length === 0 ? (
          <EmptyState icon={UserCheck} title="Aucune absence cette semaine" description="Les élèves absents sans prévenir apparaîtront ici." className="py-6" />
        ) : (
          <ul className="divide-y divide-line">
            {noShows.map(({ lessonId, student, lesson }) => (
              <li key={lessonId} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <Link
                    href={`/gestion/eleves/${student.id}`}
                    className="font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
                  >
                    {student.firstName} {student.lastName}
                    <span className="sr-only"> (ouvrir la fiche élève)</span>
                  </Link>
                  <p className="mt-0.5 text-sm text-ink-muted">
                    {LESSON_TYPE_META[lesson.type].label} du {formatDateLong(lesson.start).toLowerCase()} · {formatTimeRange(lesson.start, lesson.end)} ·{" "}
                    {instructorLabel(lesson)}
                  </p>
                </div>
                {(lesson.chargedHours ?? 0) > 0 && (
                  <span className="shrink-0 text-sm font-semibold text-danger tabular-nums">
                    {formatHours(lesson.chargedHours ?? 0)} {(lesson.chargedHours ?? 0) > 1 ? "décomptées" : "décomptée"}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

export function RecentNoShowsCardSkeleton() {
  return (
    <Card className="p-5">
      <LoadingLabel>Chargement des absences…</LoadingLabel>
      <div className="flex items-start gap-3">
        <Skeleton className="size-9 rounded-xl" />
        <div className="flex-1">
          <Skeleton className="h-5 w-52 max-w-full" />
          <Skeleton className="mt-2 h-4 w-72 max-w-full" />
        </div>
      </div>
      <Skeleton className="mt-6 h-32 w-full rounded-2xl" />
    </Card>
  );
}
