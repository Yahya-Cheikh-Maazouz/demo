import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Printer } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { PrintButton } from "@/components/ui/print-button";
import { BackLink as SharedBackLink } from "@/components/ui/back-link";
import { PrintStyle } from "@/components/ui/print-style";
import { Skeleton } from "@/components/ui/skeleton";
import { RefreshOnReturn } from "@/features/eleves/refresh-on-return";
import { formatDate } from "@/lib/format";
import { isDemoSigned } from "@/lib/quote-rules";
import { getTenant } from "@/lib/tenant";
import type { ClientBillingDocument } from "@/lib/types";
import { BillingDocumentSkeleton, BillingDocumentView } from "./document-view";
import { KIND_LABEL, PRINT_CSS } from "./meta";
import { QuotePdfLink } from "./quote-parts";
import { QuoteSignatureNotice, QuoteSignaturePanel, type QuoteReader } from "./quote-signature";

export type ClientDocumentLoad = Promise<(QuoteReader & { document: ClientBillingDocument }) | null>;

async function Content({ load }: { load: ClientDocumentLoad }) {
  const loaded = await load;
  if (!loaded) notFound();
  const { document: doc, child } = loaded;
  const tenant = await getTenant();
  const space = child ? "/parent" : "/eleve";
  return (
    <>
      <RefreshOnReturn />
      <div className="mb-6 print:hidden">
        {doc.kind === "devis"
          ? <div className="flex flex-wrap gap-2"><QuotePdfLink variant="primary" href={`${space}/paiements/devis-factures/${encodeURIComponent(doc.number)}/pdf${child ? `?enfant=${encodeURIComponent(child.id)}` : ""}`} className="max-sm:w-full" /><PrintButton fileName={`Devis ${doc.number}`} label="Imprimer" icon={<Printer className="size-4" aria-hidden />} variant="secondary" className="max-sm:w-full" /></div>
          : <PrintButton fileName={`${KIND_LABEL[doc.kind]} ${doc.number}`} className="w-full sm:w-auto" />}
      </div>
      {doc.signing && <QuoteSignatureNotice doc={doc} signing={doc.signing} child={child} />}
      {isDemoSigned(doc) && doc.signature && (
        <Alert tone="success" className="mb-6 print:hidden" title="Devis accepté • démonstration">
          Signé le {formatDate(doc.signature.signedAt)} par {doc.signature.signedBy}. L&apos;auto-école le voit dans son espace.
        </Alert>
      )}
      <BillingDocumentView doc={doc} schoolName={tenant?.name ?? doc.issuer.legalName} initials={tenant?.logoInitials ?? ""} />
      {doc.signing && <QuoteSignaturePanel doc={doc} signing={doc.signing} child={child} />}
    </>
  );
}

/**
 * A quote, invoice or credit note as its client reads it (student, or parent for a child), with
 * "Télécharger en PDF" and, for a quote to sign, the signature panel. The API only returns the
 * client's own documents: anything else is a 404.
 */
async function AsyncBackLink({ href, label }: { href: Promise<string>; label: string }) {
  return <SharedBackLink href={await href}>{label}</SharedBackLink>;
}

export function ClientDocumentScreen({
  load,
  backHref,
  backLabel,
}: {
  load: ClientDocumentLoad;
  /** A promise when it depends on the URL (the parent's ?enfant=…). */
  backHref: string | Promise<string>;
  backLabel: string;
}) {
  return (
    <div data-billing-page className="mx-auto w-full max-w-7xl">
      <PrintStyle css={PRINT_CSS} />
      {typeof backHref === "string" ? (
        <SharedBackLink href={backHref}>{backLabel}</SharedBackLink>
      ) : (
        <Suspense fallback={<Skeleton className="mb-4 h-(--button-height) w-32 rounded-lg" />}>
          <AsyncBackLink href={backHref} label={backLabel} />
        </Suspense>
      )}
      <Suspense
        fallback={
          <>
            <Skeleton className="mb-6 h-(--button-height) w-full rounded-xl sm:w-48" />
            <BillingDocumentSkeleton />
          </>
        }
      >
        <Content load={load} />
      </Suspense>
    </div>
  );
}
