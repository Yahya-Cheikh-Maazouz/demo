// Staff API of the training contracts (« contrat d'enseignement de la conduite », client feedback
// of 25–26 Nov 2026, decisions C1–C16). Today it reads the in-memory mock (src/lib/mock/contracts.ts);
// tomorrow each function becomes an HTTP call to the backend. Keep signatures stable.
//
// Rights: "contrats.gerer" (gérant and assistante by default) to read, prepare, send for signature
// and collect the student's and the guardian's signatures; "contrats.signer" (gérant by default) to
// sign for the school; completing the student's file from the wizard also needs "eleves.gerer".
// Reads throw on a missing right (pages check can() first); mutations return { ok: false, code:
// "interdit" }. Read-only / suspended school: reads only ("lecture_seule" / "suspendu").
// The student's and the parent's remote signatures live in eleve.ts and parent.ts.
// Every function reads the session (cookies): render the callers inside <Suspense>.

import { redirect } from "next/navigation";
import { connection } from "next/server";
import * as administratif from "@/lib/mock/administratif";
import * as contracts from "@/lib/mock/contracts";
import * as store from "@/lib/mock/store";
import { BROKEN_SEAL, contractSourceOf } from "@/lib/mock/student-dossier";
import { can } from "@/lib/permissions";
import { requireStaff } from "@/lib/session";
import type {
  ActionResult,
  ContractAmendmentInput,
  ContractCancellationRule,
  ContractCompliance,
  ContractConclusionMode,
  ContractDetail,
  ContractDiscountKind,
  ContractEvaluationInput,
  ContractLineInput,
  ContractList,
  ContractListQuery,
  ContractPaymentInput,
  ContractSignatureInput,
  ContractSubmitInput,
  Permission,
  StudentInput,
  StudentProfile,
  TrainingContract,
  UnitPriceKind,
} from "@/lib/types";
import { subscriptionBlock } from "./subscription-status";

const MUTATION_LATENCY_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, MUTATION_LATENCY_MS));

const FORBIDDEN: Partial<Record<Permission, string>> = {
  "contrats.gerer": "Vous n'avez pas accès aux contrats de formation.",
  "administratif.gerer": "Vous n'avez pas accès aux devis et factures.",
  "contrats.signer": "Seul le gérant (ou une personne qu'il autorise) signe les contrats pour l'établissement.",
  "eleves.gerer": "Vous n'avez pas le droit de modifier les dossiers élèves.",
};

function forbidden(permission: Permission): { ok: false; code: string; error: string } {
  return { ok: false, code: "interdit", error: FORBIDDEN[permission] ?? "Action non autorisée." };
}

/** Contract and avenant ids are opaque; anything that cannot be one is refused before reaching the API. */
const ID_PATTERN = /^[\w-]{1,80}$/;
const NOT_FOUND = { ok: false as const, code: "introuvable", error: "Ce contrat n'existe pas ou plus." };

async function context() {
  const user = await requireStaff();
  // Cookies alone can be resolved during a prerender; connection() makes "now" a request-time value.
  await connection();
  return { user, tenant: user.tenantSlug, now: new Date() };
}

async function readContext() {
  const ctx = await context();
  // Suspended school: only the gérant still signs in, and only to settle the subscription.
  if (store.readSubscriptionStatus(ctx.tenant, ctx.now) === "suspendu") redirect("/gestion/abonnement");
  if (!can(ctx.user, "contrats.gerer")) throw new Error(FORBIDDEN["contrats.gerer"]);
  return ctx;
}

type Failure = { ok: false; code: string; error: string };
type WriteContext = { error: Failure } | { ctx: Awaited<ReturnType<typeof context>> };

/** Context of a mutation: the rights ("contrats.gerer" and `permissions`), then the subscription (read-only, suspended). */
async function writeContext(...permissions: Permission[]): Promise<WriteContext> {
  const ctx = await context();
  for (const permission of ["contrats.gerer" as Permission, ...permissions]) {
    if (!can(ctx.user, permission)) return { error: forbidden(permission) };
  }
  const blocked = subscriptionBlock(ctx.tenant, ctx.now);
  if (blocked) return { error: blocked };
  await settle();
  return { ctx };
}

// ---------------------------------------------------------------------------
// Reads

