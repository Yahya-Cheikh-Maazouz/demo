import { BadgeCheck, Building2, CircleAlert, CircleCheck, Image as ImageIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getSchoolCompliance, getSchoolIdentity, getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { getTenant } from "@/lib/tenant";
import { IdentityForm } from "./identite-form";
import { LabelsForm, LogoForm } from "./identite-images";

/**
 * "Identité de l'auto-école": raison sociale, numbers and contacts, entered once by
 * the gérant and printed on every quote, invoice and contract. Nothing for the people without the
 * right (the API refuses them anyway). Render inside <Suspense>.
 */
export async function IdentitySection() {
  const user = await getStaffUser();
  if (!can(user, "identite.gerer")) return null;
  const [identity, compliance] = await Promise.all([getSchoolIdentity(), getSchoolCompliance()]);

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
      </section>
  );
}

/** « Image & labels »: what the documents show around the identity. */
export async function ImageSection() {
  const [identity, tenant] = await Promise.all([getSchoolIdentity(), getTenant()]);
  return (
      <section id="image" aria-label="Image et labels" className="scroll-mt-24">
        <div className="grid items-start gap-4 xl:grid-cols-2">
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
