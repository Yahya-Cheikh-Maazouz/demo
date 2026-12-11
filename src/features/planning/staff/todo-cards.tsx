import Link from "next/link";
import { FileClock, Hourglass, UserCheck, UserX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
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
        className="items-center! gap-1.5! px-2! pt-1.5! [&>div:first-child]:basis-32 [&>div:first-child]:items-center [&>div:first-child]:gap-1.5"
        title="Justificatifs d'annulation tardive"
        icon={<FileClock className="size-4" aria-hidden />}
        compact
        action={
          pending.length > 0 ? (
            <Badge className="px-1.5! py-0.5!" tone="warning" icon={Hourglass}>
              {pending.length} à examiner
            </Badge>
          ) : undefined
        }
      />
      <CardBody compact className="px-2! py-1!">
        <LateCancellationList pending={pending} decided={decided} canDecide={can(user, "eleves.gerer")} />
      </CardBody>
    </Card>
  );
}

export function LateCancellationsCardSkeleton() {
  return (
    <Card className="p-2">
      <LoadingLabel>Chargement des justificatifs d&apos;annulation…</LoadingLabel>
      <div className="flex items-start gap-1.5">
        <Skeleton className="size-7 rounded-xl" />
        <div className="flex-1">
          <Skeleton className="h-5 w-64 max-w-full" />
          <Skeleton className="mt-1 h-4 w-80 max-w-full" />
        </div>
      </div>
      <Skeleton className="mt-1 h-6 w-full rounded-xl" />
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
        className="items-center! gap-1.5! px-2! pt-1.5! [&>div:first-child]:basis-32 [&>div:first-child]:items-center [&>div:first-child]:gap-1.5"
        title="Absences non justifiées"
        description="7 derniers jours · Heures décomptées."
        icon={<UserX className="size-4" aria-hidden />}
        compact
        action={
          noShows.length > 0 ? (
            <Badge className="px-1.5! py-0.5!" tone="danger" icon={UserX}>
              {noShows.length}
            </Badge>
          ) : undefined
        }
      />
      <CardBody compact className="px-2! py-1!">
        {noShows.length === 0 ? (
          <p className="flex items-center gap-1.5 py-0.5 text-sm text-ink-muted">
          <UserCheck className="size-4 shrink-0" aria-hidden />
          Aucune absence cette semaine
        </p>
        ) : (
          <ul className="divide-y divide-line">
            {noShows.map(({ lessonId, student, lesson }) => (
              <li key={lessonId} className="flex flex-wrap items-start justify-between gap-x-1.5 gap-y-0.5 py-1 first:pt-0 last:pb-0">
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
    <Card className="p-2">
      <LoadingLabel>Chargement des absences…</LoadingLabel>
      <div className="flex items-start gap-1.5">
        <Skeleton className="size-7 rounded-xl" />
        <div className="flex-1">
          <Skeleton className="h-5 w-52 max-w-full" />
          <Skeleton className="mt-1 h-4 w-72 max-w-full" />
        </div>
      </div>
      <Skeleton className="mt-1 h-6 w-full rounded-xl" />
    </Card>
  );
}