/**
 * Administratif > Contrats: every contract of the school (latest reference first), filtered by a
 * search on the student or the reference, a status and a period (on the seal, else the creation).
 * `counts` are over every contract. Query fields omitted: no filter.
 */
export async function getContracts(query: Partial<ContractListQuery> = {}): Promise<ContractList> {
  const { tenant, now } = await readContext();
  return contracts.readContractList(tenant, query, now);
}

/** « Exporter (CSV) » of the filtered list: « ; » separated, UTF-8 with BOM. */
export async function exportContracts(query: Partial<ContractListQuery> = {}): Promise<{ fileName: string; contentType: string; content: string }> {
  const { tenant, now } = await readContext();
  const { fileName, content } = contracts.readContractsCsv(tenant, query, now);
  return { fileName, contentType: "text/csv; charset=utf-8", content };
}

/**
 * The wizard (/gestion/administratif/contrats/<id>): the contract (completeness, steps, signers,
 * seal, avenants), the student's live file, the formula choices with their compatibility, the
 * school's mentions, the defaults, the journal and what the caller may do. Null: not in this school.
 */
export async function getContract(id: string): Promise<ContractDetail | null> {
  const { user, tenant, now } = await readContext();
  if (!ID_PATTERN.test(id)) return null;
  const status = store.readSubscriptionStatus(tenant, now);
  return contracts.readContractDetail(tenant, user.permissions, status === "lecture_seule" || status === "suspendu", id, now);
}

// ---------------------------------------------------------------------------
// Draft

/** The students a contract can be made for: evaluated, with a signed quote. Archived files and existing contracts are not looked at. */
export async function getContractReadyIds(): Promise<string[]> {
  const { tenant, now } = await readContext();
  return [...store.tenantState(tenant, now).students.keys()].filter((id) => "quote" in contractSourceOf(tenant, id, now));
}

/**
 * « Générer contrat » (« Dossier »), « Créer le contrat » (student file, Administratif): the signed
 * quote of an evaluated student becomes the draft. Codes "introuvable", "prerequis" (evaluation or
 * signed quote missing), "archive", "contrat_existant" (in progress or signed: reprendre / avenant).
 */
export async function createContract(studentId: string): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(studentId) || !store.tenantState(tenant, now).students.has(studentId)) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  const source = contractSourceOf(tenant, studentId, now);
  if ("blocked" in source) return { ok: false, code: "prerequis", error: source.blocked };
  return contracts.writeCreateContract(tenant, user, studentId, now, source.quote);
}

/**
 * « Créer un contrat » from a student's quote: its lines and prices are the contract's formula. The
 * same quote gives the same contract back. Needs "administratif.gerer" too. Codes of
 * createContract, plus "etat" (quote refused, expired, or not a student's).
 */
export async function createContractFromQuote(number: string): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext("administratif.gerer");
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  const quote = administratif.readBillingDocument(tenant, number, now);
  if (!quote || quote.kind !== "devis") return { ok: false, code: "introuvable", error: "Ce devis est introuvable. Rechargez la page." };
  if (quote.status !== "signe") return { ok: false, code: "etat", error: "Le contrat se prépare à partir d'un devis signé par toutes les parties." };
  if (quote.seal && !quote.seal.verified) return { ok: false, code: "scelle", error: BROKEN_SEAL };
  if (quote.client.kind !== "eleve" || !quote.client.refId) return { ok: false, code: "etat", error: "Ce client n'est pas encore élève : inscrivez-le d'abord." };
  return contracts.writeCreateContract(tenant, user, quote.client.refId, now, quote);
}

/**
 * Step 1: saves the missing fields into the student's file (updateStudent's rules: birth place,
 * address, NEPH or `nephStatus`, guardian's `quality` and address or `sameAddressAsStudent`…).
 * Needs "eleves.gerer" too. Codes "invalide" / "doublon" (fieldErrors), "fige", "verrouille", "annule".
 */
export async function saveContractStudent(
  id: string,
  patch: Partial<StudentInput>,
): Promise<ActionResult<{ contract: TrainingContract; profile: StudentProfile }>> {
  const w = await writeContext("eleves.gerer");
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeSaveContractStudent(tenant, user, id, patch, now);
}

