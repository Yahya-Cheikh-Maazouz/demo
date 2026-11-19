// Proof of a late cancellation (certificat médical, convocation…): rules shared by the browser
// (instant feedback) and the Server Action (the real check). The backend checks again.

import { ACCEPT_ATTRIBUTE, fileKind } from "@/features/documents/file-rules";
import { formatFileSize } from "@/lib/format";
import type { LateCancellationReason } from "@/lib/types";

export const MAX_PROOF_BYTES = 5 * 1024 * 1024;
/** Non-breaking space: "5" and "Mo" never land on two lines. */
export const MAX_PROOF_LABEL = "5 Mo";
export const PROOF_ACCEPT = ACCEPT_ATTRIBUTE;
export const PROOF_COMMENT_MAX = 500;

export const PROOF_REASONS: Array<{ value: LateCancellationReason; label: string }> = [
  { value: "medical", label: "Certificat médical" },
  { value: "convocation", label: "Convocation (examen, administration, employeur…)" },
  { value: "autre", label: "Autre motif" },
];

export const PROOF_REASON_LABEL: Record<LateCancellationReason, string> = {
  medical: "Certificat médical",
  convocation: "Convocation",
  autre: "Autre motif",
};

export function isProofReason(value: string): value is LateCancellationReason {
  return PROOF_REASONS.some((reason) => reason.value === value);
}

/** Ready-to-display reason why this file cannot be sent as a proof, or null when it can. */
export function checkProof(file: { name: string; type: string; size: number }): string | null {
  if (!fileKind(file)) return "Ce format n'est pas accepté. Joignez un fichier PDF, JPG ou PNG.";
  if (file.size === 0) return "Ce fichier est vide. Choisissez-en un autre.";
  if (file.size > MAX_PROOF_BYTES) {
    return `Ce fichier pèse ${formatFileSize(file.size)} : la taille maximale est de ${MAX_PROOF_LABEL}. Réduisez-le ou prenez une photo moins lourde.`;
  }
  return null;
}
