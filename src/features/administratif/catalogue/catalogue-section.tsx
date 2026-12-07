import { Disclosure } from "@/components/ui/disclosure";
import { ListChecks } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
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
    <Disclosure title="Catalogue des formules">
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
    </Disclosure>
  );
}
