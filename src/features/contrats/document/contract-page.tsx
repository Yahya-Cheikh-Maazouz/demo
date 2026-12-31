// Frame of a contract document page (gestion, élève, parent): width, print rules (A4, the space's
// shell hidden on paper) and the back link. Server-safe.

import type { ReactNode } from "react";
import { PrintStyle } from "@/components/ui/print-style";
import { cn } from "@/lib/cn";
import { BackLink } from "@/components/ui/back-link";
import { PrintButton } from "@/components/ui/print-button";
import type { ClientContract, TrainingContract } from "@/lib/types";
import { CONTRACT_PRINT_CSS, contractFileName } from "./meta";

export function ContractPage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-contract-page className={cn("w-full min-w-0 max-w-none", className)}>
      <PrintStyle css={CONTRACT_PRINT_CSS} />
      {children}
    </div>
  );
}

/** The contract, the evaluation sheet annexed to it and its avenants: one file each. */
export function ContractDownloads({ contract }: { contract: Pick<TrainingContract | ClientContract, "reference" | "evaluationSheet" | "amendments"> }) {
  const fileName = contractFileName(contract.reference);
  return (
    <>
      <PrintButton fileName={fileName} label="Télécharger le contrat" className="w-full sm:w-auto" />
      {contract.evaluationSheet && (
        <PrintButton fileName={`${fileName} - annexe évaluation`} label="Télécharger l'annexe d'évaluation" printScope="annex" className="w-full sm:w-auto" variant="secondary" />
      )}
      {contract.amendments.length > 0 && (
        <PrintButton fileName={`${fileName} - avenants`} label={`Télécharger les avenants (${contract.amendments.length})`} printScope="amendments" className="w-full sm:w-auto" variant="secondary" />
      )}
    </>
  );
}

export function ContractBackLink({ href, children }: { href: string; children: ReactNode }) {
  return <BackLink href={href}>{children}</BackLink>;
}
