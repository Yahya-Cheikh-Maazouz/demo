// Public API of the secret deposit links (src/app/depot/[token]). Today it reads the in-memory mock
// (src/lib/mock/deposit-links.ts); tomorrow each function becomes an HTTP call to the backend.
//
// No session: the token is the only right. It opens the documents of one request of this school,
// shows no file and never says why the school itself would be closed.

import { connection } from "next/server";
import { DEPOSIT_CLOSED, readDeposit, writeDeposit } from "@/lib/mock/deposit-links";
import type { FileInput } from "@/lib/mock/student-files";
import { can } from "@/lib/permissions";
import { getSession } from "@/lib/session";
import { getTenant } from "@/lib/tenant";
import type { ActionResult, RequiredDocument } from "@/lib/types";
import { subscriptionBlock } from "./subscription-status";

const UNAVAILABLE = { ok: false as const, code: "indisponible", error: "Le dépôt en ligne est momentanément indisponible." };

export type DepositView =
  | { open: true; firstName: string; until: string; documents: RequiredDocument[]; staffHref: string | null }
  | { open: false; reason: string };

export async function getDeposit(token: string): Promise<DepositView> {
  const tenant = await getTenant();
  await connection();
  const now = new Date();
  if (!tenant || subscriptionBlock(tenant.slug, now)) return { open: false, reason: UNAVAILABLE.error };
  const page = readDeposit(tenant.slug, token, now);
  if (page.state !== "ouvert") return { open: false, reason: DEPOSIT_CLOSED[page.state] };
  const { firstName, until, documents, studentId } = page;
  // « Tester le dépôt élève »: the way back, for the office only.
  const session = await getSession();
  return { open: true, firstName, until, documents, staffHref: session && can(session.user, "eleves.voir") ? `/gestion/eleves/${encodeURIComponent(studentId)}?onglet=dossier` : null };
}

/** Validate type and size in the Server Action before calling this. */
export async function depositFile(token: string, documentId: string, file: Pick<FileInput, "fileName" | "kind" | "bytes">): Promise<ActionResult> {
  const tenant = await getTenant();
  await connection();
  const now = new Date();
  if (!tenant || subscriptionBlock(tenant.slug, now)) return UNAVAILABLE;
  return writeDeposit(tenant.slug, token, documentId, { ...file, version: crypto.randomUUID() }, now);
}
