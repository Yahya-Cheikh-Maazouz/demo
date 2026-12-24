// A training contract as the student or their parent reads it (C9, C11): what it waits for, the
// A4 document (« Télécharger en PDF »), then — when the school asked this reader to sign — the
// remote signature panel. The API only returns the reader's own contracts (never a draft) and
// tells which signature they may give (`mySignature`). Server component.

import { ArrowDown, CircleCheck, Clock, FilePen, Lock } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { PrintButton } from "@/components/ui/print-button";
import { Skeleton } from "@/components/ui/skeleton";
import { AutoPrint } from "@/features/administratif/devis/auto-print";
import { buildContractDocument } from "@/lib/contract-document";
import { MOCK_SIGNATURE_CODE } from "@/lib/contract-rules";
import { formatDate, formatTime } from "@/lib/format";
import type { ClientContract } from "@/lib/types";
import { ContractDocument, ContractDocumentSkeleton } from "./contract-document";
import { contractFileName, pendingAmendmentOf, SIGNATURE_ANCHOR } from "./meta";
import { RemoteSignaturePanel } from "./remote-signature";

type ClientContractViewProps = {
  contract: ClientContract;
  /** The API's `now` (never computed during the render). */
  nowIso: string;
  /** Parent space: the child whose legal guardian reads and signs. */
  child: { id: string; firstName: string } | null;
  /** `?imprimer=1`: open the print dialog once shown. */
  print: boolean;
};

const at = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

function Notice({ contract, child }: { contract: ClientContract; child: ClientContractViewProps["child"] }) {
  const mine = contract.mySignature;
  const amendment = pendingAmendmentOf(contract);
  const target = amendment ? `L'avenant ${amendment.reference}` : `Le contrat ${contract.reference}`;
  if (mine?.canSign) {
    return (
      <Alert
        tone="warning"
        icon={FilePen}
        title={`${target} attend votre signature`}
        action={
          <ButtonLink href={`#${SIGNATURE_ANCHOR}`} icon={<ArrowDown className="size-4" aria-hidden />}>
            Aller à la signature
          </ButtonLink>
        }
      >
        {child
          ? `En qualité de représentant légal de ${child.firstName}, lisez-le jusqu'au bout, puis signez en bas de la page avec le code reçu par SMS.`
          : "Lisez-le jusqu'au bout, puis signez en bas de la page avec le code reçu par SMS."}
        {mine.expiresAt && ` Vous pouvez signer jusqu'au ${at(mine.expiresAt)}.`}
      </Alert>
    );
  }
  if (mine?.expired && mine.expiresAt) {
    return (
      <Alert tone="warning" icon={Clock} title="Le lien de signature a expiré">
        {target} pouvait être signé jusqu&apos;au {at(mine.expiresAt)}. Demandez un nouveau lien à l&apos;auto-école : rien n&apos;est perdu.
      </Alert>
    );
  }
  const signers = amendment ? amendment.signers : contract.signers;
  const given = mine ? signers.find((s) => s.role === mine.role)?.signature : null;
  if (given && (amendment ? amendment.status === "a_signer" : contract.status === "a_signer")) {
    const count = signers.filter((s) => s.signature).length;
    return (
      <Alert tone="success" icon={CircleCheck} title={`Vous avez signé le ${at(given.signedAt)}`}>
        {target} sera scellé et verrouillé à la dernière signature ({count} sur {signers.length} pour l&apos;instant).
      </Alert>
    );
  }
  if (contract.status === "signe_verrouille" && contract.seal) {
    return (
      <Alert tone="success" icon={Lock} title={`Signé et verrouillé le ${at(contract.seal.sealedAt)}`}>
        {contract.seal.verified
          ? "Son empreinte SHA-256 est vérifiée : le document est celui qui a été signé."
          : "Son empreinte ne correspond plus au contenu : contactez l'auto-école."}
        {contract.amendments.length > 0 && ` Avenants : ${contract.amendments.map((a) => a.reference).join(", ")}.`}
      </Alert>
    );
  }
  return null;
}

export function ClientContractView({ contract, nowIso, child, print }: ClientContractViewProps) {
  const fileName = contractFileName(contract.reference);
  const mine = contract.mySignature;
  const amendment = pendingAmendmentOf(contract);
  const signer = mine ? (amendment ? amendment.signers : contract.signers).find((s) => s.role === mine.role) : undefined;
  const demoCode = process.env.NODE_ENV === "production" ? null : MOCK_SIGNATURE_CODE;

  return (
    <>
      <div className="mb-6 space-y-4 print:hidden">
        <div className="flex flex-wrap gap-2">
          <PrintButton fileName={fileName} label="Télécharger le contrat" className="w-full sm:w-auto" />
          {contract.amendments.length > 0 && (
            <PrintButton
              fileName={`${fileName} - avenants`}
              label={`Télécharger les avenants (${contract.amendments.length})`}
              printScope="amendments"
              className="w-full sm:w-auto"
              variant="secondary"
            />
          )}
        </div>
        <Notice contract={contract} child={child} />
      </div>
      <ContractDocument model={buildContractDocument(contract, nowIso)} status={contract.status} />
      {mine?.canSign && signer && (
        <RemoteSignaturePanel
          space={child ? "parent" : "eleve"}
          contractId={contract.id}
          amendmentId={mine.amendmentId}
          reference={amendment?.reference ?? contract.reference}
          signerName={signer.name}
          signerTitle={signer.title}
          child={child}
          version={(amendment ?? contract).submittedAt ?? undefined}
          code={mine.code}
          demoCode={demoCode}
        />
      )}
      {print && <AutoPrint fileName={fileName} />}
    </>
  );
}

export function ClientContractViewSkeleton() {
  return (
    <>
      <div className="mb-6 space-y-4">
        <Skeleton className="h-(--button-height) w-full rounded-xl sm:w-48" />
        <Skeleton className="h-20 w-full rounded-2xl" />
      </div>
      <ContractDocumentSkeleton />
    </>
  );
}
