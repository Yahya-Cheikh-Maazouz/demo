import type { Metadata } from "next";
import { ClientDocumentScreen } from "@/features/administratif/devis/client-document-screen";
import { DOCUMENT_NUMBER_PATTERN } from "@/features/administratif/devis/meta";
import { getBillingDocument } from "@/lib/api/eleve";

type Props = PageProps<"/eleve/paiements/devis-factures/[numero]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { numero } = await params;
  return { title: DOCUMENT_NUMBER_PATTERN.test(numero) ? numero : "Document" };
}

/** A quote, invoice or credit note the school made out to the signed-in student. */
export default function StudentBillingDocumentPage({ params }: Props) {
  const load = params.then(async ({ numero }) => {
    if (!DOCUMENT_NUMBER_PATTERN.test(numero)) return null;
    const document = await getBillingDocument(numero);
    return document ? { document, signer: { kind: "eleve" as const } } : null;
  });
  return <ClientDocumentScreen load={load} backHref="/eleve/paiements#devis-factures" backLabel="Achats et paiements" />;
}
