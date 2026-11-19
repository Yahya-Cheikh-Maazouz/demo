import { cache } from "react";
import { withChild } from "@/features/parent/query";
import { getChildBillingDocuments } from "@/lib/api/parent";
import { ClientDocumentsCard, QuoteToSignBanner } from "./client-documents";

const load = cache((child: string | null) => getChildBillingDocuments(child));
const hrefFor = (child: string | null) => (number: string) => withChild(`/parent/paiements/devis-factures/${encodeURIComponent(number)}`, child);

/** Banner of /parent/paiements when a quote of the child waits for a signature. Render inside <Suspense>. */
export async function ParentQuoteBanner({ child }: { child: string | null }) {
  const data = await load(child);
  if (!data) return null;
  return <QuoteToSignBanner documents={data.documents} hrefOf={hrefFor(child)} audience={{ kind: "parent", firstName: data.child.firstName }} />;
}

/** The child's quotes, invoices and credit notes issued by the school. Render inside <Suspense>. */
export async function ParentBillingDocuments({ child, className }: { child: string | null; className?: string }) {
  const data = await load(child);
  if (!data) return null;
  return (
    <ClientDocumentsCard
      documents={data.documents}
      hrefOf={hrefFor(child)}
      audience={{ kind: "parent", firstName: data.child.firstName }}
      className={className}
    />
  );
}
