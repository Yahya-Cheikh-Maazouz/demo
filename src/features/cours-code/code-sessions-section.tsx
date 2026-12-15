import { CircleSlash, GraduationCap, Info, Radio } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { getCodeSessions } from "@/lib/api/eleve";
import { isReadOnly } from "@/lib/api/subscription-status";
import { formatHours, formatTimeRange } from "@/lib/format";
import type { StudentCodeSession } from "@/lib/types";
import type { CodeSessionActionKind } from "./action-state";
import { CodeSessionAction } from "./code-session-action";
import { formatSessionDay, formatSessionDuration, formatSessionStart, remainingPlaces } from "./session-meta";

/** Few places left: said in words next to the count, never by the colour alone. */
const LAST_PLACES = 3;

/** What the action cell offers, from the API's `now` (ISO strings of the same format compare as dates). */
function actionKind(session: StudentCodeSession, now: string, readOnly: boolean): CodeSessionActionKind {
  if (session.registered) {
    if (readOnly) return "inscrit_lecture_seule";
    return now < session.unregisterUntil && now < session.start ? "inscrit" : "inscrit_clos";
  }
  if (session.start <= now) return "commencee";
  if (session.full) return "complet";
  return readOnly ? "indisponible" : "inscrire";
}

function SectionHeading() {
  return (
    <div>
      <p className="eyebrow mb-2">Formation théorique</p>
      <h2 className="text-xl leading-tight font-extrabold tracking-[-0.02em] text-ink sm:text-2xl lg:text-lg">
        <span className="text-brand">2.</span> Cours de code en salle
      </h2>
      <p className="mt-1 text-sm text-ink-muted">Choisissez une séance et inscrivez-vous selon les places disponibles.</p>
    </div>
  );
}

function Places({ session }: { session: StudentCodeSession }) {
  if (session.full) {
    return (
      <span className="inline-flex items-center gap-1.5 font-semibold text-warning">
        <CircleSlash className="size-4 shrink-0" aria-hidden />
        Complet
      </span>
    );
  }
  const remaining = remainingPlaces(session);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span className="text-ink tabular-nums">
        <span className="font-bold">{remaining}</span>/{session.capacity}
        <span className="sr-only"> places disponibles</span>
      </span>
      {remaining <= LAST_PLACES && <span className="text-xs font-semibold text-warning">Dernières places</span>}
    </span>
  );
}

/** « En cours » next to the date of a session that has started (it stays listed until its end). */
function InProgress({ session, now }: { session: StudentCodeSession; now: string }) {
  if (session.start > now) return null;
  return (
    <Badge tone="info" icon={Radio} className="ml-2 align-middle">
      En cours
    </Badge>
  );
}

function HeaderCell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <th scope="col" className={`px-3 pb-3 text-left text-[0.6875rem] font-bold tracking-[0.12em] text-ink-subtle uppercase ${className ?? ""}`}>
      {children}
    </th>
  );
}

/**
 * Section 2 of the student planning, « Cours de code en salle »: the school's upcoming code
 * sessions with their places and the student's registration. A table from `sm`, cards on a phone.
 * Code sessions do not use the driving-hours credit. Render inside <Suspense> with
 * <CodeSessionsSectionSkeleton />.
 */
