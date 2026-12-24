import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DepositForm } from "@/features/administratif/devis/deposit-form";
import { DocumentForm } from "@/features/administratif/devis/document-form";
import { LIST_PATH } from "@/features/administratif/devis/meta";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { QUOTE_FROM_EVALUATION } from "@/features/evaluation/staff/meta";
import { evaluationQuotePrefill } from "@/features/evaluation/staff/quote-prefill";
import { getBillingFormOptions, getDepositOffer, getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Nouveau devis ou facture" };

type SearchParams = PageProps<"/gestion/administratif/devis-factures/nouveau">["searchParams"];

const ID = /^[\w-]{1,64}$/;
const kindOf = (value: unknown) => (value === "facture" ? "facture" : "devis");
const isDeposit = (params: Awaited<SearchParams>) => params.type === "facture" && params.acompte === "1";

async function Title({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  return <>{isDeposit(params) ? "Facture d'acompte" : kindOf(params.type) === "facture" ? "Nouvelle facture" : "Nouveau devis"}</>;
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const user = await getStaffUser();
  if (!can(user, "administratif.gerer")) return <AccessDenied what="aux devis et factures" />;
  if (await isReadOnly()) {
    return <ReadOnlyNotice>L&apos;abonnement de l&apos;auto-école est impayé : aucun devis ni aucune facture ne peut être émis. Les documents existants restent consultables et téléchargeables.</ReadOnlyNotice>;
  }
  const [params, options] = await Promise.all([searchParams, getBillingFormOptions()]);
  const kind = kindOf(params.type);
  const eleve = typeof params.eleve === "string" && ID.test(params.eleve) ? params.eleve : undefined;
  if (eleve && isDeposit(params)) {
    const offer = await getDepositOffer(eleve);
    if (offer.ok) return <DepositForm offer={offer.data} />;
    return <Alert tone="warning" title="Facture d'acompte impossible" action={<ButtonLink href={`/gestion/eleves/${eleve}?onglet=dossier`} variant="secondary">Retour au dossier</ButtonLink>}>{offer.error}</Alert>;
  }
  // « Préparer le devis » from the signed starting evaluation (?depuis=evaluation): the API picks
  // the catalogue formula; nothing about it is read from the URL.
  const prefill =
    kind === "devis" && eleve && params.depuis === QUOTE_FROM_EVALUATION && can(user, "eleves.voir")
      ? await evaluationQuotePrefill(eleve)
      : undefined;
  // Remounted per kind: switching from a quote to an invoice starts from a clean form.
  return (
    <DocumentForm
      key={kind}
      kind={kind}
      options={options}
      preselectedClientId={eleve}
      evaluationPrefill={prefill}
      canEditIdentity={can(user, "identite.gerer")}
    />
  );
}

function FormSkeleton() {
  return (
    <div className="grid items-start gap-4 lg:gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <LoadingLabel>Chargement du formulaire…</LoadingLabel>
      <div className="space-y-6">
        <Skeleton className="h-[26rem] rounded-3xl" />
        <Skeleton className="h-[30rem] rounded-3xl" />
      </div>
      <Skeleton className="h-80 rounded-3xl" />
    </div>
  );
}

/**
 * New quote (?type=devis, default) or invoice (?type=facture), optionally for ?eleve=<id>; with
 * &depuis=evaluation, the quote starts from the student's signed starting evaluation; with
 * &acompte=1, the invoice is the « facture d'acompte » of their contract.
 */
export default function NewDocumentPage({ searchParams }: PageProps<"/gestion/administratif/devis-factures/nouveau">) {
  return (
    <>
      <BackLink href={LIST_PATH}>Devis et factures</BackLink>
      <PageHeader
        eyebrow="Administratif"
        title={
          <Suspense fallback={<Skeleton inline className="h-[1em] w-64 max-w-full" />}>
            <Title searchParams={searchParams} />
          </Suspense>
        }
        description="Le client, la date et les lignes : l'en-tête et les mentions légales viennent des réglages de l'auto-école."
      />
      <Suspense fallback={<FormSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
