import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { PrintButton } from "@/components/ui/print-button";
import { Skeleton } from "@/components/ui/skeleton";
import { AutoPrint } from "@/features/administratif/devis/auto-print";
import { DocumentActions } from "@/features/administratif/devis/document-actions";
import { BillingDocumentSkeleton, BillingDocumentView } from "@/features/administratif/devis/document-view";
import { actionTarget, DOCUMENT_NUMBER_PATTERN, KIND_LABEL, LIST_PATH } from "@/features/administratif/devis/meta";
import { getBillingDocument, getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { can } from "@/lib/permissions";
import { getTenant } from "@/lib/tenant";
import type { BillingDocument } from "@/lib/types";

type Props = PageProps<"/gestion/administratif/devis-factures/[numero]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { numero } = await params;
  return { title: DOCUMENT_NUMBER_PATTERN.test(numero) ? numero : "Document" };
}

// The staff shell (side bar, top bar, tab bar) is outside this route: hide it when printing, only
// while this page is displayed.
const PRINT_CSS = `@media print{
@page{size:A4;margin:14mm}
body:has([data-billing-page]){background:none}
body:has([data-billing-page]) :is(aside,header,nav):not([data-billing-page] *){display:none!important}
body:has([data-billing-page]) main{max-width:none!important;padding:0!important}
}`;

/** The document, or null without the right; notFound() when it does not exist in this school. */
const loadDocument = cache(async (number: string): Promise<BillingDocument | null> => {
  const user = await getStaffUser();
  if (!can(user, "administratif.gerer")) return null;
  if (!DOCUMENT_NUMBER_PATTERN.test(number)) notFound();
  const doc = await getBillingDocument(number);
  if (!doc) notFound();
  return doc;
});

function createdMessage(doc: BillingDocument): { title: string; text: string } {
  if (doc.kind === "devis") {
    return {
      title: `Devis ${doc.number} ${doc.status === "brouillon" ? "enregistré en brouillon" : "créé"}`,
      text:
        doc.client.kind === "manuel"
          ? "Téléchargez-le pour le remettre au client et le faire signer « Bon pour accord »."
          : "Envoyez-le à l'élève pour qu'il le retrouve dans son espace, ou téléchargez-le pour le faire signer à l'agence.",
    };
  }
  if (doc.kind === "avoir") {
    return {
      title: `Facture ${doc.invoiceNumber} annulée : avoir ${doc.number} émis`,
      text: "L'avoir reprend la facture avec des montants opposés. La facture reste dans la liste, marquée « Annulée » (cochez « Afficher les factures annulées »). Téléchargez l'avoir pour le remettre au client : un élève le retrouve aussi dans son espace.",
    };
  }
  return {
    title: doc.quoteNumber ? `Facture ${doc.number} créée à partir du devis ${doc.quoteNumber}` : `Facture ${doc.number} émise`,
    text: "Elle porte le numéro suivant de la numérotation de l'auto-école et ne se modifie plus. Envoyez-la ou téléchargez-la.",
  };
}

async function Toolbar({ number, created, print }: { number: Promise<string>; created: Promise<boolean>; print: Promise<boolean> }) {
  const doc = await loadDocument(await number);
  if (!doc) return null;
  const fileName = `${KIND_LABEL[doc.kind]} ${doc.number}`;
  const message = (await created) ? createdMessage(doc) : null;
  const readOnly = await isReadOnly();
  return (
    <div className="mb-6 space-y-4 print:hidden">
      {message && (
        <Alert tone="success" title={message.title}>
          {message.text}
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <PrintButton fileName={fileName} />
        <DocumentActions doc={actionTarget(doc)} variant="bar" readOnly={readOnly} />
      </div>
      {(await print) && <AutoPrint fileName={fileName} />}
    </div>
  );
}

async function Document({ number }: { number: Promise<string> }) {
  const doc = await loadDocument(await number);
  if (!doc) return <AccessDenied what="aux devis et factures" />;
  const tenant = await getTenant();
  return <BillingDocumentView doc={doc} schoolName={tenant?.name ?? doc.issuer.legalName} initials={tenant?.logoInitials ?? ""} />;
}

export default function BillingDocumentPage({ params, searchParams }: Props) {
  const number = params.then((p) => p.numero);
  const created = searchParams.then((s) => s.cree === "1");
  const print = searchParams.then((s) => s.imprimer === "1");
  return (
    <div data-billing-page className="mx-auto w-full max-w-4xl">
      <style>{PRINT_CSS}</style>
      <Link
        href={LIST_PATH}
        className="-ml-2 mb-4 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-subtle hover:text-ink print:hidden"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Devis et factures
      </Link>
      <Suspense fallback={<Skeleton className="mb-6 h-11 w-full max-w-xl rounded-xl" />}>
        <Toolbar number={number} created={created} print={print} />
      </Suspense>
      <Suspense fallback={<BillingDocumentSkeleton />}>
        <Document number={number} />
      </Suspense>
    </div>
  );
}
