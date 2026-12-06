import { ShieldCheck } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getRolePermissions, getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { PermissionsForm } from "./permissions-form";

/**
 * « Rôles et permissions » (D02, dashboard D20): the configurable rights of the Gérant and
 * Assistante profiles in two groups (« Planning », « Tableau de bord et finances »), one row per
 * right with its explanation. Needs "equipe.gerer" (the gérant who manages the accounts); nothing
 * for the others. Anchor #droits. Render inside <Suspense>.
 */
export async function PermissionsSection() {
  const user = await getStaffUser();
  if (!can(user, "equipe.gerer")) return null;
  const matrix = await getRolePermissions();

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
        </CardBody>
      </Card>
    </section>
  );
}

export function PermissionsSectionSkeleton() {
  return (
    <Card className="p-5 sm:p-6">
      <LoadingLabel>Chargement des rôles et permissions…</LoadingLabel>
      <Skeleton className="h-6 w-56" />
      <Skeleton className="mt-2 h-4 w-[30rem] max-w-full" />
      <Skeleton className="mt-6 h-[166rem] w-full rounded-2xl sm:h-[87rem]" />
    </Card>
  );
}
