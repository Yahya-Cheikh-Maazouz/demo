// Step 6 « Signatures » (server-safe composition): one card per required signer — 2 for an adult
// (school + student), 3 for a minor (+ legal guardian) — signed face to face on this device or
// requested remotely; the school's card needs « contrats.signer ». Closed until the contract is
// complete and frozen. After the last signature: the sealed state (SHA-256, date, device) and the
// links to the document and the student's file.

import { CircleAlert, Eye, FilePlus2, Lock, UserRound } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { SIGNER_HEADINGS } from "@/lib/contract-rules";
import type { ContractDetail, ContractSigner } from "@/lib/types";
import { contractAmendmentHref, contractDocumentHref, contractHref, CONTRACT_STATUS_META, rubricAnchor } from "../meta";
import { SealSummary } from "../signature/seal-summary";
import { SignedSignature } from "../signature/signed-signature";
import { SignerCard } from "../signature/signer-card";
import { RevertButton, SignatureGate } from "./control-step";
import { InPersonSignatureForm, RemoteRequestForm } from "./signer-forms";
import { SubSection } from "./step-frame";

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

export function SignaturesStep({ detail, readOnly }: { detail: ContractDetail; readOnly: boolean }) {
  const { contract, can } = detail;
  const studentHref = `/gestion/eleves/${contract.student.id}`;

  if (contract.status === "signe_verrouille" && contract.seal) {
    return (
      <div className="space-y-8">
        <SealSummary
          seal={contract.seal}
          reference={contract.reference}
          actions={
            <>
              <ButtonLink href={contractDocumentHref(contract.id)} icon={<Eye className="size-4" aria-hidden />}>
                Voir le contrat
              </ButtonLink>
              <ButtonLink href={studentHref} variant="secondary" icon={<UserRound className="size-4" aria-hidden />}>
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
          <div className="grid gap-4 xl:grid-cols-2">
            {contract.signers.map((signer) => (
              <SignerCard key={signer.role} signer={signer}>
                {signer.signature && <SignedSignature signature={signer.signature} signerName={signer.name} />}
              </SignerCard>
            ))}
          </div>
        </SubSection>
        {contract.amendments.length > 0 && (
          <SubSection title="Avenants" description="Signés et scellés comme le contrat, imprimés à sa suite.">
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {contract.amendments.map((a) => {
                const meta = CONTRACT_STATUS_META[a.status];
                const Icon = meta.icon;
                return (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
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

  if (contract.status === "annule") {
    return <Alert tone="danger" title="Contrat annulé">Il ne peut plus être signé. Créez un nouveau contrat depuis la fiche de l&apos;élève.</Alert>;
  }

  const signers = plannedSigners(detail);
  const open = contract.status === "a_signer";
  const given = signers.filter((s) => s.signature).length;

  return (
    <div className="space-y-8">
      {!open && (
        <>
          <Alert tone={contract.completeness.complete ? "info" : "warning"} icon={Lock} title="Signatures pas encore ouvertes">
            {contract.completeness.complete
              ? "Le contrat est complet : passez-le à la signature pour figer son contenu et ouvrir les signatures."
              : `Le contrat doit être complet à 100 % avant toute signature (aujourd'hui ${contract.completeness.percent} %).`}
          </Alert>
          <SignatureGate contract={contract} can={can} />
        </>
      )}

      {open && (
        <Alert
          tone="info"
          title={`${given} signature${given > 1 ? "s" : ""} sur ${signers.length}`}
          action={
            <ButtonLink href={contractDocumentHref(contract.id)} variant="secondary" icon={<Eye className="size-4" aria-hidden />}>
              Aperçu du contrat
            </ButtonLink>
          }
        >
          Chaque personne signe pour elle-même après avoir relu le contrat. Le serveur horodate chaque signature et scelle le contrat (empreinte SHA-256) à la
          dernière.
        </Alert>
      )}
      {open && readOnly && <ReadOnlyNotice>Votre espace est en lecture seule : le contrat se consulte, les signatures reprendront après régularisation.</ReadOnlyNotice>}

      <SubSection
        title={`Signataires (${signers.length})`}
        description={contract.student.isMinor ? "Élève mineur : l'établissement, l'élève et son représentant légal signent." : "Élève majeur : l'établissement et l'élève signent."}
      >
        <div className="space-y-4">
          {signers.map((signer) => {
            if (signer.signature) {
              return (
                <SignerCard key={signer.role} signer={signer}>
                  <SignedSignature signature={signer.signature} signerName={signer.name} />
                </SignerCard>
              );
            }
            if (!open) {
              return (
                <SignerCard key={signer.role} signer={signer} muted>
                  <p className="flex items-start gap-2 text-sm text-ink-muted">
                    <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {signer.role === "etablissement"
                      ? "Signature par le gérant (ou une personne autorisée), une fois le contrat passé à la signature."
                      : "Sur cet appareil ou à distance, une fois le contrat passé à la signature."}
                  </p>
                  {signer.role === "representant_legal" && !signer.name && (
                    <Link
                      href={contractHref(contract.id, "eleve", rubricAnchor("representant_legal"))}
                      className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand underline-offset-2 hover:underline"
                    >
                      <CircleAlert className="size-4" aria-hidden />
                      Renseigner le représentant légal
                    </Link>
                  )}
                </SignerCard>
              );
            }
            if (signer.role === "etablissement") {
              return can.signSchool ? (
                <SignerCard key={signer.role} signer={signer}>
                  <InPersonSignatureForm contractId={contract.id} signer={signer} />
                </SignerCard>
              ) : (
                <SignerCard key={signer.role} signer={signer} muted>
                  <p className="flex items-start gap-2 rounded-xl bg-surface px-3.5 py-3 text-sm text-ink-muted">
                    <Lock className="mt-0.5 size-4 shrink-0 text-ink" aria-hidden />
                    <span>
                      <strong className="font-semibold text-ink">Signature réservée.</strong> Seul le gérant (ou une personne qu&apos;il autorise) signe pour
                      l&apos;établissement. Vous pouvez recueillir les autres signatures.
                    </span>
                  </p>
                </SignerCard>
              );
            }
            return (
              <SignerCard key={signer.role} signer={signer} muted={!can.collectSignatures}>
                {can.collectSignatures ? (
                  <div className="space-y-4">
                    <InPersonSignatureForm contractId={contract.id} signer={signer} />
                    <RemoteRequestForm contractId={contract.id} signer={signer} />
                  </div>
                ) : (
                  <p className="text-sm text-ink-muted">Signature en attente.</p>
                )}
              </SignerCard>
            );
          })}
        </div>
      </SubSection>

      {open && can.revert && (
        <div className="border-t border-line pt-5">
          <p className="mb-3 text-sm text-ink-muted">Une erreur dans le contrat ? Revenez au brouillon pour la corriger : les signatures déjà données seront effacées.</p>
          <RevertButton contractId={contract.id} signed={given} />
        </div>
      )}
    </div>
  );
}
