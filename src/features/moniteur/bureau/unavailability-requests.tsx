// « Mes indisponibilités » of the Terrain view (/moniteur/indisponibilites, M8): the instructor no
// longer blocks the planning directly, he sends a request that the secretariat validates (the
// leave is then created and the lessons to move are listed for the office). Same form and list as
// the Bureau's tab 4, restricted to unavailabilities.

import Link from "next/link";
import { CalendarOff, ChevronRight, Hourglass } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { getInstructorSecretariat } from "@/lib/api/moniteur";
import { isReadOnly } from "@/lib/api/subscription-status";
import { dayKey } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import { getTenant } from "@/lib/tenant";
import { secretariatHref } from "./params";
import { RequestForm } from "./request-form";
import { RequestItem } from "./secretariat-tab";

/** The request form card and the requests still waiting. Render inside <Suspense> after the "planning.voir" check. */
export async function UnavailabilityRequests() {
  const [{ now, requests }, readOnly, tenant] = await Promise.all([getInstructorSecretariat(), isReadOnly(), getTenant()]);
  const today = dayKey(now);
  const waiting = requests.filter((r) => r.kind === "indisponibilite" && r.status === "en_attente");
  const decided = requests.filter((r) => r.kind === "indisponibilite" && r.status !== "en_attente").slice(0, 3);

  return (
    <>
      <Card>
        <CardHeader
          icon={<CalendarOff className="size-5" aria-hidden />}
          title="Demander une indisponibilité"
          description="Le secrétariat valide votre demande, bloque la période sur votre planning et déplace les leçons déjà prévues."
        />
        <CardBody>
          {readOnly ? (
            <ReadOnlyNotice>
              L&apos;espace de l&apos;auto-école est en lecture seule : aucune demande ne peut être envoyée en ligne pour le moment.
              Prévenez l&apos;accueil{tenant?.phone ? ` au ${tenant.phone}` : ""}.
            </ReadOnlyNotice>
          ) : (
            <RequestForm students={[]} today={today} defaultDay={addDays(today, 1)} defaultKind="indisponibilite" lockedKind="indisponibilite" />
          )}
        </CardBody>
      </Card>

      <section aria-labelledby="indispos-demandes">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="indispos-demandes" className="text-lg font-extrabold tracking-[-0.02em] text-ink">
            Mes demandes
          </h2>
          <Link
            href={secretariatHref({ kind: "indisponibilite" })}
            className="-mx-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft"
          >
            Toutes mes demandes (vue Bureau)
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
        {waiting.length === 0 && decided.length === 0 ? (
          <p className="flex items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-ink-muted">
            <Hourglass className="size-4 text-ink-subtle" aria-hidden />
            Aucune demande d&apos;indisponibilité en cours.
          </p>
        ) : (
          <ul className="space-y-3">
            {[...waiting, ...decided].map((request) => (
              <li key={request.id}>
                <RequestItem request={request} now={now} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export function UnavailabilityRequestsSkeleton() {
  return (
    <div className="space-y-8">
      <Card className="p-5 sm:p-6">
        <LoadingLabel>Chargement de vos demandes…</LoadingLabel>
        <Skeleton className="h-6 w-64" />
        <Skeleton className="mt-2 h-4 w-full" />
        <div className="mt-5 space-y-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-19 rounded-xl" />
          ))}
        </div>
        <Skeleton className="mt-4 h-12 w-full rounded-xl" />
      </Card>
      <div>
        <Skeleton className="mb-3 h-6 w-40" />
        <Skeleton className="h-32 rounded-2xl" />
      </div>
    </div>
  );
}
