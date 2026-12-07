import { Disclosure } from "@/components/ui/disclosure";
import { ScrollText, SlidersHorizontal } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getAuditLog, getRules, getStaffUser } from "@/lib/api/gestion";
import { formatDate, formatTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import { RulesForm } from "./regles-form";

const JOURNAL_LIMIT = 6;

/**
 * « Réservations et annulations »: the booking and cancellation rules students book with, and the
 * latest changes from the audit journal. Nothing for the people without "regles.gerer" (the API
 * refuses them anyway). Render inside <Suspense>.
 */
export async function RulesSection() {
  const user = await getStaffUser();
  if (!can(user, "regles.gerer")) return null;
  const [rules, journal] = await Promise.all([getRules(), getAuditLog(["regles"])]);
  const latest = journal.slice(0, JOURNAL_LIMIT);

  return (
    <Disclosure title="Réservations et annulations">
      <section id="regles" aria-labelledby="regles-titre" className="scroll-mt-24 space-y-6">
        <Card>
          <CardHeader
            title={<span id="regles-titre">Réservations et annulations</span>}
            description="Les règles que l'élève suit quand il réserve ou annule en ligne, et le contrôle selon ses paiements. L'agence peut toujours réserver pour lui."
            icon={<SlidersHorizontal className="size-5" aria-hidden />}
          />
          <CardBody>
            <RulesForm rules={rules} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            as="h3"
            title="Dernières modifications des règles"
            description="Journal des changements : qui a modifié quoi, et quand."
            icon={<ScrollText className="size-5" aria-hidden />}
          />
          <CardBody>
            {latest.length === 0 ? (
              <p className="text-sm text-ink-muted">Aucune modification pour l&apos;instant : les règles sont celles de l&apos;ouverture du compte.</p>
            ) : (
              <ol className="divide-y divide-line">
                {latest.map((entry) => (
                  <li key={entry.id} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:gap-4">
                    <span className="shrink-0 text-sm text-ink-subtle tabular-nums sm:w-44">
                      <time dateTime={entry.at}>
                        {formatDate(entry.at)} · {formatTime(entry.at)}
                      </time>
                    </span>
                    <span className="min-w-0 flex-1 text-sm text-ink">{entry.summary}</span>
                    <span className="shrink-0 text-sm text-ink-muted">{entry.actor}</span>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </section>
    </Disclosure>
  );
}