export async function CodeSessionsSection() {
  const [data, readOnly] = await Promise.all([getCodeSessions(), isReadOnly()]);
  const { now, upcoming, unregisterHours } = data;
  const rows = upcoming.map((session) => ({
    session,
    kind: actionKind(session, now, readOnly),
    context: `${session.theme}, ${formatSessionStart(session.start)}`,
  }));

  return (
    <Card id="cours-code" className="scroll-mt-24 p-5 lg:p-3 xl:flex xl:flex-col">
      <SectionHeading />

      {readOnly && (
        <ReadOnlyNotice className="mt-5">
          Les inscriptions aux cours de code sont suspendues pour le moment. Pour toute demande, contactez votre auto-école.
        </ReadOnlyNotice>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="Aucune séance programmée pour le moment"
          description="Les prochains cours de code apparaîtront ici dès que l'auto-école les aura planifiés."
        />
      ) : (
        <>
          {/* Phone: one card per session. */}
          <ul className="mt-5 space-y-3 sm:hidden">
            {rows.map(({ session, kind, context }) => (
              <li key={session.id} className="rounded-2xl border border-line p-4">
                <p className="font-bold text-ink">
                  {formatSessionDay(session.start)} · {formatTimeRange(session.start, session.end)}
                  <InProgress session={session} now={now} />
                </p>
                <p className="mt-0.5 text-sm text-ink-muted">
                  {session.theme} · {formatSessionDuration(session.durationHours)}
                </p>
                <p className="mt-2 flex items-baseline gap-2 text-sm">
                  <span className="text-ink-muted">Places disponibles :</span>
                  <Places session={session} />
                </p>
                <div className="mt-3">
                  <CodeSessionAction sessionId={session.id} kind={kind} context={context} />
                </div>
              </li>
            ))}
          </ul>

          {/* From `sm`: the client's table. */}
          <div className="mt-5 hidden overflow-x-auto sm:block lg:mt-2 xl:flex-1">
            {/* On the planning the card matches the column beside it: the rows share the extra height. */}
            <table className="w-full text-sm xl:h-full">
              <caption className="sr-only">Prochains cours de code en salle et vos inscriptions</caption>
              <thead className="border-b border-line">
                <tr>
                  <HeaderCell className="pl-0 lg:pb-1">Date et heure</HeaderCell>
                  <HeaderCell className="lg:pb-1">Thème</HeaderCell>
                  <HeaderCell className="lg:pb-1">Places</HeaderCell>
                  <HeaderCell className="w-px pr-0 lg:pb-1">Action</HeaderCell>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ session, kind, context }) => (
                  <tr key={session.id} className="align-middle">
                    <td className="py-4 pr-3 lg:py-1.5">
                      <span className="font-semibold whitespace-nowrap text-ink">{formatSessionStart(session.start)}</span>
                      <InProgress session={session} now={now} />
                      <span className="block text-xs text-ink-subtle">{formatSessionDuration(session.durationHours)}</span>
                    </td>
                    <td className="px-3 py-4 lg:py-1.5">
                      <span className="font-medium text-ink">{session.theme}</span>
                      <span className="block text-xs text-ink-subtle">
                        {session.instructor.firstName} {session.instructor.lastName} · {session.room}
                      </span>
                    </td>
                    <td className="px-3 py-4 lg:py-1.5">
                      <Places session={session} />
                    </td>
                    <td className="whitespace-nowrap py-4 pl-3 lg:py-1.5">
                      <CodeSessionAction sessionId={session.id} kind={kind} context={context} size="sm" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className="mt-5 flex items-start gap-2 text-sm text-ink-muted lg:mt-2 lg:text-xs">
        <Info className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
        <span>
          Les cours de code ne sont pas décomptés de votre crédit d&apos;heures de conduite. Désinscription possible jusqu&apos;à{" "}
          {formatHours(unregisterHours)} avant la séance ; au-delà, contactez l&apos;agence.
        </span>
      </p>
    </Card>
  );
}

export function CodeSessionsSectionSkeleton() {
  return (
    <Card className="p-5">
      <LoadingLabel>Chargement des cours de code…</LoadingLabel>
      <Skeleton className="h-3 w-36" />
      <Skeleton className="mt-3 h-7 w-72 max-w-full" />
      <Skeleton className="mt-2 h-4 w-96 max-w-full" />
      <div className="mt-5 space-y-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-36 rounded-2xl sm:h-16" />
        ))}
      </div>
      <Skeleton className="mt-5 h-4 w-full max-w-xl" />
    </Card>
  );
}
