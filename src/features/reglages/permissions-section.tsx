import { ShieldCheck } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getOffices, getRolePermissions, getStaffUser, getTeam } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { PermissionsForm } from "./permissions-form";
import { ComptableAccessPanel } from "./comptable-access-panel";

/**
 * « Rôles et permissions » (D02, dashboard D20): configurable rights of the Gérant and Assistante
 * profiles, selected by module. Needs "equipe.gerer"; nothing
 * for the others. Anchor #droits. Render inside <Suspense>.
 */
export async function PermissionsSection() {
  const user = await getStaffUser();
  if (!can(user, "equipe.gerer")) return null;
  const [matrix, members, offices] = await Promise.all([getRolePermissions(), getTeam(), getOffices()]);

  return (
      <section id="droits" aria-labelledby="droits-titre" className="scroll-mt-24">
        <Card>
          <CardHeader
            title={<span id="droits-titre">Rôles et permissions</span>}
            description="Ce que le gérant et l'assistante peuvent faire dans le planning et voir sur le tableau de bord. Les deux profils ont les mêmes droits par défaut."
            icon={<ShieldCheck className="size-5" aria-hidden />}
          />
          <CardBody>
            <PermissionsForm matrix={matrix} />
            <ComptableAccessPanel members={members} offices={offices} invitationsAvailable={process.env.NODE_ENV !== "production"} />
          </CardBody>
        </Card>
      </section>
  );
}