/**
 * Step 2: evaluation attached automatically ({ mode: "auto" }) or typed at the office ({ mode:
 * "bureau", date, hours, practicalPoints }: code "evaluation_existante" once the student signed a
 * sheet), the planned start and the duration (months). Code "invalide" (fieldErrors).
 */
export async function saveContractEvaluation(id: string, input: ContractEvaluationInput): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeSaveContractEvaluation(tenant, user, id, input, now);
}

/**
 * Step 2: retains a catalogue formula (its lines are copied: a frozen copy) or the « Formule
 * personnalisée » (null). Code "incompatible" with the reason (track, gearbox, inactive…).
 */
export async function chooseContractFormula(id: string, formulaId: string | null): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id) || (formulaId !== null && !ID_PATTERN.test(formulaId))) return NOT_FOUND;
  return contracts.writeChooseContractFormula(tenant, user, id, formulaId, now);
}

/**
 * Step 2: lines (label, quantity, unit, unit price HT in cents, VAT in basis points, « Conduite »),
 * unit prices outside the package (cents TTC per kind), name of a custom formula.
 * Codes "formule_requise", "invalide" (fieldErrors "lines.<i>.<field>", "unitPrices.<kind>", "name").
 */
export async function saveContractFormula(
  id: string,
  input: {
    name?: string;
    lines: ContractLineInput[];
    unitPrices: Array<{ kind: UnitPriceKind; priceTtc: number }>;
  },
): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeSaveContractFormula(tenant, user, id, input, now);
}

/**
 * The hours alert: "complement" (« Ajouter un complément de N h » at the extra hour price) or
 * "garder" (keep the formula, acknowledgement recorded: who, when). Code "sans_ecart".
 */
export async function resolveContractHoursGap(id: string, decision: "complement" | "garder"): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  if (decision !== "complement" && decision !== "garder") return { ok: false, code: "invalide", error: "Choisissez : ajouter un complément ou garder la formule." };
  return contracts.writeResolveContractHoursGap(tenant, user, id, decision, now);
}

/** « Privilège gérant »: a discount, or null for none. Codes "interdit" (the manager only), "formule_requise", "invalide". */
export async function setContractDiscount(id: string, kind: ContractDiscountKind | null): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  if (kind !== null && kind !== "dossier" && kind !== "parrainage") return { ok: false, code: "invalide", error: "Choisissez une remise de la liste." };
  return contracts.writeSetContractDiscount(tenant, user, id, kind, now);
}

/**
 * Step 3: split, method, follow-up rule and the schedule (`instalments` omitted: « Recalculer »,
 * first at the signature then J+30, J+60, J+90, the rest of the rounding on the last one).
 * Codes "formule_requise", "invalide" (fieldErrors "payment.*").
 */
export async function saveContractPayment(id: string, input: ContractPaymentInput): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeSaveContractPayment(tenant, user, id, input, now);
}

/** The mode of conclusion alone, saved as soon as it is chosen (steps 4 and 5). Codes "invalide", "perime" (a newer choice is saved). */
export async function chooseContractConclusionMode(id: string, input: { conclusionMode: ContractConclusionMode; rev: number }): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeChooseConclusionMode(tenant, user, id, input, now);
}

/** « Compléter automatiquement »: what is filled in, and what has no source. */
export async function autofillContractCompliance(id: string): Promise<ActionResult<{ filled: number; missing: string[] }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeAutofillCompliance(tenant, user, id, now);
}

/** « Garder ces textes comme modèle ». Codes "vide", "nominatif". */
export async function keepContractTexts(id: string): Promise<ActionResult> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeKeepContractTexts(tenant, user, id, now);
}

/** Step 4: special conditions and printed details (the mode of conclusion and the cancellation rule too, when given). Code "invalide". */
export async function saveContractControl(
  id: string,
  input: { conclusionMode?: ContractConclusionMode; specialConditions: string; compliance?: ContractCompliance; cancellationRule?: ContractCancellationRule },
): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeSaveContractControl(tenant, user, id, input, now);
}

/**
 * « Valider le contrat & lancer la signature »: freezes the content and sets the signers (2 or 3).
 * Codes "incomplet" until 100 %, "relecture" (box not ticked), "version" (changed since it was
 * reread), "canal", "sans_compte" (remote signature by somebody without a space).
 */
