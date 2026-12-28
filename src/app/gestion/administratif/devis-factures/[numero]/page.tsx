import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { BackLink } from "@/components/ui/back-link";
import { Alert } from "@/components/ui/alert";
import { PrintButton } from "@/components/ui/print-button";
import { Skeleton } from "@/components/ui/skeleton";
import { AutoPrint } from "@/features/administratif/devis/auto-print";
import { DocumentActions } from "@/features/administratif/devis/document-actions";
import { BillingDocumentSkeleton, BillingDocumentView } from "@/features/administratif/devis/document-view";
import { actionTarget, DOCUMENT_NUMBER_PATTERN, KIND_LABEL, LIST_PATH, PRINT_CSS } from "@/features/administratif/devis/meta";
import { QuoteProgress } from "@/features/administratif/devis/quote-progress";
import { getBillingDocument, getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { cn } from "@/lib/cn";
import { can } from "@/lib/permissions";
import { getTenant } from "@/lib/tenant";
import type { BillingDocument } from "@/lib/types";

type Props = PageProps<"/gestion/administratif/devis-factures/[numero]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { numero } = await params;
  return { title: DOCUMENT_NUMBER_PATTERN.test(numero) ? numero : "Document" };
}

/** The document, or null without the right; notFound() when it does not exist in this school. */
const loadDocument = cache(async (number: string): Promise<BillingDocument | null> => {
  const user = await getStaffUser();
  if (!can(user, "administratif.gerer")) return null;
  if (!DOCUMENT_NUMBER_PATTERN.test(number)) notFound();
  const doc = await getBillingDocument(number);
  if (!doc) notFound();
  return doc;
});

/** `sent`: « Envoyer pour signature » was asked with the creation; "1" when the link is open. */
function createdMessage(doc: BillingDocument, sent?: string): { title: string; text: string } {
  if (doc.kind === "devis") {
    return {
      title: `Devis ${doc.number} créé`,
      text: !sent
        ? doc.client.kind === "eleve"
          ? "Faites-le signer sur place, ou ouvrez le lien de signature dans l'espace de l'élève."
          : "Faites-le signer sur place, ou téléchargez-le pour le remettre au client."
        : sent === "1"
          ? `Le lien de signature est ouvert dans l'espace de ${doc.client.name}. Aucun e-mail ni SMS n'est envoyé : prévenez le signataire.`
          : "Le lien de signature n'a pas pu être ouvert : réessayez avec « Envoyer pour signature ».",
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

async function Toolbar({ number, search }: { number: Promise<string>; search: Props["searchParams"] }) {
  const [doc, params] = await Promise.all([number.then(loadDocument), search]);
  if (!doc) return null;
  const fileName = `${KIND_LABEL[doc.kind]} ${doc.number}`;
  const message = params.signe === "1" && doc.seal
    ? { title: `Devis ${doc.number} signé et scellé`, text: "Toutes les signatures sont données. Une copie est dans les documents de l'élève. Prochaine étape : « Préparer le contrat »." }
    : // Said once: a quote signed or whose link was revoked since then has its own message.
      params.cree === "1" && (doc.kind === "devis" ? doc.status === "a_signer" && (params.envoi !== "1" || doc.linkOpen) : true)
    ? createdMessage(doc, typeof params.envoi === "string" ? params.envoi : undefined)
    : params.inscrit === "1" && doc.client.kind === "eleve"
      ? { title: `Élève inscrit : le devis ${doc.number} est rattaché à son dossier`, text: "Vous pouvez maintenant préparer son contrat : les lignes et les prix du devis signé sont repris." }
      : null;
  const readOnly = await isReadOnly();
  return (
    <div className={cn("mb-6 space-y-4 print:hidden", doc.kind === "devis" && "az-acte")}>
      {message && (
        <Alert tone={params.envoi === "0" ? "warning" : "success"} title={message.title}>
          {message.text}
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <PrintButton fileName={fileName} variant={doc.kind === "devis" ? "secondary" : "primary"} />
        <DocumentActions doc={actionTarget(doc)} variant="bar" readOnly={readOnly} />
      </div>
      {doc.kind === "devis" && <QuoteProgress doc={doc} />}
      {params.imprimer === "1" && <AutoPrint fileName={fileName} />}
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
  return (
    <div data-billing-page className="mx-auto w-full max-w-7xl">
      <style>{PRINT_CSS}</style>
      <BackLink href={LIST_PATH}>Devis et factures</BackLink>
      <Suspense fallback={<Skeleton className="mb-6 h-(--button-height) w-full max-w-xl rounded-xl" />}>
        <Toolbar number={number} search={searchParams} />
      </Suspense>
      <Suspense fallback={<BillingDocumentSkeleton />}>
        <Document number={number} />
      </Suspense>
    </div>
  );
}
