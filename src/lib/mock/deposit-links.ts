// Mock of the secret deposit links: the documents of one request, handed over without an account by
// whoever holds the address. It names no other document of the student and shows no file received.
// Pages go through src/lib/api/depot.ts.

import { publicPieceLabel } from "@/lib/student-dossier";
import type { ActionResult, RequiredDocument } from "@/lib/types";
import { requestOfDeposit } from "./relances";
import { fullName, tenantState, type StudentRecord } from "./store";
import { versionsOf, writeFile, type FileInput } from "./student-files";

export type DepositPage =
  | { state: "ouvert"; studentId: string; firstName: string; until: string; documents: RequiredDocument[] }
  | { state: "inconnu" | "expire" | "desactive" };

/** Files one document takes through a link: the address may have been passed on. */
const MAX_VERSIONS = 10;

function open(tenantSlug: string, token: string, now: Date): { s: StudentRecord; pieces: RequiredDocument[]; until: string } | { state: "inconnu" | "expire" | "desactive" } {
  const found = requestOfDeposit(tenantState(tenantSlug, now), token);
  if (!found) return { state: "inconnu" };
  const { s, request: { pieces, deposit } } = found;
  if (deposit.revokedAt || s.profile.archived) return { state: "desactive" };
  if (deposit.expiresAt <= now.toISOString()) return { state: "expire" };
  // A document that no longer applies has left the list: it is not asked for any more.
  return { s, pieces: s.requiredDocuments.filter((d) => pieces.includes(d.id)), until: deposit.expiresAt };
}

export function readDeposit(tenantSlug: string, token: string, now: Date): DepositPage {
  const link = open(tenantSlug, token, now);
  if ("state" in link) return link;
  return {
    state: "ouvert", studentId: link.s.profile.id, firstName: link.s.profile.firstName, until: link.until,
    documents: link.pieces.map((d) => {
      const secret = d.id === "doc-medical";
      return {
        id: d.id, label: publicPieceLabel(d), description: secret ? "Document vu avec votre auto-école." : d.description, sensitive: d.sensitive, status: d.status,
        ...(d.status === "refuse" && { rejectionReason: secret ? "Voyez avec votre auto-école ce qui est à corriger." : d.rejectionReason }),
      };
    }),
  };
}

export function writeDeposit(tenantSlug: string, token: string, documentId: string, file: Omit<FileInput, "replaces">, now: Date): ActionResult {
  const link = open(tenantSlug, token, now);
  if ("state" in link) return { ok: false, code: link.state, error: DEPOSIT_CLOSED[link.state] };
  const { s } = link;
  if (!link.pieces.some((d) => d.id === documentId)) return { ok: false, code: "introuvable", error: "Cette pièce n'est pas demandée par ce lien." };
  if (versionsOf(s, documentId).filter((v) => v.origin === "lien").length >= MAX_VERSIONS) return { ok: false, code: "limite", error: "Trop de fichiers ont été déposés pour cette pièce. Contactez votre auto-école." };
  const saved = writeFile(tenantSlug, { by: fullName(s.profile), origin: "lien" }, s.profile.id, documentId, file, now);
  if (saved.ok) return { ok: true };
  return saved.code === "deja_valide" ? { ...saved, error: "Cette pièce est déjà validée par l'auto-école." } : saved;
}

/** Why the link opens nothing. The same words on the page and after a deposit refused. */
export const DEPOSIT_CLOSED: Record<"inconnu" | "expire" | "desactive", string> = {
  inconnu: "Ce lien de dépôt n'existe pas. Vérifiez que l'adresse est complète.",
  expire: "Ce lien de dépôt a expiré.",
  desactive: "Ce lien de dépôt a été désactivé par votre auto-école.",
};
