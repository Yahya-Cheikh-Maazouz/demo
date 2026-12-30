import { FilePen, PenLine, Printer, Store } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SIGNATURE_ANCHOR } from "@/features/contrats/document/meta";
import { RemoteSignaturePanel } from "@/features/contrats/document/remote-signature";
import { MOCK_SIGNATURE_CODE } from "@/lib/contract-rules";
import { formatDate } from "@/lib/format";
import type { ClientBillingDocument, QuoteSigning } from "@/lib/types";
import { refuseFromSpaceAction } from "./link-actions";
import { RefuseQuote } from "./link-signature";

/** Parent space: the child whose quote is read. Null: the student's own space. */
export type QuoteReader = { child: { id: string; firstName: string } | null };

type PanelProps = QuoteReader & { doc: ClientBillingDocument; signing: QuoteSigning };

/** Above a quote "à signer": sign it online (button to the panel under the document) or on paper. */
export function QuoteSignatureNotice({ doc, signing, child }: PanelProps) {
  return (
    <Card className="mb-6 border-warning/30 print:hidden" data-quote-signature={doc.number}>
      <CardHeader
        title={signing.canSign ? `Ce devis attend votre signature${child ? ` pour ${child.firstName}` : ""}` : signing.waiting ? "Votre signature est enregistrée" : "Ce devis attend une signature"}
        description={doc.validUntil ? `Valable jusqu'au ${formatDate(doc.validUntil)}. Lisez-le en entier avant de le signer.` : "Lisez-le en entier avant de le signer."}
        icon={<FilePen className="size-5" aria-hidden />}
      />
      <CardBody>
        {signing.canSign ? (
          <ButtonLink href={`#${SIGNATURE_ANCHOR}`} icon={<PenLine className="size-4" aria-hidden />}>
            Signer en ligne
          </ButtonLink>
        ) : (
          <p className="text-sm text-ink">
            {signing.waiting
              ? `Il manque encore : ${signing.waiting.join(", ")}. Le devis sera scellé à la dernière signature.`
              : signing.linkClosed
              ? "Le lien de signature est fermé : demandez-en un nouveau à l'auto-école, ou signez sur place."
              : signing.role === "eleve"
              ? `${signing.signerName} est majeur(e) et signe ce devis depuis son espace élève.`
              : `Vous êtes mineur(e) : ${signing.signerName} signe ce devis depuis son espace parent.`}
          </p>
        )}
        <p className="mt-4 text-sm font-semibold text-ink">Ou sur papier</p>
        <ul className="mt-2 space-y-2 text-sm text-ink-muted">
          <li className="flex gap-3">
            <Printer className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
            <span>Téléchargez-le avec le bouton ci-dessus, datez-le et signez-le avec la mention « Bon pour accord ».</span>
          </li>
          <li className="flex gap-3">
            <Store className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
            <span>Rapportez-le à l&apos;accueil : l&apos;auto-école l&apos;enregistre et il apparaît ici comme « Signé ».</span>
          </li>
        </ul>
      </CardBody>
    </Card>
  );
}

/** Under the document: the SMS code, then the drawing and « Bon pour accord ». */
export function QuoteSignaturePanel({ doc, signing, child }: PanelProps) {
  if (!signing.canSign) return null;
  return (
    <>
      <RemoteSignaturePanel
        space={child ? "parent" : "eleve"}
        quote
        contractId={doc.number}
        amendmentId={null}
        reference={doc.number}
        signerName={signing.signerName}
        signerTitle=""
        child={child}
        version={signing.version}
        code={signing.code}
        demoCode={MOCK_SIGNATURE_CODE}
      />
      <RefuseQuote action={refuseFromSpaceAction.bind(null, doc.number, child?.id ?? null)} />
    </>
  );
}
