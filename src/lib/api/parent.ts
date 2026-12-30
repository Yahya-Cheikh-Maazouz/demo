// Parent-facing API (legal guardian of a minor student). Today it reads the in-memory mock;
// tomorrow each function becomes an HTTP call to the backend with the session cookie.
//
// Rights (spec, section 1): the parent reads the child's progress and planning, never books,
// pays for the child and decides on the child's personal data. Every function takes the child id
// asked for in the URL (?enfant=), or null for the first child; the API answers null (reads) or
// { ok: false, code: "introuvable" } (mutations) when that child is not linked to the signed-in
// parent of this school. Every function reads the session: render callers inside <Suspense>.

import { connection } from "next/server";
import * as administratif from "@/lib/mock/administratif";
import * as parentSpace from "@/lib/mock/parent-space";
import * as contracts from "@/lib/mock/contracts";
import type { ClientContract, ContractRemoteSignatureInput } from "@/lib/types";
import { requireParent } from "@/lib/session";
import type {
  ActionResult,
  ChildAuthorisations,
  ChildDocuments,
  ChildLessons,
  ChildOverview,
  ChildPayments,
  ChildProgress,
  Consent,
  ConsentKey,
  GuardianValidation,
  Invoice,
  Message,
  ParentAccount,
  PaymentMethod,
} from "@/lib/types";
import { subscriptionBlock } from "./subscription-status";
import type { ClientBillingDocument, GuardianChild } from "@/lib/types";

const MUTATION_LATENCY_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, MUTATION_LATENCY_MS));

/** Child ids are opaque; anything that cannot be one is refused before reaching the API. */
const CHILD_ID_PATTERN = /^[\w-]{1,64}$/;

async function context() {
  const user = await requireParent();
  // Cookies alone can be resolved during a prerender; connection() makes "now" a request-time value.
  await connection();
  return { userId: user.id, tenant: user.tenantSlug, now: new Date() };
}

/** null or "" → the first child; a malformed id stays a refusal (never "the first child"). */
function childKey(childId: string | null): string | null {
  if (childId === null || childId === "") return null;
  return CHILD_ID_PATTERN.test(childId) ? childId : "\u0000";
}

// ---------------------------------------------------------------------------
// Messages with the school (the reminders about a minor also reach the legal guardian)

export async function getChildMessages(childId: string | null): Promise<{ child: GuardianChild; messages: Message[]; now: string } | null> {
  const { userId, now } = await context();
  const found = parentSpace.readChildMessages(userId, childKey(childId), now);
  return found && { ...found, now: now.toISOString() };
}

export async function sendChildMessage(childId: string, body: string): Promise<ActionResult> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return parentSpace.writeChildMessage(userId, childKey(childId) ?? "", body, now);
}

// ---------------------------------------------------------------------------
// Reads

/** The parent's own account and the children linked to it. */
export async function getParentAccount(): Promise<ParentAccount> {
  const { userId, now } = await context();
  return parentSpace.readParentAccount(userId, now);
}

/** Next lesson, progress, balance and what waits for the parent. Null: child not linked. */
export async function getChildOverview(childId: string | null): Promise<ChildOverview | null> {
  const { userId, now } = await context();
  return parentSpace.readChildOverview(userId, childKey(childId), now);
}

/** `upcoming`: future, not cancelled, soonest first. `history`: everything else, latest first. */
export async function getChildLessons(childId: string | null): Promise<ChildLessons | null> {
  const { userId, now } = await context();
  return parentSpace.readChildLessons(userId, childKey(childId), now);
}

/** The child's skills record (livret) and the instructors' comments after lessons, read-only. */
export async function getChildProgress(childId: string | null): Promise<ChildProgress | null> {
  const { userId, now } = await context();
  return parentSpace.readChildProgress(userId, childKey(childId), now);
}

/** Balance (computed by the API), payment plan and invoices of the child. */
export async function getChildPayments(childId: string | null): Promise<ChildPayments | null> {
  const { userId, now } = await context();
  return parentSpace.readChildPayments(userId, childKey(childId), now);
}

