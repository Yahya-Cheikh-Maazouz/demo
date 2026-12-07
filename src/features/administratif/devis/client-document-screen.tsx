import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PrintButton } from "@/components/ui/print-button";
import { BackLink as SharedBackLink } from "@/components/ui/back-link";
import { Skeleton } from "@/components/ui/skeleton";
import { getTenant } from "@/lib/tenant";
import type { ClientBillingDocument } from "@/lib/types";
import { BillingDocumentSkeleton, BillingDocumentView } from "./document-view";
import { KIND_LABEL } from "./meta";
import { QuoteSignaturePanel, type QuoteSigner } from "./quote-signature";

// The shell of the space (side bar, top bar, tab bar) is outside this route: hide it when
// printing, only while this page is displayed.
const PRINT_CSS = `@media print{
@page{size:A4;margin:14mm}
body:has([data-billing-page]){background:none}
body:has([data-billing-page]) :is(aside,header,nav):not([data-billing-page] *){display:none!important}
body:has([data-billing-page]) main{max-width:none!important;padding:0!important}
}`;

export type ClientDocumentLoad = Promise<{ document: ClientBillingDocument; signer: QuoteSigner } | null>;

async function Content({ load }: { load: ClientDocumentLoad }) {
  const loaded = await load;
  if (!loaded) notFound();
  const { document: doc, signer } = loaded;
  const tenant = await getTenant();
  return (
    <>
      <div className="mb-6 print:hidden">
        <PrintButton fileName={`${KIND_LABEL[doc.kind]} ${doc.number}`} className="w-full sm:w-auto" />
      </div>
      {doc.kind === "devis" && doc.status === "a_signer" && <QuoteSignaturePanel doc={doc} signer={signer} />}
      <BillingDocumentView doc={doc} schoolName={tenant?.name ?? doc.issuer.legalName} initials={tenant?.logoInitials ?? ""} />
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
    <div data-billing-page className="mx-auto w-full max-w-4xl">
      <style>{PRINT_CSS}</style>
      {typeof backHref === "string" ? (
        <SharedBackLink href={backHref}>{backLabel}</SharedBackLink>
      ) : (
        <Suspense fallback={<Skeleton className="mb-4 h-11 w-32 rounded-lg" />}>
          <AsyncBackLink href={backHref} label={backLabel} />
        </Suspense>
      )}
      <Suspense
        fallback={
          <>
            <Skeleton className="mb-6 h-11 w-full rounded-xl sm:w-48" />
            <BillingDocumentSkeleton />
          </>
        }
      >
        <Content load={load} />
      </Suspense>
    </div>
  );
}
