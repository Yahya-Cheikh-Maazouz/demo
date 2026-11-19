import { FilePen, Printer, Store } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import type { ClientBillingDocument } from "@/lib/types";

export type QuoteSigner = { kind: "eleve" } | { kind: "parent"; childFirstName: string };

/**
 * Where the client signs a quote "à signer" (student, or the parent for a minor).
 *
 * Hook for the signature (Administratif, part 2: signature by SMS code): replace the body of this
 * component with the signature flow. It receives the quote (number, title, totals, validUntil)
 * and who signs; on success the API records the signature (mock: writeQuoteSignature in
 * src/lib/mock/administratif.ts, method "en_ligne") and the quote becomes "Signé". Until then it
 * explains how to sign at the agency. Render it only for a quote whose status is "a_signer".
 */
export function QuoteSignaturePanel({ doc, signer }: { doc: ClientBillingDocument; signer: QuoteSigner }) {
  const forChild = signer.kind === "parent" ? ` pour ${signer.childFirstName}` : "";
  return (
    <Card className="mb-6 border-warning/30 print:hidden" data-quote-signature={doc.number}>
      <CardHeader
        title={`Ce devis attend votre signature${forChild}`}
        description={doc.validUntil ? `Valable jusqu'au ${formatDate(doc.validUntil)}. Lisez-le en entier avant de le signer.` : "Lisez-le en entier avant de le signer."}
        icon={<FilePen className="size-5" aria-hidden />}
      />
      <CardBody>
        <ol className="space-y-3 text-sm text-ink-muted">
          <li className="flex gap-3">
            <Printer className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
            <span>
              <span className="font-semibold text-ink">Téléchargez-le</span> avec le bouton ci-dessus, puis datez-le et signez-le
              avec la mention «&nbsp;Bon pour accord&nbsp;».
            </span>
          </li>
          <li className="flex gap-3">
            <Store className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
            <span>
              <span className="font-semibold text-ink">Rapportez-le à l&apos;accueil</span>, ou signez-le directement à l&apos;agence :
              l&apos;auto-école l&apos;enregistre et il apparaît ici comme «&nbsp;Signé&nbsp;».
            </span>
          </li>
        </ol>
        <p className="mt-4 rounded-xl bg-subtle px-3 py-2.5 text-sm text-ink-muted">La signature en ligne par code SMS arrive bientôt.</p>
      </CardBody>
    </Card>
  );
}
