import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { Printer } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { BackLink } from "@/components/ui/back-link";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { PrintButton } from "@/components/ui/print-button";
import { PrintStyle } from "@/components/ui/print-style";
import { Skeleton } from "@/components/ui/skeleton";
import { AutoPrint } from "@/features/administratif/devis/auto-print";
import { DocumentActions } from "@/features/administratif/devis/document-actions";
import { BillingDocumentSkeleton, BillingDocumentView } from "@/features/administratif/devis/document-view";
import { actionTarget, DOCUMENT_NUMBER_PATTERN, KIND_LABEL, LIST_PATH, newQuoteHref, PRINT_CSS, staffDocumentHref } from "@/features/administratif/devis/meta";
import { QuotePdfLink } from "@/features/administratif/devis/quote-parts";
import { QuoteProgress } from "@/features/administratif/devis/quote-progress";
import { QuoteSendDialog, type QuoteToSend } from "@/features/administratif/devis/quote-send";
import { RefreshOnReturn } from "@/features/eleves/refresh-on-return";
import { getBillingDocument, getStaffUser } from "@/lib/api/gestion";
import { getReminderRules } from "@/lib/api/relances";
import { isReadOnly } from "@/lib/api/subscription-status";
import { cn } from "@/lib/cn";
import { can } from "@/lib/permissions";
import { isDemoSigned } from "@/lib/quote-rules";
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
/** A signed quote says what comes next until its contract exists. */
function signedMessage(doc: BillingDocument): { title: string; text: string } {
  const next = doc.client.kind === "eleve" ? "« Valider et préparer le contrat » : les prestations, les prix et l'échéancier acceptés sont repris." : "inscrivez le client, puis préparez son contrat.";
  return {
    title: isDemoSigned(doc) ? `Devis ${doc.number} accepté • démonstration` : `Devis ${doc.number} signé${doc.seal ? " et scellé" : ""}`,
    text: `${doc.seal ? "Toutes les signatures requises sont données." : "Déclaré signé sur papier : gardez l'original."} Prochaine étape : ${next}`,
  };
}

function createdMessage(doc: BillingDocument): { title: string; text: string } {
  if (doc.kind === "devis") return { title: `Devis ${doc.number} créé`, text: "Faites-le signer sur place, ou préparez le message de son signataire avec « Envoyer pour signature »." };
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

async function quoteToSend(doc: BillingDocument): Promise<QuoteToSend> {
  const [user, tenant] = await Promise.all([getStaffUser(), getTenant()]);
  return {
    number: doc.number,
    title: doc.title,
    totals: doc.totals,
    validUntil: doc.validUntil,
    version: doc.version ?? 1,
    clientName: doc.client.name,
    schoolName: tenant?.name ?? doc.issuer.legalName,
    mailAddress: can(user, "eleves.gerer") ? (await getReminderRules()).mailAddress : null,
    signers: (doc.signers ?? [{ role: "eleve" as const, name: doc.client.name, signature: null }]).map((s) => ({ role: s.role, name: s.name, signed: s.signature !== null })),
    invitations: doc.invitations ?? [],
  };
}

async function Toolbar({ number, search }: { number: Promise<string>; search: Props["searchParams"] }) {
  const [doc, params] = await Promise.all([number.then(loadDocument), search]);
  if (!doc) return null;
  const fileName = `${KIND_LABEL[doc.kind]} ${doc.number}`;
  const readOnly = await isReadOnly();
  const message = params.inscrit === "1" && doc.client.kind === "eleve"
    ? { title: `Élève inscrit : le devis ${doc.number} est rattaché à son dossier`, text: "Vous pouvez maintenant préparer son contrat : les lignes et les prix du devis signé sont repris." }
    : doc.kind === "devis" && doc.status === "signe" && !doc.contract && !readOnly
      ? signedMessage(doc)
      : // Said once: a quote signed or refused since then has its own message.
        params.cree === "1" && (doc.kind !== "devis" || doc.status === "a_signer")
        ? createdMessage(doc)
        : null;
  const sending = params.envoyer === "1" && !readOnly && doc.kind === "devis" && doc.status === "a_signer" ? await quoteToSend(doc) : null;
  return (
    <div className={cn("mb-6 space-y-4 print:hidden", doc.kind === "devis" && "az-acte")}>
      {message && (
        <Alert tone="success" title={message.title}>
          {message.text}
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!doc.evaluationMissing && (doc.kind === "devis"
          ? <><QuotePdfLink href={`${staffDocumentHref(doc.number)}/pdf`} /><PrintButton fileName={fileName} label="Imprimer" icon={<Printer className="size-4" aria-hidden />} variant="secondary" /></>
          : <PrintButton fileName={fileName} />)}
        <DocumentActions doc={actionTarget(doc)} variant="bar" readOnly={readOnly} />
      </div>
      {doc.kind === "devis" && <QuoteProgress doc={doc} />}
      {doc.kind === "devis" && <RefreshOnReturn />}
      {sending && <QuoteSendDialog quote={sending} />}
      {params.imprimer === "1" && !doc.evaluationMissing && <AutoPrint fileName={fileName} />}
    </div>
  );
}

async function Document({ number }: { number: Promise<string> }) {
  const doc = await loadDocument(await number);
  if (!doc) return <AccessDenied what="aux devis et factures" />;
  if (doc.evaluationMissing) {
    return (
      <Alert tone="warning" title="Évaluation de départ à faire avant le devis" action={<ButtonLink href={newQuoteHref({ devis: doc.number })}>Reprendre le devis</ButtonLink>}>
        Ce brouillon de {doc.client.name} date d&apos;avant l&apos;évaluation : ses heures et son prix ne sont pas encore fiables. Votre saisie est conservée.
      </Alert>
    );
  }
  const tenant = await getTenant();
  return <BillingDocumentView doc={doc} schoolName={tenant?.name ?? doc.issuer.legalName} initials={tenant?.logoInitials ?? ""} />;
}

export default function BillingDocumentPage({ params, searchParams }: Props) {
  const number = params.then((p) => p.numero);
  return (
    <div data-billing-page>
      <PrintStyle css={PRINT_CSS} />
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
