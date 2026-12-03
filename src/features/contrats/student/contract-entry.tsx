// Entry points of the training contract on the student's side (C2), server-safe:
// - StudentContractChip: « Contrat à créer », « Contrat en brouillon · 67 % », « Contrat à signer »,
//   « Contrat signé » (word + icon, never the colour alone);
// - StudentContractActions: the file header's buttons by state — « Créer le contrat », « Reprendre
//   le contrat », « Faire signer le contrat », « Voir le contrat » + « Proposer un avenant »;
// - EnrolledBanner: after the enrolment, « Élève inscrit · étape suivante : créer son contrat ».

import { Eye, FilePen, FilePlus2, PartyPopper, PenLine } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { STUDENT_CONTRACT_ACTION_LABELS } from "@/lib/contract-rules";
import { cn } from "@/lib/cn";
import type { StudentContractSummary } from "@/lib/types";
import { contractAmendmentHref, contractDocumentHref, contractHref, STUDENT_CONTRACT_META } from "../meta";
import { CreateContractForm } from "./create-contract-form";

export function StudentContractChip({ summary, className }: { summary: StudentContractSummary; className?: string }) {
  const meta = STUDENT_CONTRACT_META[summary.state];
  return (
    <Badge tone={meta.tone} icon={meta.icon} className={className}>
      {meta.label}
      {summary.state === "brouillon" && summary.completeness !== null && <span className="tabular-nums"> · {summary.completeness} %</span>}
    </Badge>
  );
}

/**
 * Header buttons of the student's file. `canCreate`: contrats.gerer, an active file and a space
 * that is not read-only (the API checks again). Nothing for someone without contrats.gerer.
 */
export function StudentContractActions({
  studentId,
  summary,
  canManage,
  canCreate,
}: {
  studentId: string;
  summary: StudentContractSummary;
  canManage: boolean;
  canCreate: boolean;
}) {
  if (!canManage) return null;
  const label = STUDENT_CONTRACT_ACTION_LABELS[summary.state];
  if (summary.state === "a_creer" || !summary.contractId) {
    return canCreate ? <CreateContractForm studentId={studentId} label={label} /> : null;
  }
  const id = summary.contractId;
  if (summary.state === "brouillon") {
    return (
      <ButtonLink href={contractHref(id)} icon={<PenLine className="size-4" aria-hidden />}>
        {label}
        {summary.completeness !== null && <span className="sr-only"> (complet à {summary.completeness} %)</span>}
      </ButtonLink>
    );
  }
  if (summary.state === "a_signer") {
    return (
      <ButtonLink href={contractHref(id, "signatures")} icon={<FilePen className="size-4" aria-hidden />}>
        {label}
      </ButtonLink>
    );
  }
  const pending = summary.pendingAmendment;
  return (
    <>
      <ButtonLink href={contractDocumentHref(id)} icon={<Eye className="size-4" aria-hidden />}>
        {label}
      </ButtonLink>
      <ButtonLink href={contractAmendmentHref(id)} variant="secondary" icon={<FilePlus2 className="size-4" aria-hidden />}>
        {pending ? `Reprendre l'avenant ${pending.reference.split("-").pop()}` : "Proposer un avenant"}
      </ButtonLink>
    </>
  );
}

/** After /gestion/eleves/nouveau (?inscrit=1): the next step is the contract. */
export function EnrolledBanner({ studentId, firstName, canCreate, className }: { studentId: string; firstName: string; canCreate: boolean; className?: string }) {
  return (
    <section
      aria-labelledby="eleve-inscrit-titre"
      className={cn("mb-6 flex flex-col gap-4 rounded-3xl border border-brand/25 bg-brand-soft p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6", className)}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand text-on-brand">
          <PartyPopper className="size-5" aria-hidden />
        </span>
        <div>
          <p className="eyebrow">Élève inscrit</p>
          <h2 id="eleve-inscrit-titre" className="mt-1 text-lg font-extrabold tracking-[-0.02em] text-ink">
            Étape suivante : créer le contrat de {firstName}
          </h2>
          <p className="mt-0.5 text-sm text-ink-muted">Ses données sont reprises de cette fiche. Le contrat s&apos;enregistre en brouillon à chaque étape.</p>
        </div>
      </div>
      {canCreate && <CreateContractForm studentId={studentId} className="shrink-0" />}
    </section>
  );
}
