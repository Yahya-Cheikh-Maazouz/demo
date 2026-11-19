import { cache } from "react";
import { getBillingDocuments } from "@/lib/api/eleve";
import { ClientDocumentsCard, QuoteToSignBanner } from "./client-documents";

const load = cache(() => getBillingDocuments());
const hrefOf = (number: string) => `/eleve/paiements/devis-factures/${encodeURIComponent(number)}`;

/** Banner of /eleve/paiements when a quote waits for the student's signature. Render inside <Suspense>. */
export async function StudentQuoteBanner() {
  return <QuoteToSignBanner documents={await load()} hrefOf={hrefOf} audience={{ kind: "eleve" }} />;
}

/** The student's quotes, invoices and credit notes issued by the school. Render inside <Suspense>. */
export async function StudentBillingDocuments({ className }: { className?: string }) {
  return <ClientDocumentsCard documents={await load()} hrefOf={hrefOf} audience={{ kind: "eleve" }} className={className} />;
}