/** Pieces of the child's file; identity pieces come with their status only. */
export async function getChildDocuments(childId: string | null): Promise<ChildDocuments | null> {
  const { userId, now } = await context();
  return parentSpace.readChildDocuments(userId, childKey(childId), now);
}

/** Authorisations given by the parent and items proposed by the school. */
export async function getChildAuthorisations(childId: string | null): Promise<ChildAuthorisations | null> {
  const { userId, now } = await context();
  return parentSpace.readChildAuthorisations(userId, childKey(childId), now);
}

// ---------------------------------------------------------------------------
// Mutations. Codes: "introuvable" (child not linked, or no longer: archived file, child of age,
// another legal guardian in the school's file), "lecture_seule" / "suspendu" (school's
// subscription), plus those listed on each function.

/**
 * Records the parent's decision, with its date and author. Code "invalide" for an unknown key.
 * Withdrawing a consent stays possible in read-only mode: it must be as easy as giving it (RGPD).
 */
export async function setChildConsent(
  childId: string,
  key: ConsentKey,
  granted: boolean,
): Promise<ActionResult<{ consent: Consent }>> {
  const { userId, tenant, now } = await context();
  const blocked = granted ? subscriptionBlock(tenant, now) : null;
  if (blocked) return blocked;
  await settle();
  return parentSpace.writeConsent(userId, childKey(childId) ?? "", key, granted, now);
}

/** Accepts or refuses an item proposed by the school. Codes "deja_traitee", "formule_modifiee". */
export async function decideChildValidation(
  childId: string,
  validationId: string,
  decision: "accepte" | "refuse",
): Promise<ActionResult<{ validation: GuardianValidation }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return parentSpace.writeValidationDecision(userId, childKey(childId) ?? "", validationId, decision, now);
}

/**
 * Mock of a Stripe payment of the child's next instalment: succeeds at once and returns the
 * invoice. Codes "deja_reglee", "ordre" (an older instalment is still unpaid).
 */
export async function payChildInstallment(
  childId: string,
  installmentId: string,
  method: Extract<PaymentMethod, "carte" | "klarna">,
): Promise<ActionResult<{ invoice: Invoice; hours: number }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return parentSpace.writePayChildInstallment(userId, childKey(childId) ?? "", installmentId, method, now);
}

// A person's RGPD rights do not depend on the school's subscription: export and deletion stay
// available in read-only mode (as in the student space).

/** RGPD: the export of the parent's own data is prepared by the backend and sent by e-mail. */
export async function requestParentDataExport(): Promise<ActionResult> {
  await context();
  await settle();
  return { ok: true };
}

/** RGPD: the school processes the request; invoices are kept for the legal retention period. */
export async function requestParentAccountDeletion(): Promise<ActionResult<{ requestedAt: string }>> {
  const { userId, now } = await context();
  await settle();
  return parentSpace.writeParentDeletionRequest(userId, now);
}

// ---------------------------------------------------------------------------
// Quotes and invoices of the child (Administratif module): the parent reads them and, for a minor,
// signs the quotes as legal guardian.

/** The child linked to this parent (null: not linked, or a malformed id). */
function linkedChild(userId: string, childId: string | null, now: Date): GuardianChild | null {
  const key = childKey(childId);
  const { children } = parentSpace.readParentAccount(userId, now);
  return (key === null ? children[0] : children.find((c) => c.id === key)) ?? null;
}

/** Sent quotes, invoices and credit notes made out to the child (or to the parent for the child). */
export async function getChildBillingDocuments(
  childId: string | null,
): Promise<{ now: string; child: GuardianChild; documents: ClientBillingDocument[] } | null> {
  const { userId, tenant, now } = await context();
  const child = linkedChild(userId, childId, now);
  if (!child) return null;
  return { now: now.toISOString(), child, documents: administratif.readStudentBillingDocuments(tenant, child.id, now) };
}

/** Null when the child is not linked or the document is not theirs. */
export async function getChildBillingDocument(
  childId: string | null,
  number: string,
): Promise<{ child: GuardianChild; document: ClientBillingDocument } | null> {
  const { userId, tenant, now } = await context();
  const child = linkedChild(userId, childId, now);
  if (!child) return null;
  const document = administratif.readStudentBillingDocument(tenant, child.id, "representant_legal", number, now);
  return document ? { child, document } : null;
}

