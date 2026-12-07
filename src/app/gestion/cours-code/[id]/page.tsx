import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ChevronLeft, ClipboardCheck, ShieldCheck, UserRound, Users } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { AttendanceToggle } from "@/features/cours-code/attendance-toggle";
import { attendanceCounts, formatSessionDuration, remainingPlaces } from "@/features/cours-code/session-meta";
import { AttendanceBadge, SheetStatus } from "@/features/cours-code/staff-session-list";
import { getCodeSessionsAdmin, getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { formatDateLong, formatDateShort, formatTime, formatTimeRange } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Feuille d'émargement" };

const ID = /^[\w-]{1,80}$/;

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line/80 bg-surface p-4 shadow-card">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-0.5 font-bold text-ink">{children}</dd>
    </div>
  );
}

async function SessionSheet({ params }: { params: PageProps<"/gestion/cours-code/[id]">["params"] }) {
  const { id } = await params;
  const user = await getStaffUser();
  if (!can(user, "planning.voir")) return <AccessDenied what="aux cours de code" />;
  if (!ID.test(id)) notFound();
  const [admin, readOnly] = await Promise.all([getCodeSessionsAdmin(), isReadOnly()]);
  const session = [...admin.upcoming, ...admin.past].find((s) => s.id === id);
  if (!session) notFound();

  const started = session.start <= admin.now;
  const canSign = started && can(user, "planning.gerer") && !readOnly;
  const canOpenFiles = can(user, "eleves.voir");
  const counts = attendanceCounts(session.attendees);
  const remaining = remainingPlaces(session);

  return (
    <>
      <PageHeader
        eyebrow="Feuille d'émargement"
        title={session.theme}
        description={`${formatDateLong(session.start)} · ${formatTimeRange(session.start, session.end)} · ${formatSessionDuration(session.durationHours)}`}
      />

      <div className="space-y-6">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Detail label="Moniteur">
            {session.instructor.firstName} {session.instructor.lastName}
          </Detail>
          <Detail label="Salle">
            {session.room} · {session.office}
          </Detail>
          <Detail label="Inscrits">
            <span className="tabular-nums">
              {session.registeredCount}/{session.capacity}
            </span>{" "}
            <span className="font-normal text-ink-muted">· {remaining === 0 ? "complet" : `${remaining} ${remaining > 1 ? "places libres" : "place libre"}`}</span>
          </Detail>
        </dl>

        <Card>
          <CardHeader
            title="Émargement"
            description={
              started
                ? `${counts.present} ${counts.present > 1 ? "présents" : "présent"} · ${counts.absent} ${counts.absent > 1 ? "absents" : "absent"} · ${counts.pending} à renseigner`
                : `${counts.total} ${counts.total > 1 ? "élèves inscrits" : "élève inscrit"}`
            }
            icon={<ClipboardCheck className="size-5" aria-hidden />}
            action={
              started && counts.total > 0 ? (
                <span className="hidden sm:inline-flex">
                  <SheetStatus session={session} />
                </span>
              ) : undefined
            }
          />
          <CardBody className="space-y-4">
            {!started && (
              <Alert tone="info" title="Feuille d'émargement pas encore ouverte">
                Elle s&apos;ouvre au début de la séance, {formatDateLong(session.start).toLowerCase()} à {formatTime(session.start)}. Les élèves
                peuvent encore s&apos;inscrire ou se désinscrire depuis leur planning.
              </Alert>
            )}
            {started && readOnly && can(user, "planning.gerer") && <ReadOnlyNotice />}

            {session.attendees.length === 0 ? (
              <EmptyState
                icon={Users}
                title="Aucun élève inscrit sur la feuille"
                description="Les élèves s'inscrivent depuis la section « Cours de code en salle » de leur planning."
              />
            ) : (
              <ul className="grid gap-2 xl:grid-cols-2">
                {session.attendees.map((a) => (
                  <li key={a.studentId} className="flex flex-col gap-3 rounded-2xl border border-line p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
                        <UserRound className="size-5" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">
                          {canOpenFiles ? (
                            <Link href={`/gestion/eleves/${a.studentId}`} className="underline-offset-2 hover:text-brand hover:underline">
                              {a.name}
                            </Link>
                          ) : (
                            a.name
                          )}
                        </p>
                        <p className="text-sm text-ink-subtle">Inscrit le {formatDateShort(a.registeredAt)}</p>
                      </div>
                    </div>
                    {canSign ? (
                      <AttendanceToggle sessionId={session.id} studentId={a.studentId} studentName={a.name} attendance={a.attendance} />
                    ) : (
                      <AttendanceBadge attendance={a.attendance} started={started} />
                    )}
                  </li>
                ))}
              </ul>
            )}

            {session.unlistedCount > 0 && (
              <p className="text-sm text-ink-muted">
                + {session.unlistedCount} {session.unlistedCount > 1 ? "places réservées" : "place réservée"} à l&apos;agence, hors feuille
                d&apos;émargement.
              </p>
            )}

            <p className="flex items-start gap-2 rounded-2xl bg-subtle p-4 text-sm text-ink-muted">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              <span>
                La feuille d&apos;émargement prouve l&apos;assiduité de l&apos;élève : elle sert de justificatif auprès des financeurs (CPF,
                France Travail) et lors de l&apos;audit Qualiopi. Chaque présence est enregistrée dès que vous la pointez.
              </span>
            </p>
          </CardBody>
        </Card>
      </div>
    </>
  );
}

function SessionSheetSkeleton() {
  return (
    <div>
      <LoadingLabel>Chargement de la feuille d&apos;émargement…</LoadingLabel>
      <Skeleton className="mb-2 h-3 w-40" />
      <Skeleton className="mb-2 h-9 w-80 max-w-full" />
      <Skeleton className="mb-8 h-5 w-96 max-w-full" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[4.75rem] rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mt-6 h-[32rem] rounded-3xl" />
    </div>
  );
}

export default function GestionCodeSessionPage({ params }: PageProps<"/gestion/cours-code/[id]">) {
  return (
    <>
      <Link
        href="/gestion/cours-code"
        className="-ml-2 mb-3 inline-flex h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-ink-muted hover:bg-subtle hover:text-ink"
      >
        <ChevronLeft className="size-4" aria-hidden />
        Cours de code
      </Link>
      <Suspense fallback={<SessionSheetSkeleton />}>
        <SessionSheet params={params} />
      </Suspense>
    </>
  );
}
