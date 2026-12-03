import { CalendarX, Tags } from "lucide-react";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getContractDefaults, getRules, getStaffUser } from "@/lib/api/gestion";
import { formatHours } from "@/lib/format";
import { can } from "@/lib/permissions";
import { ContractDefaultsForm } from "./tarifs-form";

/**
 * « Tarifs hors forfait » (C6 / C12): unit prices outside the package and the default duration
 * copied into each new contract. Nothing for the people without "tarifs.gerer" (the API refuses
 * them anyway). Render inside <Suspense>.
 */
export async function ContractDefaultsSection() {
  const user = await getStaffUser();
  if (!can(user, "tarifs.gerer")) return null;
  const canRules = can(user, "regles.gerer");
  const [defaults, rules] = await Promise.all([getContractDefaults(), canRules ? getRules() : Promise.resolve(null)]);

  return (
    <section id="tarifs-hors-forfait" aria-labelledby="tarifs-hors-forfait-titre" className="scroll-mt-24">
      <Card>
        <CardHeader
          title={<span id="tarifs-hors-forfait-titre">Tarifs hors forfait et contrat</span>}
          description="Les valeurs proposées par défaut sur chaque nouveau contrat de formation."
          icon={<Tags className="size-5" aria-hidden />}
        />
        <CardBody className="space-y-5">
          <ContractDefaultsForm defaults={defaults} />
          {rules && (
            <p className="flex items-start gap-2 rounded-2xl bg-subtle/70 p-4 text-sm text-ink-muted">
              <CalendarX className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
              <span>
                Les conditions d&apos;annulation du contrat reprennent les règles de réservation : annulation gratuite jusqu&apos;à{" "}
                <strong className="font-semibold text-ink">{formatHours(rules.booking.freeCancellationHours)}</strong> avant la leçon.{" "}
                <Link href="#regles" className="font-semibold text-brand underline-offset-2 hover:underline">
                  Modifier les règles
                </Link>
              </span>
            </p>
          )}
        </CardBody>
      </Card>
    </section>
  );
}

export function ContractDefaultsSectionSkeleton() {
  return (
    <Card className="p-5 sm:p-6">
      <LoadingLabel>Chargement des tarifs hors forfait…</LoadingLabel>
      <Skeleton className="h-6 w-64 max-w-full" />
      <Skeleton className="mt-2 h-4 w-96 max-w-full" />
      <Skeleton className="mt-6 h-[60rem] w-full rounded-2xl lg:h-[36rem]" />
    </Card>
  );
}
