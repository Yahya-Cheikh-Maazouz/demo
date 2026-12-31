import type { Metadata } from "next";
import { Suspense } from "react";
import { PrintStyle } from "@/components/ui/print-style";
import { Skeleton } from "@/components/ui/skeleton";
import { BackLink } from "@/components/ui/back-link";
import {
  InvoiceDocument,
  InvoiceDocumentSkeleton,
  InvoicePrintAction,
} from "@/features/paiements/invoice-document";
import { INVOICE_NUMBER_PATTERN } from "@/features/paiements/payment-meta";

type Props = PageProps<"/eleve/paiements/factures/[numero]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { numero } = await params;
  return { title: INVOICE_NUMBER_PATTERN.test(numero) ? `Facture ${numero}` : "Facture" };
}

// The student shell (side bar, top bar, tab bar) is outside this route: hide it when printing,
// only while this page is displayed. The print-only rules of the invoice itself are utilities.
const PRINT_CSS = `@media print{
@page{size:A4;margin:16mm}
body:has([data-invoice-page]){background:none}
body:has([data-invoice-page]) :is(aside,header,nav){display:none!important}
body:has([data-invoice-page]) main{max-width:none!important;padding:0!important}
}`;

export default function InvoicePage({ params }: Props) {
  const number = params.then((p) => p.numero);

  return (
    <div data-invoice-page className="mx-auto w-full max-w-7xl">
      <PrintStyle css={PRINT_CSS} />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <BackLink href="/eleve/paiements/factures" className="self-start">Factures et reçus</BackLink>
        <Suspense fallback={<Skeleton className="h-(--button-height) w-full rounded-xl sm:w-48" />}>
          <InvoicePrintAction number={number} />
        </Suspense>
      </div>

      <Suspense fallback={<InvoiceDocumentSkeleton />}>
        <InvoiceDocument number={number} />
      </Suspense>
    </div>
  );
}
