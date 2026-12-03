// Routes and print rules of the training contract document (A4, model « Contrat d'enseignement de
// la conduite V1 »), shared by the gestion, élève and parent spaces. Pure: safe on the client and
// the server.

import { withChild } from "@/features/parent/query";
import type { ClientContract, ContractAmendment } from "@/lib/types";

/** The contract as the signed-in student reads (and signs) it. */
export function studentContractHref(id: string, options: { print?: boolean; anchor?: string } = {}): string {
  const base = `/eleve/documents/contrats/${encodeURIComponent(id)}${options.print ? "?imprimer=1" : ""}`;
  return options.anchor ? `${base}#${options.anchor}` : base;
}

/** The child's contract as the parent reads (and signs) it; keeps ?enfant= when the URL has it. */
export function parentContractHref(id: string, child: string | null, options: { print?: boolean; anchor?: string } = {}): string {
  const base = withChild(`/parent/documents/contrats/${encodeURIComponent(id)}${options.print ? "?imprimer=1" : ""}`, child);
  return options.anchor ? `${base}#${options.anchor}` : base;
}

/** Anchor of an avenant inside the document (« CTR-2026-0001-A1 » → « avenant-ctr-2026-0001-a1 »). */
export function amendmentAnchor(reference: string): string {
  return `avenant-${reference.toLowerCase()}`;
}

/** Anchor of the signature panel under the document (student and parent spaces). */
export const SIGNATURE_ANCHOR = "signer";

/** « Contrat CTR-2026-0001 »: the file name suggested by « Télécharger en PDF ». */
export function contractFileName(reference: string): string {
  return `Contrat ${reference}`;
}

/** The avenant waiting for the reader's signature, when that is what they are asked to sign. */
export function pendingAmendmentOf(contract: Pick<ClientContract, "amendments" | "mySignature">): ContractAmendment | null {
  const id = contract.mySignature?.amendmentId;
  return id ? (contract.amendments.find((a) => a.id === id) ?? null) : null;
}

/**
 * The shell of each space (side bar, top bar, tab bar) is outside the document route: hide it on
 * paper, only while a contract page is displayed. A4 portrait, the document loses its card frame
 * (utilities of the component). The dev overlay of Next.js never prints.
 */
export const CONTRACT_PRINT_CSS = `@media print{
@page{size:A4;margin:12mm 12mm 14mm}
body:has([data-contract-page]){background:none}
body:has([data-contract-page]) :is(aside,header,nav):not([data-contract-page] *){display:none!important}
body:has([data-contract-page]) main{max-width:none!important;padding:0!important;margin:0!important}
body:has([data-contract-page]) nextjs-portal{display:none!important}
}`;

/** « Ajout d'heures de conduite »… (lists of the student / parent spaces, avenant screen). */
export const AMENDMENT_KIND_LABELS: Record<ContractAmendment["kind"], string> = {
  ajout_heures: "Ajout d'heures de conduite",
  echeancier: "Modification de l'échéancier",
  lignes_libres: "Prestations complémentaires",
};
