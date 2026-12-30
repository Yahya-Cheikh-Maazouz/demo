import { BadgeCheck, CircleAlert, CircleCheck, FileCheck2 } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getSchoolCompliance, getSchoolIdentity, getStaffUser } from "@/lib/api/gestion";
import { getTeachingAuthorizations } from "@/lib/api/closings";
import { can } from "@/lib/permissions";
import { AuthorizationsForm } from "./autorisations-form";
import { ComplianceForm } from "./conformite-form";

/** Missing items saved with the identity form (the representative), not with this one. */
const IN_IDENTITY = new Set(["Nom du responsable", "Fonction du responsable"]);

/** « 1 à compléter », « 3 à compléter ». */
export function missingLabel(count: number): string {
  return `${count} à compléter`;
}

/**
 * « Conformité » (C12): the mentions the training contract needs besides the identity. Its
 * counter and list of missing items come from the API (SchoolCompliance.missing). Never part of
 * the identity's « Complète » (quotes and invoices). Nothing for the people without
 * "identite.gerer". Render inside <Suspense>.
 */
export async function ComplianceSection() {
  const user = await getStaffUser();
  if (!can(user, "identite.gerer")) return null;
  const [compliance, identity, authorizations] = await Promise.all([getSchoolCompliance(), getSchoolIdentity(), getTeachingAuthorizations()]);
  const missing = compliance.missing;

  return (
      <section id="conformite" aria-labelledby="conformite-titre" className="scroll-mt-24">
        <Card>
          <CardHeader
            title={<span id="conformite-titre">Conformité</span>}
            description="Agrément, assurance, garantie financière et médiateur : les mentions obligatoires du contrat de formation."
            icon={<FileCheck2 className="size-5" aria-hidden />}
            action={
              missing.length === 0 ? (
                <Badge tone="success" icon={CircleCheck}>
                  Complète
                </Badge>
              ) : (
                <Badge tone="warning" icon={CircleAlert}>
                  {missingLabel(missing.length)}
                </Badge>
              )
            }
          />
          <CardBody className="space-y-5">
            {missing.length > 0 && (
              <Alert tone="warning" title={missing.length > 1 ? `${missing.length} informations à vérifier` : "Une information à vérifier"}>
                <p>Sans elles, un contrat reste incomplet et ne peut pas passer à la signature. Les devis et factures ne sont pas bloqués.</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {missing.map((item) => (
                    <li key={item}>
                      {item}
                      {IN_IDENTITY.has(item) && (
                        <>
                          {" "}
                          —{" "}
                          <Link href="/gestion/reglages?section=identite#identite" className="font-semibold text-brand underline-offset-2 hover:underline">
                            à saisir dans l&apos;identité
                          </Link>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </Alert>
            )}
            <ComplianceForm compliance={compliance} approvalNumber={identity.approvalNumber} />
          </CardBody>
        </Card>
        {authorizations.length > 0 && (
          <Card className="mt-3">
            <CardHeader
              title="Autorisations d'enseigner"
              description="Rattachées à chaque séance clôturée sur la tablette. Une séance déjà clôturée garde l'autorisation de sa date."
              icon={<BadgeCheck className="size-5" aria-hidden />}
            />
            <CardBody>
              <AuthorizationsForm values={authorizations} />
            </CardBody>
          </Card>
        )}
      </section>
  );
}
