import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { DocumentForm } from "@/features/administratif/devis/document-form";
import { LIST_PATH } from "@/features/administratif/devis/meta";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { QUOTE_FROM_EVALUATION } from "@/features/evaluation/staff/meta";
import { evaluationQuotePrefill } from "@/features/evaluation/staff/quote-prefill";
import { getBillingFormOptions, getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Nouveau devis ou facture" };

type SearchParams = PageProps<"/gestion/administratif/devis-factures/nouveau">["searchParams"];

const ID = /^[\w-]{1,64}$/;
const kindOf = (value: unknown) => (value === "facture" ? "facture" : "devis");

async function Title({ searchParams }: { searchParams: SearchParams }) {
  return <>{kindOf((await searchParams).type) === "facture" ? "Nouvelle facture" : "Nouveau devis"}</>;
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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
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
 * &depuis=evaluation, the quote starts from the student's signed starting evaluation.
 */
export default function NewDocumentPage({ searchParams }: PageProps<"/gestion/administratif/devis-factures/nouveau">) {
  return (
    <>
      <Link
        href={LIST_PATH}
        className="-ml-2 mb-2 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-subtle hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Devis et factures
      </Link>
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
