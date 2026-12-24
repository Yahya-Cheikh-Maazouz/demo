// Step 6 « Signature & SHA » (server-safe composition): one card per required signer — 2 for an adult
// (school + student), 3 for a minor (+ legal guardian) — signed face to face on this device or
// through a remote link; the school's card needs « contrats.signer ». Closed until the contract is
// validated at step 5, with the links to what is missing. After the last signature: the sealed
// state (SHA-256, date, device) and the links to the document and the student's file.

import { Eye, FilePlus2, Lock, UserRound } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { SIGNER_HEADINGS } from "@/lib/contract-rules";
import type { ContractDetail, ContractSigner } from "@/lib/types";
import { contractAmendmentHref, contractDocumentHref, CONTRACT_STATUS_META } from "../meta";
import { SealSummary } from "../signature/seal-summary";
import { SignedSignature } from "../signature/signed-signature";
import { SignerCard } from "../signature/signer-card";
import { RevertButton } from "./control-step";
import { ClientSignatureForms, InPersonSignatureForm } from "./signer-forms";
import { SubSection } from "./step-frame";
import { MissingLinks } from "./validation-step";

/** The signers the contract will have once frozen (signers is empty while it is a draft). */
function plannedSigners(detail: ContractDetail): ContractSigner[] {
  const { contract } = detail;
  if (contract.signers.length > 0) return contract.signers;
  const base = { signature: null, remoteRequest: null };
  const list: ContractSigner[] = [
    {
      ...base,
      role: "etablissement",
      heading: SIGNER_HEADINGS.etablissement,
      name: contract.school.representative.name || contract.school.legalName,
      title: contract.school.representative.role,
    },
    { ...base, role: "eleve", heading: SIGNER_HEADINGS.eleve, name: `${contract.student.firstName} ${contract.student.lastName}`, title: "Élève" },
  ];
  if (contract.student.isMinor) {
    list.push({ ...base, role: "representant_legal", heading: SIGNER_HEADINGS.representant_legal, name: contract.guardian?.name ?? "", title: "Représentant légal" });
  }
  return list;
}

function Sealed({ detail }: { detail: ContractDetail }) {
  const { contract, can } = detail;
  return (
    <div className="space-y-6">
      <SealSummary
        seal={contract.seal!}
        reference={contract.reference}
        actions={
          <>
            <ButtonLink href={contractDocumentHref(contract.id)} icon={<Eye className="size-4" aria-hidden />}>
              Voir le contrat
            </ButtonLink>
            <ButtonLink href={`/gestion/eleves/${contract.student.id}`} variant="secondary" icon={<UserRound className="size-4" aria-hidden />}>
              Fiche de l&apos;élève
            </ButtonLink>
            {can.proposeAmendment && (
              <ButtonLink href={contractAmendmentHref(contract.id)} variant="secondary" icon={<FilePlus2 className="size-4" aria-hidden />}>
                Proposer un avenant
              </ButtonLink>
            )}
          </>
        }
      />
      <SubSection title="Signatures" description="Horodatées par le serveur et comprises dans l'empreinte du contrat.">
        <div className="grid gap-3 @2xl:grid-cols-2">
          {contract.signers.map((signer) => (
            <SignerCard key={signer.role} signer={signer}>
              {signer.signature && <SignedSignature signature={signer.signature} signerName={signer.name} />}
            </SignerCard>
          ))}
        </div>
      </SubSection>
      {contract.amendments.length > 0 && (
        <SubSection title="Avenants" description="Signés et scellés comme le contrat, imprimés à sa suite.">
          <ul className="divide-y divide-line rounded-xl border border-line">
            {contract.amendments.map((a) => {
              const meta = CONTRACT_STATUS_META[a.status];
              const Icon = meta.icon;
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink tabular-nums">{a.reference}</span>
                    <span className="block text-sm text-ink-muted">{a.reason}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted">
                    <Icon className="size-4" aria-hidden />
                    {meta.label}
                  </span>
                </li>
              );
            })}
          </ul>
        </SubSection>
      )}
    </div>
  );
}

export function SignaturesStep({ detail, readOnly }: { detail: ContractDetail; readOnly: boolean }) {
  const { contract, can } = detail;
  if (contract.status === "signe_verrouille" && contract.seal) return <Sealed detail={detail} />;
  if (contract.status === "annule") {
    return <Alert tone="danger" title="Contrat annulé">Il ne peut plus être signé. Créez un nouveau contrat depuis la fiche de l&apos;élève.</Alert>;
  }

  const signers = plannedSigners(detail);
  const open = contract.status === "a_signer";
  const given = signers.filter((s) => s.signature).length;
  const last = given === signers.length - 1;

  const content = (signer: ContractSigner) => {
    if (signer.signature) return <SignedSignature signature={signer.signature} signerName={signer.name} />;
    if (!open) return null;
    if (signer.role !== "etablissement") {
      return can.collectSignatures ? <ClientSignatureForms contract={contract} signer={signer} last={last} /> : <p className="text-sm text-ink-muted">Signature en attente.</p>;
    }
    if (can.signSchool) return <InPersonSignatureForm contractId={contract.id} signer={signer} last={last} />;
    return (
      <p className="flex items-start gap-2 text-sm text-ink-muted">
        <Lock className="mt-0.5 size-4 shrink-0 text-ink" aria-hidden />
        <span>
          <strong className="font-semibold text-ink">Signature réservée.</strong> Seul le gérant (ou une personne qu&apos;il autorise) signe pour
          l&apos;établissement. Vous pouvez recueillir les autres signatures.
        </span>
      </p>
    );
  };

  return (
    <div className="space-y-4">
      <Badge tone={given > 0 ? "info" : "warning"}>
        {given} / {signers.length} signatures recueillies
      </Badge>
      {!open && <MissingLinks contract={contract} mentions={detail.mentions} reread />}
      {open && readOnly && <ReadOnlyNotice>Votre espace est en lecture seule : le contrat se consulte, les signatures reprendront après régularisation.</ReadOnlyNotice>}
      {signers.map((signer) => (
        <SignerCard key={signer.role} signer={signer} muted={!signer.signature && (signer.role === "etablissement" ? !can.signSchool : !can.collectSignatures)}>
          {content(signer)}
        </SignerCard>
      ))}
      {open && can.revert && (
        <div className="border-t border-line pt-4">
          <p className="mb-3 text-[13px] text-ink-muted">
            Une erreur dans le contrat ? Revenez au brouillon pour la corriger : les signatures déjà données sont effacées et les liens annulés.
          </p>
          <RevertButton contractId={contract.id} signed={given} />
        </div>
      )}
    </div>
  );
}
