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
import { DOCUMENT_NUMBER_PATTERN, LIST_PATH, staffDocumentHref } from "@/features/administratif/devis/meta";
import { QuoteEditor } from "@/features/administratif/devis/quote-editor";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { getBillingFormOptions, getDepositOffer, getQuoteDraft, getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { can } from "@/lib/permissions";
import { emptyQuoteDraft, quoteFor, refit, withFileEvaluation } from "@/lib/quote-rules";
import { getTenant } from "@/lib/tenant";
import type { BillingFormOptions } from "@/lib/types";

export const metadata: Metadata = { title: "Nouveau devis ou facture" };

type SearchParams = PageProps<"/gestion/administratif/devis-factures/nouveau">["searchParams"];

const ID = /^[\w-]{1,64}$/;
const kindOf = (value: unknown) => (value === "facture" ? "facture" : "devis");
const isDeposit = (params: Awaited<SearchParams>) => params.type === "facture" && params.acompte === "1";

async function Title({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  if (kindOf(params.type) === "devis" && typeof params.devis === "string") return <>Devis {params.devis.slice(0, 20)}</>;
  return <>{isDeposit(params) ? "Facture d'acompte" : kindOf(params.type) === "facture" ? "Nouvelle facture" : "Nouveau devis"}</>;
}

/** What the editor starts from: a draft, or a new quote for a student, whose evaluation decides the formula. */
async function quoteStart(params: Awaited<SearchParams>, options: BillingFormOptions) {
  const student = (id: unknown) => options.clients.find((c) => c.kind === "eleve" && c.id === id);
  if (typeof params.devis === "string") {
    const draft = DOCUMENT_NUMBER_PATTERN.test(params.devis) ? await getQuoteDraft(params.devis) : null;
    if (!draft) return null;
    if (draft.clientKind !== "eleve") return { number: params.devis, initial: draft };
    const found = student(draft.clientRef)?.file?.evaluation ?? null;
    const initial = withFileEvaluation(draft, found);
    return {
      number: params.devis,
      // What was typed in a draft stays: only an empty one gets the formula of the evaluation.
      initial: draft.lines.length === 0 ? refit(initial, draft, options.formulas) : initial,
      notice: found && !draft.evaluation.source ? "L'évaluation de départ de l'élève est maintenant rattachée au devis." : undefined,
    };
  }
  const wanted = typeof params.formule === "string" ? params.formule : undefined;
  const chosen = student(params.eleve);
  return { number: null, wanted, initial: chosen ? quoteFor(chosen, options, wanted) : emptyQuoteDraft(options.today, options.defaultQuoteValidityDays) };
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
  if (kind === "facture") return <DocumentForm options={options} preselectedClientId={eleve} canEditIdentity={can(user, "identite.gerer")} />;
  const [start, tenant] = await Promise.all([quoteStart(params, options), getTenant()]);
  if (!start) {
    // Created or signed meanwhile (a link kept, « Précédent »): its page has the actions left.
    const known = typeof params.devis === "string" && DOCUMENT_NUMBER_PATTERN.test(params.devis);
    return (
      <Alert tone="warning" title="Ce devis n'est pas un brouillon" action={<ButtonLink href={known ? staffDocumentHref(params.devis as string) : LIST_PATH} variant="secondary">{known ? "Ouvrir le devis" : "Retour aux devis"}</ButtonLink>}>
        Il a déjà été créé, ou n&apos;existe plus. Pour le corriger, ouvrez-le puis choisissez « Modifier » ou « Dupliquer ».
      </Alert>
    );
  }
  // The key: each opening starts from what was just read, never from an editor left open behind another page.
  return (
    <QuoteEditor
      key={options.now}
      options={options}
      {...start}
      schoolName={tenant?.name ?? options.issuer.legalName}
      initials={tenant?.logoInitials ?? ""}
      canDiscount={user.role === "gerant"}
      canEditIdentity={can(user, "identite.gerer")}
      canEvaluate={can(user, "eleves.gerer")}
      canPlan={can(user, "planning.gerer")}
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
 * New quote (?type=devis, default) or invoice (?type=facture), optionally for ?eleve=<id>. A quote:
 * &formule=<id> is the formula of a shortcut, taken if the evaluation leads to it, &devis=<number>
 * opens a draft again. An invoice: with
 * &acompte=1, the invoice is the « facture d'acompte » of their contract.
 */
export default function NewDocumentPage({ searchParams }: PageProps<"/gestion/administratif/devis-factures/nouveau">) {
  return (
    <>
      <BackLink href={LIST_PATH}>Devis et factures</BackLink>
      <PageHeader
        className="print:hidden"
        eyebrow="Administratif"
        title={
          <Suspense fallback={<Skeleton inline className="h-[1em] w-64 max-w-full" />}>
            <Title searchParams={searchParams} />
          </Suspense>
        }
      />
      <Suspense fallback={<FormSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