export async function submitContractForSignature(id: string, input: ContractSubmitInput): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeSubmitContract(tenant, user, id, input, now);
}

/** « Revenir au brouillon »: the signatures already given and the remote requests are cleared. Code "statut". */
export async function revertContractToDraft(id: string): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeRevertContract(tenant, user, id, now);
}

/** Abandons a draft or a contract to sign (kept in the list as « Annulé »). Codes "verrouille", "annule". */
export async function cancelContract(id: string, reason: string): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeCancelContract(tenant, user, id, reason, now);
}

// ---------------------------------------------------------------------------
// Signatures (staff device) and remote requests

/**
 * Face-to-face signature on this device: the school's card needs "contrats.signer"; the student's
 * and the guardian's are collected by anyone with "contrats.gerer". `amendmentId`: sign an avenant.
 * At the last signature the API seals the contract (SHA-256), locks it and applies it to the
 * student (package, payment plan): `sealed` true. Codes "statut", "non_requis", "deja_signe",
 * "acquittement", "signature_invalide", "interdit".
 */
export async function signContractInPerson(
  id: string,
  input: ContractSignatureInput,
  amendmentId: string | null = null,
): Promise<ActionResult<{ contract: TrainingContract; sealed: boolean }>> {
  const w = await writeContext(...(input?.role === "etablissement" ? (["contrats.signer"] as Permission[]) : []));
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id) || (amendmentId !== null && !ID_PATTERN.test(amendmentId))) return NOT_FOUND;
  return contracts.writeSignContractInPerson(tenant, user, can(user, "contrats.signer"), id, amendmentId, input, now);
}

/**
 * « Envoyer pour signature à distance » to the student (their space) and / or the legal guardian
 * (parent space), with an SMS code (mock 123456). Code "sans_compte" (no space to sign from: sign
 * face to face), "non_requis", "statut".
 */
export async function sendContractForRemoteSignature(
  id: string,
  roles: Array<"eleve" | "representant_legal">,
  amendmentId: string | null = null,
): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id) || (amendmentId !== null && !ID_PATTERN.test(amendmentId))) return NOT_FOUND;
  return contracts.writeSendContractForRemoteSignature(tenant, user, id, amendmentId, roles, now);
}

// ---------------------------------------------------------------------------
// Avenants (on a signed contract)

/**
 * « Proposer un avenant »: "ajout_heures" ({ hours }), "echeancier" (new schedule of what is left
 * to pay: payment.instalments must add up to it), "lignes_libres" ({ lines }); `payment` omitted:
 * 1× with the contract's method and rule. Codes "statut", "avenant_en_cours", "rien_a_payer", "invalide".
 */
export async function createContractAmendment(
  id: string,
  input: ContractAmendmentInput,
): Promise<ActionResult<{ contract: TrainingContract; amendmentId: string }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id)) return NOT_FOUND;
  return contracts.writeCreateContractAmendment(tenant, user, id, input, now);
}

export async function saveContractAmendment(
  id: string,
  amendmentId: string,
  input: ContractAmendmentInput,
): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id) || !ID_PATTERN.test(amendmentId)) return NOT_FOUND;
  return contracts.writeSaveContractAmendment(tenant, user, id, amendmentId, input, now);
}

/** The avenant goes to signature (same signers as the contract). Code "incomplet". */
export async function submitContractAmendment(id: string, amendmentId: string): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id) || !ID_PATTERN.test(amendmentId)) return NOT_FOUND;
  return contracts.writeSubmitContractAmendment(tenant, user, id, amendmentId, now);
}

export async function revertContractAmendment(id: string, amendmentId: string): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id) || !ID_PATTERN.test(amendmentId)) return NOT_FOUND;
  return contracts.writeRevertContractAmendment(tenant, user, id, amendmentId, now);
}

export async function cancelContractAmendment(id: string, amendmentId: string, reason: string): Promise<ActionResult<{ contract: TrainingContract }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  const { user, tenant, now } = w.ctx;
  if (!ID_PATTERN.test(id) || !ID_PATTERN.test(amendmentId)) return NOT_FOUND;
  return contracts.writeCancelContractAmendment(tenant, user, id, amendmentId, reason, now);
}
