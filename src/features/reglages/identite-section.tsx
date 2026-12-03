import { BadgeCheck, Building2, CircleAlert, CircleCheck, Image as ImageIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getSchoolCompliance, getSchoolIdentity, getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { getTenant } from "@/lib/tenant";
import { IdentityForm } from "./identite-form";
import { LabelsForm, LogoForm } from "./identite-images";

/**
 * "Identité de l'auto-école": raison sociale, numbers, contacts, logo and labels, entered once by
 * the gérant and printed on every quote, invoice and contract. Nothing for the people without the
 * right (the API refuses them anyway). Render inside <Suspense>.
 */
export async function IdentitySection() {
  const user = await getStaffUser();
  if (!can(user, "identite.gerer")) return null;
  const [identity, compliance, tenant] = await Promise.all([getSchoolIdentity(), getSchoolCompliance(), getTenant()]);

  return (
    <section id="identite" aria-labelledby="identite-titre" className="scroll-mt-24 space-y-6">
      <Card>
        <CardHeader
          title={<span id="identite-titre">Identité de l&apos;auto-école</span>}
          description="Saisie une seule fois, reprise sur chaque devis, facture et contrat : plus rien à retaper."
          icon={<Building2 className="size-5" aria-hidden />}
          action={
            identity.complete ? (
              <Badge tone="success" icon={CircleCheck}>
                Complète
              </Badge>
            ) : (
              <Badge tone="warning" icon={CircleAlert}>
                À compléter
              </Badge>
            )
          }
        />
        <CardBody>
          <IdentityForm
            identity={identity}
            representative={{ name: compliance.representativeName, role: compliance.representativeRole }}
          />
        </CardBody>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            as="h3"
            title="Logo"
            description="En haut de vos devis, factures et contrats."
            icon={<ImageIcon className="size-5" aria-hidden />}
          />
          <CardBody>
            <LogoForm logoUrl={identity.logoUrl} initials={tenant?.logoInitials ?? ""} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            as="h3"
            title="Labels et certifications"
            description="Imprimés en bas de vos documents, au-dessus des mentions légales."
            icon={<BadgeCheck className="size-5" aria-hidden />}
          />
          <CardBody>
            <LabelsForm certifications={identity.certifications} />
          </CardBody>
        </Card>
      </div>
    </section>
  );
}

export function IdentitySectionSkeleton() {
  return (
    <div className="space-y-6">
      <LoadingLabel>Chargement de l&apos;identité de l&apos;auto-école…</LoadingLabel>
      <Card className="p-5 sm:p-6">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        <Skeleton className="mt-6 h-[178rem] w-full rounded-2xl lg:h-[111rem]" />
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        <Skeleton className="h-[26rem] rounded-3xl" />
        <Skeleton className="h-[26rem] rounded-3xl" />
      </div>
    </div>
  );
}