const UNLINKED = { ok: false as const, code: "introuvable", error: "Cet élève n'est pas rattaché à votre compte." };

/** « Recevoir le code par SMS » before signing the child's quote. Codes "introuvable", "statut", "non_requis" (adult student), "lecture_seule". */
export async function requestChildQuoteSignatureCode(childId: string, number: string): Promise<ActionResult<{ sentTo: string; sentAt: string }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  const child = childId ? linkedChild(userId, childId, now) : null;
  if (!child) return UNLINKED;
  await settle();
  return administratif.writeRequestQuoteCode(tenant, child.id, "representant_legal", number, now);
}

/** Signs the child's quote as legal guardian. Codes as signMyQuote (eleve.ts). */
export async function signChildQuote(childId: string, number: string, input: ContractRemoteSignatureInput): Promise<ActionResult<{ document: ClientBillingDocument }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  const child = childId ? linkedChild(userId, childId, now) : null;
  if (!child) return UNLINKED;
  await settle();
  return administratif.writeSignQuote(tenant, child.id, "representant_legal", number, input, now);
}

/** Refuses the child's quote as legal guardian. Codes as refuseMyQuote (eleve.ts). */
export async function refuseChildQuote(childId: string, number: string, reason: string): Promise<ActionResult> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  const child = childId ? linkedChild(userId, childId, now) : null;
  if (!child) return UNLINKED;
  await settle();
  return administratif.writeRefuseQuote(tenant, child.id, "representant_legal", number, reason, now);
}

// ---------------------------------------------------------------------------
// The child's training contract: the parent reads it once signed and signs it remotely as legal
// guardian when the school asked for it (drawing, « Lu et approuvé », SMS code — mock: 123456).

const CONTRACT_ID = /^[\w-]{1,80}$/;

/** The child's contracts (signed, or waiting for the guardian's signature), latest first. Null: child not linked. */
export async function getChildContracts(childId: string | null): Promise<{ child: GuardianChild; contracts: ClientContract[] } | null> {
  const { userId, now } = await context();
  const child = linkedChild(userId, childId, now);
  if (!child) return null;
  const found = contracts.readChildContracts(userId, child.id, now);
  return found ? { child, contracts: found.contracts } : null;
}

/** Null when the child is not linked, or the contract is not theirs / not visible to the guardian. */
export async function getChildContract(childId: string | null, id: string): Promise<{ child: GuardianChild; contract: ClientContract } | null> {
  const { userId, now } = await context();
  const child = linkedChild(userId, childId, now);
  if (!child || !CONTRACT_ID.test(id)) return null;
  const contract = contracts.readChildContract(userId, child.id, id, now);
  return contract ? { child, contract } : null;
}

/** « Recevoir le code par SMS » before signing as legal guardian. Codes "introuvable", "non_demande", "deja_signe", "statut". */
export async function requestChildContractSignatureCode(
  childId: string,
  id: string,
  amendmentId: string | null = null,
): Promise<ActionResult<{ sentTo: string; sentAt: string }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  if (!CONTRACT_ID.test(id) || (amendmentId !== null && !CONTRACT_ID.test(amendmentId))) return { ok: false, code: "introuvable", error: "Ce contrat n'existe pas ou plus." };
  await settle();
  return contracts.writeRequestGuardianSignatureCode(userId, childKey(childId) ?? "", id, amendmentId, now);
}

/**
 * Signs the child's contract (or avenant) as legal guardian. At the last signature the contract is
 * sealed (`sealed` true). Codes as signMyContract (eleve.ts).
 */
export async function signChildContract(
  childId: string,
  id: string,
  input: ContractRemoteSignatureInput,
  amendmentId: string | null = null,
): Promise<ActionResult<{ contract: ClientContract; sealed: boolean }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  if (!CONTRACT_ID.test(id) || (amendmentId !== null && !CONTRACT_ID.test(amendmentId))) return { ok: false, code: "introuvable", error: "Ce contrat n'existe pas ou plus." };
  await settle();
  return contracts.writeSignGuardianContract(userId, childKey(childId) ?? "", id, amendmentId, input, now);
}
