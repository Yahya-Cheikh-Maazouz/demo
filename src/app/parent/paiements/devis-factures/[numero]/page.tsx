import type { Metadata } from "next";
import { ClientDocumentScreen } from "@/features/administratif/devis/client-document-screen";
import { DOCUMENT_NUMBER_PATTERN } from "@/features/administratif/devis/meta";
import { childParam, withChild } from "@/features/parent/query";
import { getChildBillingDocument } from "@/lib/api/parent";

type Props = PageProps<"/parent/paiements/devis-factures/[numero]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { numero } = await params;
  return { title: DOCUMENT_NUMBER_PATTERN.test(numero) ? numero : "Document" };
}

/** A quote, invoice or credit note made out to the child followed by the parent (?enfant=…). */
export default function ParentBillingDocumentPage({ params, searchParams }: Props) {
  const load = Promise.all([params, searchParams]).then(async ([{ numero }, query]) => {
    if (!DOCUMENT_NUMBER_PATTERN.test(numero)) return null;
    const found = await getChildBillingDocument(childParam(query), numero);
    return found ? { document: found.document, signer: { kind: "parent" as const, childFirstName: found.child.firstName } } : null;
  });
  const back = searchParams.then((query) => withChild("/parent/paiements#devis-factures", childParam(query)));
  return <ClientDocumentScreen load={load} backHref={back} backLabel="Paiements" />;
}
