import { ListChecks } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getFormulaCatalogue, getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { FormulaCatalogue } from "./formula-catalogue";

/**
 * "Catalogue des formules" of the settings, for the people who manage the tariffs. Nothing for
 * the others (the API refuses them anyway). Render inside <Suspense>.
 */
export async function CatalogueSection() {
  const user = await getStaffUser();
  if (!can(user, "tarifs.gerer")) return null;
  const { formulas, packages, defaultVatRate } = await getFormulaCatalogue();
  return (
    <section id="formules" aria-labelledby="formules-titre" className="scroll-mt-24">
      <Card>
        <CardHeader
          title={<span id="formules-titre">Catalogue des formules</span>}
          description="Vos forfaits et prestations, proposés sur les devis, les factures et les contrats de formation. Montants calculés ligne par ligne, arrondis au centime, puis additionnés."
          icon={<ListChecks className="size-5" aria-hidden />}
        />
        <CardBody>
          <FormulaCatalogue formulas={formulas} packages={packages} defaultVatRate={defaultVatRate} />
        </CardBody>
      </Card>
    </section>
  );
}

export function CatalogueSectionSkeleton() {
  return (
    <Card className="p-5 sm:p-6">
      <LoadingLabel>Chargement du catalogue des formules…</LoadingLabel>
      <Skeleton className="h-6 w-56" />
      <Skeleton className="mt-2 h-4 w-96 max-w-full" />
      <Skeleton className="mt-6 h-16 w-full rounded-2xl sm:max-w-lg" />
      <Skeleton className="mt-4 h-20 w-full rounded-xl" />
      <div className="mt-4 space-y-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-48 w-full rounded-2xl sm:h-40" />
        ))}
      </div>
    </Card>
  );
}
