// Mock of the backend for the training contract (« contrat d'enseignement de la conduite », art.
// R. 213-2 du Code de la route, arrêté du 29 mai 2020), after the client's feedback of 25–26 Nov
// 2026 (decisions C1–C16). Pages go through src/lib/api/contrats.ts (staff), eleve.ts and parent.ts
// (remote signature), never this file. Rights and the subscription are checked by the API layer;
// this file validates the data and applies the rules like the API will:
//
// - A draft ("brouillon") gets its reference CTR-AAAA-NNNN at creation (continuous per school). One
//   contract in progress or signed per student; a cancelled one ("annule") does not count.
// - While "brouillon", the student (and the legal guardian), the school's mentions (Réglages) and
//   the starting evaluation are read live; « Passer à la signature » ("a_signer") needs a 100 %
//   completeness and freezes them, with the date of the contract (ages are computed at it).
//   « Revenir au brouillon » unfreezes them and clears the signatures given.
// - Signers: the school (right "contrats.signer"), the student and, for a minor at the contract
//   date, the legal guardian. Face to face on the school's device, or remotely from the student /
//   parent space with an SMS code (mock: 123456). Every signature is timestamped by the server.
// - At the last signature: SHA-256 of the canonical JSON of the content and the signatures
//   (contractSealText), sealing date, device and mock IP; status "signe_verrouille", no edit any
//   more. The student's package becomes the contract's formula (hours, price) and the schedule
//   becomes their payment plan (the unpaid instalments of the previous plan are replaced); the
//   balance follows (every instalment finances hours × amount ÷ total).
// - Avenant (« CTR-AAAA-NNNN-A1 »): extra hours, a new schedule of what is left to pay, or free
//   lines; same signers and seal; applied to the package and the plan at its last signature.
//
// State lives per school state (WeakMap keyed by the TenantState), seeded by store.ts when the
// school's state is created (seedContracts). This module is in the store.ts import cycle: it only
// calls the other modules from inside functions, never while it loads. The seed must not call
// tenantState() (the state is being created): it only uses functions that take the state.

import { createHash } from "node:crypto";
import {
  CONCLUSION_MODES,
  CONCLUSION_MODE_LABELS,
  CONCLUSION_REQUIRED,
  CONTRACT_PAYMENT_METHODS,
  CONTRACT_PAYMENT_METHOD_LABELS,
  CONTRACT_RUBRICS,
  CONTRACT_SPLITS,
  CONTRACT_STATUS_LABELS,
  CONTRACT_STEPS,
  EVALUATION_SUPPORTS,
  FOLLOW_UPS,
  FOLLOW_UP_LABELS,
  LINE_UNITS,
  MOCK_SIGNATURE_CODE,
  REMOTE_SIGNATURE_DAYS,
  SIGNATURE_ACKNOWLEDGEMENT,
  SIGNATURE_MENTION,
  SIGNER_HEADINGS,
  TRACK_LABELS,
  UNIT_PRICE_LABELS,
  buildSchedule,
  cancellationText,
  canonicalJson,
  civilityOf,
  contractEndDate,
  contractLines,
  discountLine,
  drivingHoursOf,
  guardianTitle,
  legalMinimumOf,
  priceHtOf,
  quantityLabel,
  splitHours,
  withdrawalApplies,
} from "@/lib/contract-rules";
import { dayKey, formatCurrency, formatDateShort, formatHours, maskPhone } from "@/lib/format";
import { addDays, parisDateTime, parisTime } from "@/lib/paris-time";
import { categoryOf, DRIVING_CATEGORIES, fundingNames } from "@/lib/quote-rules";
import { GRID_MAX } from "@/lib/school-grid";
import type {
  ActionResult,
  BillingDocument,
  CatalogueFormula,
  ClientContract,
  ContractAmendment,
  ContractAmendmentInput,
  ContractAmendmentKind,
  ContractCancellationRule,
  ContractCompleteness,
  ContractCompliance,
  ContractConclusionMode,
  ContractDetail,
  ContractDiscountKind,
  ContractEvaluation,
  ContractEvaluationInput,
  ContractEvent,
  ContractFollowUp,
  ContractFormulaChoice,
  ContractGuardianSnapshot,
  ContractHoursGap,
  ContractInstalment,
  ContractLineInput,
  ContractList,
  ContractListQuery,
  ContractListRow,
  ContractMention,
  ContractPayment,
  ContractPaymentInput,
  ContractPaymentMethod,
  ContractQuote,
  ContractRemoteSignatureInput,
  ContractRubric,
  ContractSchoolSnapshot,
  ContractSeal,
  ContractSignature,
  ContractSignatureChannel,
  ContractSignatureInput,
  ContractSubmitInput,
  ContractSigner,
  ContractSignerRole,
  ContractSplit,
  ContractStatus,
  ContractStepState,
  ContractStudentSnapshot,
  ContractTraining,
  ContractUnitPrice,
  EvaluationBilan,
  FieldSignature,
  Installment,
  PaymentMethod,
  Permission,
  StudentContractSummary,
  StudentInput,
  StudentProfile,
  TrainingContract,
  TrainingGearbox,
  TrainingProfile,
  UnitPriceKind,
  User,
} from "@/lib/types";
import { readContractEvaluationSource, readEvaluationBilan, readQuoteEvaluationSource } from "./evaluation";
import { checkSignature } from "./instructor-space";
import { findChild, linkedParentId } from "./parent-space";
import { inferLine, readContractDefaults, readFormulaCatalogue, readSchoolCompliance, readSchoolIdentity, validateLines } from "./school-identity";
import { ageAt, findTenantBySlug, findUserById, fullName, logAudit, packageNameOf, recordPayment, studentContext, tenantState, type StudentRecord, type TenantState } from "./store";
import { writeUpdateStudent } from "./students-admin";
import { cleanText, normalizeDate } from "./validators";

// ---------------------------------------------------------------------------
// State

type RemoteRecord = { sentAt: string; sentTo: string; codeSentAt: string | null; attempts: number };

type SignerRecord = { role: ContractSignerRole; signature: ContractSignature | null; remote: RemoteRecord | null };

type ScheduleItem = { dueDate: string; offsetDays: number | null; amount: number };

type PaymentRecord = {
  split: ContractSplit | null;
  method: ContractPaymentMethod | null;
  followUp: ContractFollowUp | null;
  customDates: boolean;
  instalments: ScheduleItem[];
};

type SealRecord = { sha256: string; sealedAt: string; device: string; ip: string };

type SignerName = { name: string; title: string };

/** What « Passer à la signature » freezes. */
type Frozen = {
  contractDate: string;
  school: ContractSchoolSnapshot;
  student: ContractStudentSnapshot;
  guardian: ContractGuardianSnapshot | null;
  profile: TrainingProfile;
  gearbox: TrainingGearbox;
  evaluation: ContractEvaluation | null;
  evaluationSheet: EvaluationBilan | null;
  signerNames: Partial<Record<ContractSignerRole, SignerName>>;
};

type FormulaRef = { formulaId: string | null; name: string; code: string | null; tracks: TrainingProfile[]; gearbox: TrainingGearbox | null };

type AmendmentRecord = {
  id: string;
  reference: string;
  kind: ContractAmendmentKind;
  status: ContractStatus;
  reason: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  submittedAt: string | null;
  lines: ContractLineInput[];
  payment: PaymentRecord;
  signers: SignerRecord[];
  /** "echeancier": what was left to pay on the contract (frozen at submission), else null. */
  remaining: { amount: number; hours: number; instalmentIds: string[] } | null;
  seal: SealRecord | null;
  cancellation: { at: string; by: string; reason: string } | null;
};

type ContractRecord = {
  id: string;
  reference: string;
  studentId: string;
  /** « Préparer le contrat » from a quote: this quote, and what was accepted (never read again from the quote nor the catalogue). */
  quoteNumber?: string;
  quoteSnapshot?: { remoteSale?: boolean; signedAt: string | null; sha256: string | null; baseTtc: number; totalTtc: number; lines: string };
  status: ContractStatus;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  submittedAt: string | null;
  cancellation: { at: string; by: string; reason: string } | null;
  evaluationMode: "auto" | "bureau";
  manualEvaluation: { date: string; hours: number; practicalPoints: number | null } | null;
  startDate: string | null;
  durationMonths: number;
  formula: FormulaRef | null;
  lines: ContractLineInput[];
  /** Kept apart from the lines the office edits; its own line is stored, so a signed contract never moves. */
  discount?: { kind: ContractDiscountKind; line: ContractLineInput; by: string; at: string } | null;
  unitPrices: Array<{ kind: UnitPriceKind; priceTtc: number; vatRate: number }>;
  cancellationRule: ContractCancellationRule;
  gapAck: { by: string; at: string; evaluatedHours: number; drivingHours: number } | null;
  payment: PaymentRecord;
  conclusionMode: ContractConclusionMode | null;
  conclusionRev?: number;
  compliance?: ContractCompliance;
  specialConditions: string;
  /** Set at the submission (roles by age); empty while "brouillon". */
  signers: SignerRecord[];
  frozen: Frozen | null;
  seal: SealRecord | null;
  amendments: AmendmentRecord[];
  events: ContractEvent[];
};

/** « Garder ces textes comme modèle »: the school's wording, never a person's details. */
type ContractTexts = Pick<ContractCompliance, "theory" | "practice" | "examRegistration" | "rulesAnnexed">;

type ContractsState = { contracts: ContractRecord[]; seq: number; texts?: ContractTexts };

const g = globalThis as unknown as { __aeContractsV1?: WeakMap<TenantState, ContractsState> };
const states = (g.__aeContractsV1 ??= new WeakMap<TenantState, ContractsState>());

function stateOf(t: TenantState): ContractsState {
  let state = states.get(t);
  if (!state) {
    state = { contracts: [], seq: 0 };
    states.set(t, state);
  }
  return state;
}

type Failure = { ok: false; code: string; error: string; fieldErrors?: Record<string, string> };

const NOT_FOUND: Failure = { ok: false, code: "introuvable", error: "Ce contrat n'existe pas ou plus." };
const FROZEN: Failure = {
  ok: false,
  code: "fige",
  error: "Le contrat est en cours de signature : son contenu est figé. Revenez au brouillon pour le modifier (les signatures déjà données seront effacées).",
};
const LOCKED: Failure = {
  ok: false,
  code: "verrouille",
  error: "Ce contrat est signé et verrouillé : il ne peut plus être modifié. Proposez un avenant.",
};
const CANCELLED: Failure = { ok: false, code: "annule", error: "Ce contrat a été annulé." };

/** Codes "fige", "verrouille", "annule" when the contract is not a draft. */
function draftOnly(c: { status: ContractStatus }): Failure | null {
  if (c.status === "a_signer") return FROZEN;
  if (c.status === "signe_verrouille") return LOCKED;
  if (c.status === "annule") return CANCELLED;
  return null;
}

const today = (now: Date) => dayKey(now.toISOString());

/** Last instant of a Paris day: an instalment is late the day after its due date. */
function endOfDay(day: string): string {
  return new Date(parisDateTime(addDays(day, 1), 0).getTime() - 1).toISOString();
}

function invalid(fieldErrors: Record<string, string>): Failure {
  const count = Object.keys(fieldErrors).length;
  return { ok: false, code: "invalide", error: count > 1 ? `${count} champs sont à corriger.` : "Un champ est à corriger.", fieldErrors };
}

/** Small deterministic hash (mock IP of a signature). */
function hashOf(text: string): number {
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h ^ text.charCodeAt(i), 0x45d9f3b) >>> 0) % 1_000_003;
  return h;
}

/** Documentation range (RFC 5737): never a real address. The real API records the request's IP. */
function mockIp(seed: string): string {
  return `203.0.113.${10 + (hashOf(seed) % 200)}`;
}

function record(t: TenantState, id: string): ContractRecord | undefined {
  return stateOf(t).contracts.find((c) => c.id === id);
}

function addEvent(t: TenantState, c: ContractRecord, actor: string, summary: string, now: Date, options: { audit?: boolean } = {}): void {
  c.events.push({ at: now.toISOString(), actor, summary });
  c.updatedAt = now.toISOString();
  if (options.audit !== false) logAudit(t, actor, "contrats", `${c.reference} — ${summary}`, now);
}

// ---------------------------------------------------------------------------
// Live parts (read from their sources while "brouillon")

function liveSchool(t: TenantState, now: Date): ContractSchoolSnapshot {
  const identity = readSchoolIdentity(t.slug, now);
  const compliance = readSchoolCompliance(t.slug, now);
  return {
    legalName: identity.legalName,
    tradeName: findTenantBySlug(t.slug)?.name ?? identity.legalName,
    legalForm: identity.legalForm,
    shareCapital: identity.shareCapital,
    registration: identity.registration,
    siret: identity.siret,
    vatNumber: identity.vatNumber,
    approvalNumber: identity.approvalNumber,
    approvalValidUntil: compliance.approvalValidUntil,
    representative: { name: compliance.representativeName, role: compliance.representativeRole },
    address: { ...identity.address },
    phone: identity.phone,
    email: identity.email,
    insurance: { company: compliance.insuranceCompany, policyNumber: compliance.insurancePolicyNumber },
    financialGuarantee: { organisation: compliance.guaranteeOrganisation, contractNumber: compliance.guaranteeContractNumber },
    mediator: { name: compliance.mediatorName, address: compliance.mediatorAddress, website: compliance.mediatorWebsite },
    logoUrl: identity.logoUrl,
  };
}

/** « 2026-0017 »: enrolment year and rank of the student in the school (by enrolment). */
/** « 2026-0012 »: year of enrolment and rank of the student in the school (dossier n°). */
export function fileReferenceOf(t: TenantState, studentId: string): string {
  const ordered = [...t.students.values()].sort(
    (a, b) => a.profile.enrolledAt.localeCompare(b.profile.enrolledAt) || a.profile.id.localeCompare(b.profile.id),
  );
  const index = ordered.findIndex((s) => s.profile.id === studentId);
  const year = dayKey(t.students.get(studentId)?.profile.enrolledAt ?? new Date(0).toISOString()).slice(0, 4);
  return `${year}-${String(index + 1).padStart(4, "0")}`;
}

/** Age at the contract date (noon in Paris). */
function ageOn(birthDate: string, day: string): number {
  return ageAt(birthDate, parisDateTime(day, 12));
}

function liveStudent(t: TenantState, s: StudentRecord, contractDate: string): ContractStudentSnapshot {
  const p = s.profile;
  const age = ageOn(p.birthDate, contractDate);
  return {
    id: p.id,
    fileReference: fileReferenceOf(t, p.id),
    civility: civilityOf(p.gender),
    firstName: p.firstName,
    lastName: p.lastName,
    birthDate: p.birthDate.slice(0, 10),
    birthPlace: p.birthPlace,
    age,
    isMinor: age < 18,
    gender: p.gender,
    address: { ...p.address },
    email: p.email,
    phone: p.phone,
    neph: p.neph,
    nephStatus: p.nephStatus,
  };
}

function liveGuardian(t: TenantState, s: StudentRecord, now: Date): ContractGuardianSnapshot | null {
  const guardian = s.profile.legalGuardian;
  if (!guardian) return null;
  return {
    name: guardian.name,
    quality: guardian.quality,
    phone: guardian.phone,
    email: guardian.email,
    address: guardian.sameAddressAsStudent ? { ...s.profile.address } : guardian.address ? { ...guardian.address } : null,
    sameAddressAsStudent: guardian.sameAddressAsStudent,
    hasParentAccount: linkedParentId(t.slug, s, now) !== null,
  };
}

const EVALUATION_SOURCE_LABELS: Record<ContractEvaluation["source"], string> = {
  validation: "Bilan pratique validé (tablette ou bureau)",
  estimation: "Fiche signée — estimation, à confirmer au bilan pratique",
  bureau: "Fiche papier saisie au bureau",
};

function manualEvaluationOf(c: ContractRecord): ContractEvaluation | null {
  const m = c.manualEvaluation;
  if (!m) return null;
  return {
    source: "bureau",
    sourceLabel: EVALUATION_SOURCE_LABELS.bureau,
    hours: m.hours,
    date: m.date,
    practicalScore: m.practicalPoints === null ? null : { points: m.practicalPoints, max: GRID_MAX },
    estimated: false,
  };
}

/**
 * The evaluation attached while "brouillon": the office entry, else the student's validated (or signed)
 * sheet, else the grid of the school that the quote relied on and that its signers accepted with it.
 */
function liveEvaluation(t: TenantState, c: ContractRecord, now: Date): ContractEvaluation | null {
  if (c.evaluationMode === "bureau") return manualEvaluationOf(c);
  const attached = c.quoteNumber ? readQuoteEvaluationSource(t.slug, c.studentId, now) : readContractEvaluationSource(t.slug, c.studentId, now).attached;
  if (!attached) return null;
  return {
    source: attached.source,
    sourceLabel: EVALUATION_SOURCE_LABELS[attached.source],
    hours: attached.hours,
    date: dayKey(attached.at),
    practicalScore: attached.practical,
    estimated: attached.source === "estimation",
  };
}

/** The validated sheet annexed to the contract; a paper sheet typed at the office has none. */
function liveEvaluationSheet(t: TenantState, c: ContractRecord, now: Date): EvaluationBilan | null {
  const sheet = c.evaluationMode === "auto" ? readEvaluationBilan(t.slug, c.studentId, now) : null;
  return sheet?.validation ? sheet : null;
}

// ---------------------------------------------------------------------------
// Pieces of the view

function trainingOf(profile: TrainingProfile, gearbox: TrainingGearbox, c: { startDate: string | null; durationMonths: number }): ContractTraining {
  const minimum = legalMinimumOf(gearbox);
  return {
    category: "B",
    profile,
    gearbox,
    startDate: c.startDate,
    durationMonths: c.durationMonths,
    endDate: c.startDate ? contractEndDate(c.startDate, c.durationMonths) : null,
    legalMinimumHours: minimum.hours,
    legalMinimumOpenRoadHours: minimum.openRoadHours,
  };
}

/** The lines of Article 3: the office's, then the manager's discount. */
const billedLines = (c: Pick<ContractRecord, "lines" | "discount">) => (c.discount ? [...c.lines, c.discount.line] : c.lines);

function unitPricesOf(c: { unitPrices: ContractRecord["unitPrices"] }): ContractUnitPrice[] {
  return c.unitPrices.map((u) => ({ kind: u.kind, label: UNIT_PRICE_LABELS[u.kind], priceTtc: u.priceTtc, vatRate: u.vatRate, priceHt: priceHtOf(u.priceTtc, u.vatRate) }));
}

function extraHourOf(c: { unitPrices: ContractRecord["unitPrices"] }): { unitPriceHt: number; vatRate: number } {
  const hour = c.unitPrices.find((u) => u.kind === "heure_conduite") ?? { priceTtc: 0, vatRate: 2000 };
  return { unitPriceHt: priceHtOf(hour.priceTtc, hour.vatRate), vatRate: hour.vatRate };
}

function hoursGapOf(c: ContractRecord, evaluation: ContractEvaluation | null, drivingHours: number): ContractHoursGap | null {
  if (!evaluation || !c.formula || c.lines.length === 0 || drivingHours >= evaluation.hours) return null;
  const missingHours = Math.round((evaluation.hours - drivingHours) * 100) / 100;
  const { unitPriceHt, vatRate } = extraHourOf(c);
  const totalHt = Math.round(missingHours * unitPriceHt);
  const vat = Math.round((totalHt * vatRate) / 10_000);
  const ack = c.gapAck && c.gapAck.evaluatedHours === evaluation.hours && c.gapAck.drivingHours === drivingHours ? c.gapAck : null;
  return {
    evaluatedHours: evaluation.hours,
    drivingHours,
    missingHours,
    message: `La formule couvre ${formatHours(drivingHours)}, l'évaluation en prévoit ${formatHours(evaluation.hours)}.`,
    complement: { hours: missingHours, unitPriceHt, vatRate, totalTtc: totalHt + vat },
    acknowledgement: ack ? { by: ack.by, at: ack.at } : null,
    resolved: ack !== null,
  };
}

/** Instalment statuses once applied to the student's plan (signed contract or avenant). */
function instalmentState(s: StudentRecord | undefined, id: string, now: Date): Pick<ContractInstalment, "status" | "paidAt" | "paidMethod" | "invoiceNumber"> {
  const installment = s?.installments.find((i) => i.id === id);
  if (!installment) return { status: "remplacee", paidAt: null, paidMethod: null, invoiceNumber: null };
  if (installment.status === "payee") {
    return { status: "payee", paidAt: installment.paidAt ?? installment.dueAt, paidMethod: installment.paidMethod ?? null, invoiceNumber: installment.invoiceNumber ?? null };
  }
  return { status: installment.dueAt < now.toISOString() ? "en_retard" : "programmee", paidAt: null, paidMethod: null, invoiceNumber: null };
}

function paymentOf(
  p: PaymentRecord,
  totalHours: number,
  totalCents: number,
  applied: { s: StudentRecord | undefined; idPrefix: string; now: Date } | null,
): ContractPayment {
  const amounts = p.instalments.map((i) => i.amount);
  const sum = amounts.reduce((a, b) => a + b, 0);
  const hours = splitHours(totalHours, amounts, sum === totalCents ? totalCents : sum);
  return {
    split: p.split,
    method: p.method,
    followUp: p.followUp,
    customDates: p.customDates,
    instalments: p.instalments.map((i, index) => ({
      index: index + 1,
      dueDate: i.dueDate,
      offsetDays: i.offsetDays,
      amount: i.amount,
      hours: hours[index],
      ...(applied
        ? instalmentState(applied.s, `${applied.idPrefix}-ech-${index + 1}`, applied.now)
        : { status: null, paidAt: null, paidMethod: null, invoiceNumber: null }),
    })),
  };
}

const ETABLISSEMENT_TITLE = "Représentant de l'établissement";

function signerNameOf(role: ContractSignerRole, school: ContractSchoolSnapshot, student: ContractStudentSnapshot, guardian: ContractGuardianSnapshot | null): SignerName {
  switch (role) {
    case "etablissement":
      return { name: school.representative.name || school.legalName, title: school.representative.role || ETABLISSEMENT_TITLE };
    case "eleve":
      return {
        name: `${student.civility ? `${student.civility} ` : ""}${student.firstName} ${student.lastName}`,
        title: student.isMinor ? (student.gender === "Femme" ? "Élève mineure" : "Élève mineur") : "Élève",
      };
    case "representant_legal":
      return { name: guardian?.name ?? "Représentant légal à renseigner", title: guardianTitle(guardian?.quality ?? null) };
  }
}

function rolesFor(isMinor: boolean): ContractSignerRole[] {
  return isMinor ? ["etablissement", "eleve", "representant_legal"] : ["etablissement", "eleve"];
}

/** Counted from the request, so the requests saved before this rule expire too. */
const remoteExpiry = (r: RemoteRecord) => new Date(Date.parse(r.sentAt) + REMOTE_SIGNATURE_DAYS * 86_400_000).toISOString();
const remoteExpired = (r: RemoteRecord, now: Date) => remoteExpiry(r) <= now.toISOString();

function signersOf(records: SignerRecord[], names: Partial<Record<ContractSignerRole, SignerName>>, now: Date): ContractSigner[] {
  return records.map((r) => ({
    role: r.role,
    heading: SIGNER_HEADINGS[r.role],
    name: names[r.role]?.name ?? "",
    title: names[r.role]?.title ?? "",
    signature: r.signature ? structuredClone(r.signature) : null,
    remoteRequest: r.remote ? { sentAt: r.remote.sentAt, sentTo: r.remote.sentTo, expiresAt: remoteExpiry(r.remote), expired: remoteExpired(r.remote, now) } : null,
  }));
}

function mentionsOf(school: ContractSchoolSnapshot): ContractMention[] {
  const identity = "/gestion/reglages#identite";
  const compliance = "/gestion/reglages#conformite";
  const join = (...parts: Array<string | null | undefined>) => {
    const kept = parts.map((p) => (p ?? "").trim()).filter(Boolean);
    return kept.length > 0 ? kept.join(" — ") : null;
  };
  const both = (a: string, b: string, value: string) => (a.trim() && b.trim() ? value : null);
  const address = school.address.line1 && school.address.postalCode && school.address.city ? `${school.address.line1}, ${school.address.postalCode} ${school.address.city}` : null;
  const legal = school.legalName.trim()
    ? `${school.legalName}${school.legalForm ? ` (${school.legalForm}${school.shareCapital !== null ? ` au capital de ${formatCurrency(school.shareCapital, { round: true })}` : ""})` : ""}`
    : null;
  const approval = school.approvalNumber.trim()
    ? `${school.approvalNumber}${school.approvalValidUntil ? `, valable jusqu'au ${formatDateShort(parisDateTime(school.approvalValidUntil, 12).toISOString())}` : ""}`
    : null;
  const items: Array<Omit<ContractMention, "ok">> = [
    { key: "nom_commercial", label: "Nom commercial", value: school.tradeName || null, required: false, settingsHref: identity },
    { key: "raison_sociale", label: "Raison sociale", value: legal, required: true, settingsHref: identity },
    {
      key: "representant",
      label: "Gérant / représentant légal",
      value: both(school.representative.name, school.representative.role, `${school.representative.name} (${school.representative.role})`),
      required: true,
      settingsHref: compliance,
    },
    { key: "adresse", label: "Adresse", value: address, required: true, settingsHref: identity },
    { key: "telephone", label: "Téléphone", value: school.phone || null, required: false, settingsHref: identity },
    { key: "email", label: "E-mail", value: school.email || null, required: true, settingsHref: identity },
    { key: "siret_rcs", label: "SIRET / RCS", value: both(school.siret, school.registration, `SIRET ${school.siret} — ${school.registration}`), required: true, settingsHref: identity },
    { key: "agrement", label: "Agrément préfectoral", value: approval, required: true, settingsHref: identity },
    {
      key: "assurance_rc",
      label: "Assurance responsabilité civile",
      value: both(school.insurance.company, school.insurance.policyNumber, `${school.insurance.company} — police n° ${school.insurance.policyNumber}`),
      required: true,
      settingsHref: compliance,
    },
    {
      key: "garantie_financiere",
      label: "Garantie financière",
      value: both(
        school.financialGuarantee.organisation,
        school.financialGuarantee.contractNumber,
        `${school.financialGuarantee.organisation} — contrat n° ${school.financialGuarantee.contractNumber}`,
      ),
      required: true,
      settingsHref: compliance,
    },
    {
      key: "mediateur",
      label: "Médiateur de la consommation",
      value: both(school.mediator.name, school.mediator.website, join(school.mediator.name, school.mediator.address, school.mediator.website) ?? ""),
      required: true,
      settingsHref: compliance,
    },
  ];
  return items.map((m) => ({ ...m, ok: m.value !== null && m.value !== "" }));
}

/** Why a catalogue formula cannot be retained for this track and gearbox (null: it can). */
function incompatibility(f: Pick<CatalogueFormula, "active" | "tracks" | "gearbox" | "drivingHours">, profile: TrainingProfile, gearbox: TrainingGearbox): string | null {
  if (!f.active) return "Formule désactivée dans le catalogue.";
  if (f.tracks.length === 0) return "Ce n'est pas une formule de formation : ajoutez-la comme prestation.";
  if (!f.tracks.includes(profile)) {
    const tracks = f.tracks.map((tr) => TRACK_LABELS[tr]).join(", ");
    return `Formule pour la ${tracks} : l'élève suit la ${TRACK_LABELS[profile]}.`;
  }
  if (f.gearbox !== null && f.gearbox !== gearbox) {
    return f.gearbox === "automatique"
      ? "Formule en boîte automatique : l'élève apprend en boîte manuelle."
      : "Formule en boîte manuelle : l'élève apprend en boîte automatique.";
  }
  if (f.drivingHours <= 0) return "Aucune heure de conduite dans cette formule.";
  return null;
}

type Pieces = {
  student: ContractStudentSnapshot;
  guardian: ContractGuardianSnapshot | null;
  profile: TrainingProfile;
  gearbox: TrainingGearbox;
  school: ContractSchoolSnapshot;
  evaluation: ContractEvaluation | null;
  drivingHours: number;
  totalTtc: number;
  hoursGap: ContractHoursGap | null;
  payment: ContractPayment;
  mentions: ContractMention[];
};

function scheduleMissing(p: ContractPayment, totalTtc: number, hasFormula: boolean): string[] {
  const missing: string[] = [];
  if (!hasFormula || totalTtc <= 0) missing.push("Formule et prix (étape 2)");
  if (p.split === null) missing.push("Fractionnement");
  if (p.method === null) missing.push("Moyen de paiement");
  if (p.followUp === null) missing.push("Règle de suivi");
  if (p.followUp === "prelevement_auto" && p.method !== null && p.method !== "carte") missing.push("Le prélèvement automatique se fait par carte bancaire");
  if (p.split !== null && hasFormula && totalTtc > 0) {
    const sum = p.instalments.reduce((s, i) => s + i.amount, 0);
    if (p.instalments.length !== p.split) missing.push("Calendrier des échéances (recalculez-le)");
    else if (sum !== totalTtc) {
      missing.push(`Le total des échéances (${formatCurrency(sum / 100)}) ne correspond plus au total du contrat (${formatCurrency(totalTtc / 100)}) : recalculez`);
    } else if (p.instalments.some((i, k) => k > 0 && i.dueDate < p.instalments[k - 1].dueDate)) missing.push("Dates des échéances dans l'ordre");
  }
  return missing;
}

function completenessOf(c: ContractRecord, x: Pieces): ContractCompleteness {
  const missing: Record<ContractRubric["id"], string[]> = {
    eleve: [],
    representant_legal: [],
    evaluation: [],
    formule: [],
    echeancier: [],
    auto_ecole: [],
    controle: [],
  };
  const st = x.student;
  if (!st.firstName.trim()) missing.eleve.push("Prénom");
  if (!st.lastName.trim()) missing.eleve.push("Nom");
  if (!st.birthPlace?.trim()) missing.eleve.push("Lieu de naissance");
  if (!st.address.line1.trim() || !st.address.postalCode.trim() || !st.address.city.trim()) missing.eleve.push("Adresse");
  if (!st.email.trim()) missing.eleve.push("E-mail");
  if (!st.phone.trim()) missing.eleve.push("Téléphone");
  if (st.nephStatus === "attribue" && !st.neph) missing.eleve.push("Numéro NEPH ou son statut");

  if (st.isMinor) {
    const gd = x.guardian;
    if (!gd) missing.representant_legal.push("Représentant légal (nom, téléphone, e-mail)");
    else {
      if (!gd.name.trim()) missing.representant_legal.push("Nom et prénom du représentant légal");
      if (!gd.quality) missing.representant_legal.push("Qualité du représentant (père, mère, tuteur légal)");
      if (!gd.address) missing.representant_legal.push("Adresse du représentant légal");
      if (!gd.phone.trim()) missing.representant_legal.push("Téléphone du représentant légal");
      if (!gd.email.trim()) missing.representant_legal.push("E-mail du représentant légal (signature à distance)");
    }
  }

  if (!x.evaluation) missing.evaluation.push("Résultat de l'évaluation préalable (heures évaluées, date)");
  else if (x.evaluation.estimated) missing.evaluation.push("Validation de l'évaluation par l'auto-école : grille des huit domaines à remplir et à verrouiller");
  if (!c.startDate) missing.evaluation.push("Date de début prévue");
  if (!Number.isInteger(c.durationMonths) || c.durationMonths < 1 || c.durationMonths > 36) missing.evaluation.push("Durée du contrat");

  if (!c.formula || c.lines.length === 0) missing.formule.push("Formule (catalogue ou personnalisée)");
  else {
    if (x.drivingHours <= 0) missing.formule.push("Heures de conduite (lignes « Conduite »)");
    if (x.totalTtc <= 0) missing.formule.push("Prix des prestations");
    if (c.formula.formulaId !== null) {
      const reason = incompatibility({ active: true, tracks: c.formula.tracks, gearbox: c.formula.gearbox, drivingHours: x.drivingHours || 1 }, x.profile, x.gearbox);
      if (reason) missing.formule.push(`La formule ne correspond plus à la formation de l'élève : ${reason}`);
    }
    if (x.hoursGap && !x.hoursGap.resolved) missing.formule.push(`${x.hoursGap.message} Ajoutez un complément ou confirmez la formule.`);
  }
  for (const u of c.unitPrices) if (u.priceTtc <= 0) missing.formule.push(`Tarif hors forfait : ${UNIT_PRICE_LABELS[u.kind]}`);

  missing.echeancier.push(...scheduleMissing(x.payment, x.totalTtc, c.formula !== null && c.lines.length > 0));
  for (const m of x.mentions) if (m.required && !m.ok) missing.auto_ecole.push(m.label);
  if (!c.conclusionMode) missing.controle.push("Mode de conclusion");
  if (!Number.isInteger(c.cancellationRule.noticeHours) || c.cancellationRule.noticeHours < 0) missing.controle.push("Délai d'annulation d'une leçon");
  if (!c.cancellationRule.text.trim()) missing.controle.push("Conditions de facturation (annulation et absence)");

  const rubrics: ContractRubric[] = CONTRACT_RUBRICS.map((r) => {
    const applicable = r.id !== "representant_legal" || st.isMinor;
    const list = applicable ? missing[r.id] : [];
    return { id: r.id, label: r.label, step: r.step, applicable, complete: list.length === 0, missing: list };
  });
  const applicable = rubrics.filter((r) => r.applicable);
  const done = applicable.filter((r) => r.complete).length;
  const percent = Math.round((done / applicable.length) * 100);
  return { percent, complete: done === applicable.length, rubrics };
}

function stepsOf(status: ContractStatus, completeness: ContractCompleteness): ContractStepState[] {
  return CONTRACT_STEPS.map((step) => {
    const rubrics = completeness.rubrics.filter((r) => r.step === step.id && r.applicable);
    const complete =
      step.id === "signatures" ? status === "signe_verrouille" : step.id === "validation" ? status === "a_signer" || status === "signe_verrouille" : rubrics.every((r) => r.complete);
    return { id: step.id, label: step.label, complete };
  });
}

// ---------------------------------------------------------------------------
// Seal

export type SealSource = {
  reference: string;
  contractDate: string;
  school: ContractSchoolSnapshot;
  student: ContractStudentSnapshot;
  guardian: ContractGuardianSnapshot | null;
  training: ContractTraining;
  evaluation: ContractEvaluation | null;
  evaluationSheet: EvaluationBilan | null;
  formula: TrainingContract["formula"];
  unitPrices: ContractUnitPrice[];
  cancellationRule: ContractCancellationRule;
  payment: ContractPayment;
  conclusionMode: ContractConclusionMode | null;
  compliance?: ContractCompliance | null;
  quote?: ContractQuote | null;
  specialConditions: string;
  signers: ContractSigner[];
};

function signaturesPayload(signers: ContractSigner[]) {
  return signers.map((s) => ({
    role: s.role,
    name: s.name,
    title: s.title,
    signature: s.signature
      ? {
          signedAt: s.signature.signedAt,
          channel: s.signature.channel,
          mention: s.signature.mention,
          acknowledgement: s.signature.acknowledgement,
          drawing: s.signature.drawing,
          device: s.signature.device,
          ip: s.signature.ip,
        }
      : null,
  }));
}

function schedulePayload(p: ContractPayment) {
  return {
    split: p.split,
    method: p.method,
    followUp: p.followUp,
    instalments: p.instalments.map((i) => ({ index: i.index, dueDate: i.dueDate, amount: i.amount, hours: i.hours })),
  };
}

/**
 * The text the API hashes (SHA-256, hex) when the last signature is given: the canonical JSON
 * (contract-rules.ts canonicalJson) of the content and the signatures. The instalments' statuses
 * (paid, late) are never part of it: they change after the signature.
 */
export function contractSealText(x: SealSource): string {
  return canonicalJson({
    version: 1,
    reference: x.reference,
    contractDate: x.contractDate,
    school: x.school,
    student: x.student,
    guardian: x.guardian,
    training: x.training,
    evaluation: x.evaluation,
    evaluationSheet: x.evaluationSheet,
    formula: x.formula
      ? {
          formulaId: x.formula.formulaId,
          name: x.formula.name,
          code: x.formula.code,
          lines: x.formula.lines,
          totals: { totalHt: x.formula.totals.totalHt, vat: x.formula.totals.vat, totalTtc: x.formula.totals.totalTtc },
          drivingHours: x.formula.drivingHours,
        }
      : null,
    unitPrices: x.unitPrices.map((u) => ({ kind: u.kind, priceTtc: u.priceTtc, vatRate: u.vatRate })),
    cancellationRule: x.cancellationRule,
    payment: schedulePayload(x.payment),
    conclusionMode: x.conclusionMode,
    withdrawalApplicable: withdrawalApplies(x.conclusionMode),
    // Left out when absent: the fingerprint of the contracts sealed before these fields does not move.
    compliance: x.compliance ?? undefined,
    quote: x.quote ? { number: x.quote.number, sha256: x.quote.sha256, totalTtc: x.quote.totalTtc } : undefined,
    specialConditions: x.specialConditions,
    signatures: signaturesPayload(x.signers),
  });
}

function amendmentSealText(contract: { reference: string; seal: SealRecord | null }, a: ContractAmendment): string {
  return canonicalJson({
    version: 1,
    contract: { reference: contract.reference, sha256: contract.seal?.sha256 ?? null },
    reference: a.reference,
    kind: a.kind,
    reason: a.reason,
    lines: a.lines,
    totals: { totalHt: a.totals.totalHt, vat: a.totals.vat, totalTtc: a.totals.totalTtc },
    drivingHours: a.drivingHours,
    payment: schedulePayload(a.payment),
    signatures: signaturesPayload(a.signers),
  });
}

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

const contentVersion = (contract: TrainingContract) => sha256(contractSealText(contract));

function sealView(stored: SealRecord | null, text: () => string): ContractSeal | null {
  return stored ? { ...stored, verified: sha256(text()) === stored.sha256 } : null;
}

// ---------------------------------------------------------------------------
// Views

type Built = { contract: TrainingContract; pieces: Pieces };

function signerNamesOf(c: ContractRecord, school: ContractSchoolSnapshot, student: ContractStudentSnapshot, guardian: ContractGuardianSnapshot | null) {
  if (c.frozen) return c.frozen.signerNames;
  const names: Partial<Record<ContractSignerRole, SignerName>> = {};
  for (const role of rolesFor(student.isMinor)) names[role] = signerNameOf(role, school, student, guardian);
  return names;
}

function amendmentView(c: ContractRecord, a: AmendmentRecord, s: StudentRecord | undefined, names: Partial<Record<ContractSignerRole, SignerName>>, now: Date): ContractAmendment {
  const { lines, totals } = contractLines(a.lines);
  const drivingHours = drivingHoursOf(a.lines);
  const remaining = a.kind === "echeancier" ? (a.remaining ?? remainingOf(c, s)) : null;
  const total = remaining ? remaining.amount : totals.totalTtc;
  const hours = remaining ? remaining.hours : drivingHours;
  const payment = paymentOf(a.payment, hours, total, a.status === "signe_verrouille" ? { s, idPrefix: a.id, now } : null);
  const signerRecords = a.signers.length > 0 ? a.signers : c.signers.map((r) => ({ role: r.role, signature: null, remote: null }));
  const view: ContractAmendment = {
    id: a.id,
    reference: a.reference,
    kind: a.kind,
    status: a.status,
    reason: a.reason,
    createdAt: a.createdAt,
    createdBy: a.createdBy,
    submittedAt: a.submittedAt,
    lines,
    totals,
    drivingHours,
    payment,
    signers: signersOf(signerRecords, names, now),
    seal: null,
    cancellation: a.cancellation ? { ...a.cancellation } : null,
    completeness: { percent: 0, complete: false, missing: [] },
  };
  const missing: string[] = [];
  if (!a.reason.trim()) missing.push("Objet de l'avenant");
  if (a.kind === "echeancier") {
    if (!remaining || remaining.amount <= 0) missing.push("Il ne reste rien à payer sur ce contrat");
  } else {
    if (a.lines.length === 0 || totals.totalTtc <= 0) missing.push("Prestations de l'avenant");
  }
  missing.push(...scheduleMissing(payment, total, a.kind === "echeancier" ? total > 0 : a.lines.length > 0));
  view.completeness = { percent: missing.length === 0 ? 100 : Math.max(0, 100 - missing.length * 20), complete: missing.length === 0, missing };
  view.seal = sealView(a.seal, () => amendmentSealText(c, view));
  return view;
}

/** The lines that make the price: what the client signed, compared to what the contract says now. */
const linesKey = (lines: ReadonlyArray<Pick<ContractLineInput, "label" | "quantity" | "unitPriceHt" | "vatRate">>) =>
  JSON.stringify(lines.map((l) => [l.label, l.quantity, l.unitPriceHt, l.vatRate]));

function quoteOf(c: ContractRecord): ContractQuote | null {
  const q = c.quoteSnapshot;
  if (!c.quoteNumber || !q) return null;
  return {
    number: c.quoteNumber,
    signedAt: q.signedAt,
    sha256: q.sha256,
    remoteSale: q.remoteSale === true,
    baseTtc: q.baseTtc,
    supplementTtc: q.totalTtc - q.baseTtc,
    totalTtc: q.totalTtc,
    differs: linesKey(billedLines(c)) !== q.lines,
  };
}

function build(t: TenantState, c: ContractRecord, now: Date): Built {
  const s = t.students.get(c.studentId)!;
  const contractDate = c.frozen?.contractDate ?? today(now);
  const school = c.frozen?.school ?? liveSchool(t, now);
  const student = c.frozen?.student ?? liveStudent(t, s, contractDate);
  const guardian = c.frozen ? c.frozen.guardian : student.isMinor ? liveGuardian(t, s, now) : null;
  const profile = c.frozen?.profile ?? s.profile.training;
  const gearbox = c.frozen?.gearbox ?? s.profile.gearbox;
  const evaluation = c.frozen ? c.frozen.evaluation : liveEvaluation(t, c, now);
  const { lines, totals } = contractLines(billedLines(c));
  const drivingHours = drivingHoursOf(c.lines);
  const formula = c.formula ? { formulaId: c.formula.formulaId, name: c.formula.name, code: c.formula.code, lines, totals, drivingHours } : null;
  const hoursGap = hoursGapOf(c, evaluation, drivingHours);
  const payment = paymentOf(c.payment, drivingHours, totals.totalTtc, c.status === "signe_verrouille" ? { s, idPrefix: c.id, now } : null);
  const mentions = mentionsOf(school);
  const names = signerNamesOf(c, school, student, guardian);
  const signerRecords: SignerRecord[] = c.signers.length > 0 ? c.signers : rolesFor(student.isMinor).map((role) => ({ role, signature: null, remote: null }));
  const signers = signersOf(signerRecords, names, now);
  const training = trainingOf(profile, gearbox, c);
  const unitPrices = unitPricesOf(c);
  const pieces: Pieces = { student, guardian, profile, gearbox, school, evaluation, drivingHours, totalTtc: totals.totalTtc, hoursGap, payment, mentions };
  const completeness = completenessOf(c, pieces);
  const contract: TrainingContract = {
    id: c.id,
    reference: c.reference,
    status: c.status,
    createdAt: c.createdAt,
    createdBy: c.createdBy,
    updatedAt: c.updatedAt,
    submittedAt: c.submittedAt,
    contractDate,
    cancellation: c.cancellation ? { ...c.cancellation } : null,
    school: structuredClone(school),
    student: structuredClone(student),
    guardian: guardian ? structuredClone(guardian) : null,
    training,
    evaluation: evaluation ? structuredClone(evaluation) : null,
    evaluationSheet: c.frozen ? structuredClone(c.frozen.evaluationSheet) : liveEvaluationSheet(t, c, now),
    evaluationMode: c.evaluationMode,
    formula,
    discount: c.discount ? { kind: c.discount.kind, by: c.discount.by, at: c.discount.at } : null,
    unitPrices,
    cancellationRule: { ...c.cancellationRule },
    hoursGap,
    payment,
    conclusionMode: c.conclusionMode,
    conclusionRev: c.conclusionRev ?? 0,
    compliance: c.compliance ? { ...c.compliance } : null,
    quote: quoteOf(c),
    withdrawalApplicable: withdrawalApplies(c.conclusionMode),
    specialConditions: c.specialConditions,
    signers,
    seal: null,
    amendments: c.amendments.map((a) => amendmentView(c, a, s, names, now)),
    reschedulable: c.status === "signe_verrouille" ? reschedulableOf(c, s) : null,
    completeness,
    steps: stepsOf(c.status, completeness),
  };
  contract.seal = sealView(c.seal, () => contractSealText(contract));
  return { contract, pieces };
}

/** A schedule avenant is out for signature: what it replaces is fixed, so no deposit invoice can be taken on it meanwhile. */
export function isBeingRescheduled(t: TenantState, installmentId: string): boolean {
  return stateOf(t).contracts.some((c) => c.amendments.some((a) => a.status === "a_signer" && a.remaining?.instalmentIds.includes(installmentId)));
}

/** What an avenant can reschedule: the unpaid instalments of the contract, less the one already asked for by a « facture d'acompte ». */
function remainingOf(c: ContractRecord, s: StudentRecord | undefined): { amount: number; hours: number; instalmentIds: string[] } {
  const refs = new Set([c.reference, ...c.amendments.filter((a) => a.status === "signe_verrouille").map((a) => a.reference)]);
  const unpaid = (s?.installments ?? []).filter((i) => i.status !== "payee" && !i.depositInvoice && i.contractReference !== undefined && refs.has(i.contractReference));
  return {
    amount: unpaid.reduce((sum, i) => sum + Math.round(i.amount * 100), 0),
    hours: Math.round(unpaid.reduce((sum, i) => sum + i.hours, 0) * 100) / 100,
    instalmentIds: unpaid.map((i) => i.id),
  };
}

function reschedulableOf(c: ContractRecord, s: StudentRecord): TrainingContract["reschedulable"] {
  const { amount, hours, instalmentIds } = remainingOf(c, s);
  return { amount, hours, count: instalmentIds.length, depositInvoiced: s.installments.some((i) => i.depositInvoice && i.status !== "payee") };
}

// ---------------------------------------------------------------------------
// Reads (staff)

const STATUSES: ContractStatus[] = ["brouillon", "a_signer", "signe_verrouille", "annule"];

function rowOf(t: TenantState, c: ContractRecord, now: Date): ContractListRow {
  const { contract } = build(t, c, now);
  const signed = contract.amendments.filter((a) => a.status === "signe_verrouille").reduce((sum, a) => sum + a.totals.totalTtc, 0);
  return {
    id: c.id,
    reference: c.reference,
    status: c.status,
    studentId: c.studentId,
    studentName: `${contract.student.lastName} ${contract.student.firstName}`,
    isMinor: contract.student.isMinor,
    formulaName: contract.formula?.name ?? null,
    totalTtc: contract.formula ? contract.formula.totals.totalTtc + signed : null,
    createdAt: c.createdAt,
    sealedAt: c.seal?.sealedAt ?? null,
    updatedAt: c.updatedAt,
    completeness: contract.completeness.percent,
    signatures: { given: contract.signers.filter((s) => s.signature).length, required: contract.signers.length },
    amendments: c.amendments.map((a) => ({ reference: a.reference, status: a.status })),
  };
}

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

function inPeriod(iso: string, period: ContractListQuery["period"], date: string): boolean {
  if (period === "tout") return true;
  const day = dayKey(iso);
  return period === "mois" ? day.slice(0, 7) === date.slice(0, 7) : day.slice(0, 4) === date.slice(0, 4);
}

/** The list of /gestion/administratif/contrats: latest first (reference), filtered; counts over every contract. */
export function readContractList(tenantSlug: string, rawQuery: Partial<ContractListQuery>, now: Date): ContractList {
  const t = tenantState(tenantSlug, now);
  const date = normalizeDate(rawQuery.date ?? "") ?? today(now);
  const query: ContractListQuery = {
    q: (rawQuery.q ?? "").slice(0, 80),
    status: rawQuery.status && (STATUSES as string[]).includes(rawQuery.status) ? rawQuery.status : "tous",
    period: rawQuery.period === "mois" || rawQuery.period === "annee" ? rawQuery.period : "tout",
    date,
    page: Number.isInteger(rawQuery.page) && rawQuery.page! >= 0 ? rawQuery.page : 1,
  };
  const all = stateOf(t).contracts;
  const counts = Object.fromEntries(STATUSES.map((st) => [st, all.filter((c) => c.status === st).length])) as Record<ContractStatus, number>;
  const q = normalize(query.q);
  const filteredRows = all
    .filter((c) => query.status === "tous" || c.status === query.status)
    .filter((c) => inPeriod(c.seal?.sealedAt ?? c.createdAt, query.period, query.date))
    .map((c) => rowOf(t, c, now))
    .filter((r) => !q || normalize(`${r.studentName} ${r.reference}`).includes(q) || normalize(r.studentName.split(" ").reverse().join(" ")).includes(q))
    .sort((a, b) => b.reference.localeCompare(a.reference));
  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const page = query.page === 0 ? 0 : Math.min(query.page ?? 1, pageCount);
  const rows = page === 0 ? filteredRows : filteredRows.slice((page - 1) * pageSize, page * pageSize);
  return { now: now.toISOString(), query: { ...query, page }, rows, counts, totalCount: filteredRows.length };
}

/** « Contrats » export: one line per contract of the list, « ; » separated, UTF-8 with BOM (Excel). */
export function readContractsCsv(tenantSlug: string, rawQuery: Partial<ContractListQuery>, now: Date): { fileName: string; content: string } {
  const list = readContractList(tenantSlug, rawQuery, now);
  const cell = (value: string) => (/[";\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const euros = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));
  const header = ["Référence", "Élève", "Statut", "Formule", "Total TTC (€)", "Créé le", "Signé le", "Complétude (%)", "Avenants"];
  const lines = list.rows.map((r) =>
    [
      r.reference,
      r.studentName,
      CONTRACT_STATUS_LABELS[r.status],
      r.formulaName ?? "",
      euros(r.totalTtc),
      formatDateShort(r.createdAt),
      r.sealedAt ? formatDateShort(r.sealedAt) : "",
      String(r.completeness),
      r.amendments.map((a) => `${a.reference} (${CONTRACT_STATUS_LABELS[a.status]})`).join(", "),
    ]
      .map(cell)
      .join(";"),
  );
  return { fileName: `contrats-${today(now)}.csv`, content: `﻿${[header.join(";"), ...lines].join("\r\n")}\r\n` };
}

/** Everything the wizard needs; null when the contract does not exist in this school. */
export function readContractDetail(tenantSlug: string, permissions: Permission[], readOnly: boolean, id: string, now: Date): ContractDetail | null {
  const t = tenantState(tenantSlug, now);
  const c = record(t, id);
  if (!c) return null;
  const s = t.students.get(c.studentId)!;
  const { contract, pieces } = build(t, c, now);
  const evaluationStatus = readContractEvaluationSource(t.slug, c.studentId, now).status;
  const formulas = readFormulaCatalogue(t.slug, now);
  const compatible = formulas.filter((f) => incompatibility(f, pieces.profile, pieces.gearbox) === null);
  const cheapest = compatible.reduce<CatalogueFormula | null>((best, f) => (!best || f.totals.totalTtc < best.totals.totalTtc ? f : best), null);
  const formulaChoices: ContractFormulaChoice[] = formulas.map((formula) => {
    const reason = incompatibility(formula, pieces.profile, pieces.gearbox);
    return {
      formula,
      compatible: reason === null,
      reason,
      belowEvaluation: pieces.evaluation !== null && formula.drivingHours < pieces.evaluation.hours,
      cheapest: cheapest?.id === formula.id,
    };
  });
  const defaults = readContractDefaults(t.slug, now);
  const notice = t.settings.rules.booking.freeCancellationHours;
  const manage = !readOnly && permissions.includes("contrats.gerer");
  const inProgress = c.amendments.some((a) => a.status === "brouillon" || a.status === "a_signer");
  const schoolSigner = contract.signers.find((x) => x.role === "etablissement");
  return {
    now: now.toISOString(),
    contract,
    version: contentVersion(contract),
    remoteRefusal: rolesFor(contract.student.isMinor).flatMap((r) => (r === "etablissement" ? [] : [remoteRefusal(t, s, r, now)])).find((r) => r !== null)?.error ?? null,
    profile: structuredClone(s.profile),
    evaluationStatus,
    evaluationManualAllowed: evaluationStatus !== "signee" && evaluationStatus !== "validee",
    formulaChoices,
    mentions: pieces.mentions,
    defaults: { unitPrices: defaults.unitPrices, cancellationRule: { noticeHours: notice, text: cancellationText(notice) }, durationMonths: defaults.durationMonths },
    history: [...c.events].reverse(),
    can: {
      edit: manage && c.status === "brouillon",
      submit: manage && c.status === "brouillon" && contract.completeness.complete,
      revert: manage && c.status === "a_signer",
      cancel: manage && (c.status === "brouillon" || c.status === "a_signer"),
      signSchool: !readOnly && permissions.includes("contrats.signer") && c.status === "a_signer" && !schoolSigner?.signature,
      collectSignatures: manage && c.status === "a_signer",
      proposeAmendment: manage && c.status === "signe_verrouille" && !inProgress,
    },
  };
}

/** « Délai de prévenance » of the student's signed contract; null without one (the school's rule applies). */
export function contractNoticeHours(t: TenantState, studentId: string): number | null {
  return [...stateOf(t).contracts].reverse().find((x) => x.studentId === studentId && x.status === "signe_verrouille")?.cancellationRule.noticeHours ?? null;
}

/** The contract chip of a student: the latest contract that is not cancelled. Takes the state (store.ts calls it). */
export function readStudentContractSummary(t: TenantState, studentId: string, now: Date): StudentContractSummary {
  const c = [...stateOf(t).contracts].reverse().find((x) => x.studentId === studentId && x.status !== "annule");
  if (!c) return { state: "a_creer", contractId: null, reference: null, completeness: null, submittedAt: null, pendingAmendment: null };
  const pending = c.amendments.find((a) => a.status === "brouillon" || a.status === "a_signer") ?? null;
  return {
    state: c.status as Exclude<ContractStatus, "annule">,
    contractId: c.id,
    reference: c.reference,
    completeness: c.status === "brouillon" ? build(t, c, now).contract.completeness.percent : null,
    submittedAt: c.submittedAt,
    pendingAmendment: pending ? { id: pending.id, reference: pending.reference, status: pending.status, submittedAt: pending.submittedAt } : null,
  };
}

/** A contract or an amendment of this student, by its id (files joined to it). Null: another student's, or unknown. */
export function studentPaperOf(t: TenantState, studentId: string, id: string): { label: string; status: ContractStatus; contractId: string } | null {
  for (const c of stateOf(t).contracts) {
    if (c.studentId !== studentId) continue;
    if (c.id === id) return { label: `Contrat ${c.reference}`, status: c.status, contractId: c.id };
    const amendment = c.amendments.find((a) => a.id === id);
    if (amendment) return { label: `Avenant ${amendment.reference}`, status: amendment.status, contractId: c.id };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Reads (student, parent): never a draft

type Reader = { role: "eleve" | "representant_legal" };

function remoteSigner(records: SignerRecord[], role: Reader["role"]): SignerRecord | undefined {
  return records.find((r) => r.role === role && r.remote !== null);
}

/** The reader sees a signed contract, or one (or an avenant) waiting for their remote signature. */
function visibleTo(c: ContractRecord, reader: Reader): boolean {
  if (c.status === "signe_verrouille") return true;
  return c.status === "a_signer" && remoteSigner(c.signers, reader.role) !== undefined;
}

function clientView(t: TenantState, c: ContractRecord, reader: Reader, now: Date): ClientContract {
  const { contract } = build(t, c, now);
  const { completeness, steps, createdBy, evaluationMode, ...rest } = contract;
  void completeness;
  void steps;
  void createdBy;
  void evaluationMode;
  // Avenants: only those signed, or waiting for this reader's remote signature.
  const amendments = rest.amendments.filter((a) => {
    if (a.status === "signe_verrouille") return true;
    const source = c.amendments.find((x) => x.id === a.id);
    return a.status === "a_signer" && source !== undefined && remoteSigner(source.signers, reader.role) !== undefined;
  });
  let mySignature: ClientContract["mySignature"] = null;
  const target =
    c.status === "a_signer"
      ? { records: c.signers, amendmentId: null }
      : (() => {
          const pending = c.amendments.find((a) => a.status === "a_signer" && remoteSigner(a.signers, reader.role));
          return pending ? { records: pending.signers, amendmentId: pending.id } : null;
        })();
  if (target) {
    const signer = target.records.find((r) => r.role === reader.role);
    if (signer) {
      mySignature = {
        role: reader.role,
        canSign: signer.remote !== null && signer.signature === null && !remoteExpired(signer.remote, now),
        expired: signer.remote !== null && signer.signature === null && remoteExpired(signer.remote, now),
        expiresAt: signer.remote ? remoteExpiry(signer.remote) : null,
        code: signer.remote?.codeSentAt ? { sentAt: signer.remote.codeSentAt, sentTo: signer.remote.sentTo } : null,
        amendmentId: target.amendmentId,
      };
    }
  }
  return { ...rest, amendments, mySignature };
}

/** The signed-in student's contracts (signed, or waiting for their signature), latest first. */
export function readStudentContracts(userId: string, now: Date): ClientContract[] {
  const { t, s } = studentContext(userId, now);
  return stateOf(t)
    .contracts.filter((c) => c.studentId === s.profile.id && visibleTo(c, { role: "eleve" }))
    .reverse()
    .map((c) => clientView(t, c, { role: "eleve" }, now));
}

export function readStudentContract(userId: string, id: string, now: Date): ClientContract | null {
  const { t, s } = studentContext(userId, now);
  const c = record(t, id);
  if (!c || c.studentId !== s.profile.id || !visibleTo(c, { role: "eleve" })) return null;
  return clientView(t, c, { role: "eleve" }, now);
}

/** The child's contracts for their parent (null: child not linked to this parent). */
export function readChildContracts(parentId: string, childId: string | null, now: Date): { childId: string; contracts: ClientContract[] } | null {
  const found = findChild(parentId, childId, now);
  if (!found) return null;
  const { t, s } = found;
  return {
    childId: s.profile.id,
    contracts: stateOf(t)
      .contracts.filter((c) => c.studentId === s.profile.id && visibleTo(c, { role: "representant_legal" }))
      .reverse()
      .map((c) => clientView(t, c, { role: "representant_legal" }, now)),
  };
}

export function readChildContract(parentId: string, childId: string | null, id: string, now: Date): ClientContract | null {
  const found = findChild(parentId, childId, now);
  if (!found) return null;
  const c = record(found.t, id);
  if (!c || c.studentId !== found.s.profile.id || !visibleTo(c, { role: "representant_legal" })) return null;
  return clientView(found.t, c, { role: "representant_legal" }, now);
}

// ---------------------------------------------------------------------------
// Draft (staff): creation and the steps

/** Going with the candidate to the exam costs one driving hour at most, whatever the Réglages say. */
function defaultUnitPrices(t: TenantState, now: Date): ContractRecord["unitPrices"] {
  const prices = readContractDefaults(t.slug, now).unitPrices;
  const hour = prices.find((u) => u.kind === "heure_conduite")?.priceTtc ?? Infinity;
  return prices.map((u) => ({ kind: u.kind, priceTtc: u.kind === "accompagnement_examen" ? Math.min(u.priceTtc, hour) : u.priceTtc, vatRate: u.vatRate }));
}

function newRecord(t: TenantState, studentId: string, createdAt: Date, createdBy: string, now: Date): ContractRecord {
  const st = stateOf(t);
  const seq = ++st.seq;
  const at = createdAt.toISOString();
  const notice = t.settings.rules.booking.freeCancellationHours;
  return {
    id: `ctr-${t.slug}-${seq}`,
    reference: `CTR-${dayKey(at).slice(0, 4)}-${String(seq).padStart(4, "0")}`,
    studentId,
    status: "brouillon",
    createdAt: at,
    createdBy,
    updatedAt: at,
    submittedAt: null,
    cancellation: null,
    evaluationMode: "auto",
    manualEvaluation: null,
    startDate: dayKey(at),
    durationMonths: readContractDefaults(t.slug, now).durationMonths,
    formula: null,
    lines: [],
    unitPrices: defaultUnitPrices(t, now),
    cancellationRule: { noticeHours: notice, text: cancellationText(notice) },
    gapAck: null,
    // « Lien de paiement + relances » by default (decision of 10 Nov).
    payment: { split: null, method: null, followUp: "lien_relances", customDates: false, instalments: [] },
    conclusionMode: null,
    specialConditions: "",
    signers: [],
    frozen: null,
    seal: null,
    amendments: [],
    events: [],
  };
}

/**
 * « Créer le contrat » for a student of the school: a draft with its reference, the unit prices
 * and the duration of the Réglages, the cancellation rule of the booking rules. Codes
 * "introuvable", "archive", "contrat_existant" (a contract in progress or signed: its reference).
 * From a quote, its lines are the formula of the draft: the contract already made from this quote
 * is given back, and a draft still without a formula is completed.
 */
export function writeCreateContract(
  tenantSlug: string,
  actor: User,
  studentId: string,
  now: Date,
  quote?: AcceptedQuote,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  if (s.profile.archived) return { ok: false, code: "archive", error: "Ce dossier est archivé : réactivez-le avant de créer son contrat." };
  const existing = stateOf(t).contracts.find((c) => c.studentId === studentId && c.status !== "annule");
  if (existing && quote && existing.quoteNumber === quote.number) return { ok: true, data: { contract: build(t, existing, now).contract } };
  if (existing && !(quote && existing.status === "brouillon" && !existing.formula)) {
    return {
      ok: false,
      code: "contrat_existant",
      error: `${fullName(s.profile)} a déjà un contrat (${existing.reference}, ${CONTRACT_STATUS_LABELS[existing.status].toLowerCase()}) : reprenez-le ou proposez un avenant.`,
    };
  }
  const c = existing ?? newRecord(t, studentId, now, fullName(actor), now);
  if (!existing) {
    stateOf(t).contracts.push(c);
    addEvent(t, c, fullName(actor), `Brouillon créé pour ${fullName(s.profile)}`, now);
  }
  if (quote) {
    retainQuote(t, actor, c, s, quote, now);
    addEvent(t, c, fullName(actor), `Formule et prix repris du devis ${quote.number}`, now);
  }
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

type AcceptedQuote = Pick<BillingDocument, "number" | "lines" | "totals" | "signature" | "seal" | "quote">;

/**
 * The quote's lines become the contract's: under the catalogue formula they come from, else as a
 * custom one. With them, what the client accepted: discount, schedule, evaluation, funding.
 */
function retainQuote(t: TenantState, actor: User, c: ContractRecord, s: StudentRecord, quote: AcceptedQuote, now: Date): void {
  const catalogue = readFormulaCatalogue(t.slug, now);
  const keyOf = (l: { label: string; quantity: number; unitPriceHt: number; vatRate: number }) => `${l.label}|${l.quantity}|${l.unitPriceHt}|${l.vatRate}`;
  const accepted = quote.lines.filter((l) => l.unitPriceHt >= 0);
  const wanted = accepted.map(keyOf).join("\n");
  const { training, gearbox } = s.profile;
  const formula = catalogue.find((f) => f.lines.map(keyOf).join("\n") === wanted && incompatibility(f, training, gearbox) === null);
  // A quote line has no unit nor « Conduite » flag: those of the same catalogue line, else from its label.
  const known = catalogue.flatMap((f) => f.lines);
  c.quoteNumber = quote.number;
  c.formula = formula
    ? { formulaId: formula.id, name: formula.name, code: formula.code || null, tracks: [...formula.tracks], gearbox: formula.gearbox }
    : { formulaId: null, name: quote.quote?.formula?.name ?? `Formule du devis ${quote.number}`, code: null, tracks: [training], gearbox };
  c.lines = accepted.map(({ label, quantity, unitPriceHt, vatRate, category }) => {
    const { unit, driving } = known.find((l) => l.label === label) ?? inferLine({ label });
    // The category of the quote survives a change of label: it decides what counts as driving hours.
    const drives = category ? DRIVING_CATEGORIES.includes(category) : driving;
    return { label, quantity, unit: drives ? "heure" : unit === "heure" ? "prestation" : unit, unitPriceHt, vatRate, driving: drives };
  });
  const details = quote.quote;
  const reduction = details?.discount ? discountLine(details.discount, c.lines) : null;
  c.discount = details?.discount && reduction ? { kind: details.discount, line: reduction, by: quote.signature?.signedBy ? `Devis ${quote.number}` : fullName(actor), at: quote.signature?.signedAt ?? now.toISOString() } : null;
  c.quoteSnapshot = {
    signedAt: quote.signature?.signedAt ?? null,
    sha256: quote.seal?.sha256 ?? null,
    remoteSale: details?.remoteSale,
    baseTtc: quote.lines.filter((l) => !l.added).reduce((sum, l) => sum + l.totalTtc, 0),
    totalTtc: quote.totals.totalTtc,
    lines: linesKey(billedLines(c)),
  };
  if (details) {
    const { payment, evaluation, company } = details;
    const [funding, funder] = fundingNames(details);
    // « Encaissement manuel » is chosen at step 3: the quote only says how and when the client pays.
    c.payment = {
      split: payment.split,
      method: payment.method,
      followUp: c.payment.followUp ?? "lien_relances",
      // Accepted with the quote: these dates no longer follow the day of the contract.
      customDates: true,
      instalments: payment.instalments.map((i) => ({ dueDate: i.dueDate, offsetDays: null, amount: i.amount })),
    };
    if (evaluation) {
      const signed = readContractEvaluationSource(t.slug, c.studentId, now).attached !== null;
      if (evaluation.source === "papier" && !signed) {
        c.evaluationMode = "bureau";
        c.manualEvaluation = { date: evaluation.date, hours: evaluation.hours, practicalPoints: null };
      }
      c.compliance = { ...EMPTY_CONTRACT_COMPLIANCE, ...c.compliance, support: evaluation.support, evaluator: evaluation.evaluator };
    }
    const terms = [
      `Devis ${quote.number}${quote.signature ? ` accepté le ${formatDateShort(quote.signature.signedAt)}` : ""}.`,
      `Financement : ${funding}${funder ? ` (${funder}${company ? `, SIRET ${company.siret}` : ""})` : ""}.`,
    ];
    if (!c.specialConditions) c.specialConditions = terms.join(" ");
  }
  refreshSchedule(c, now);
}

/** Common checks of a draft write: the contract, a draft. */
function draftOf(t: TenantState, id: string): { c: ContractRecord } | Failure {
  const c = record(t, id);
  if (!c) return NOT_FOUND;
  const blocked = draftOnly(c);
  return blocked ?? { c };
}

/**
 * Step 1: completes the student's file from the wizard (birth place, address, NEPH or its status,
 * legal guardian's quality and address…): writeUpdateStudent (the file's own rules, audit
 * « eleves »). The API layer also checks "eleves.gerer". Codes of updateStudent, plus the draft's.
 */
export function writeSaveContractStudent(
  tenantSlug: string,
  actor: User,
  id: string,
  patch: Partial<StudentInput>,
  now: Date,
): ActionResult<{ contract: TrainingContract; profile: StudentProfile }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  const result = writeUpdateStudent(tenantSlug, actor, c.studentId, patch, now);
  if (!result.ok) return result;
  c.updatedAt = now.toISOString();
  addEvent(t, c, fullName(actor), "Données de l'élève complétées depuis le contrat", now, { audit: false });
  return { ok: true, data: { contract: build(t, c, now).contract, profile: result.data.profile } };
}

/**
 * Step 2: the evaluation (attached automatically, or typed at the office when the student has no
 * signed sheet: code "evaluation_existante"), the planned start and the duration. Code "invalide"
 * with fieldErrors "evaluation.date", "evaluation.hours", "evaluation.practicalPoints",
 * "startDate", "durationMonths".
 */
export function writeSaveContractEvaluation(
  tenantSlug: string,
  actor: User,
  id: string,
  input: ContractEvaluationInput,
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  const fieldErrors: Record<string, string> = {};
  const startDate = normalizeDate(String(input?.startDate ?? ""));
  if (!startDate) fieldErrors.startDate = "Indiquez la date de début prévue (JJ/MM/AAAA).";
  else if (startDate < addDays(today(now), -365) || startDate > addDays(today(now), 365)) fieldErrors.startDate = "La date de début doit être dans l'année qui vient.";
  const months = input?.durationMonths;
  if (!Number.isInteger(months) || months < 1 || months > 36) fieldErrors.durationMonths = "Durée entre 1 et 36 mois.";

  let manual: ContractRecord["manualEvaluation"] = null;
  const mode = input?.evaluation?.mode;
  if (mode !== "auto" && mode !== "bureau") fieldErrors["evaluation.mode"] = "Choisissez la source de l'évaluation.";
  if (mode === "bureau") {
    const status = readContractEvaluationSource(t.slug, c.studentId, now).status;
    if (status === "signee" || status === "validee") {
      return {
        ok: false,
        code: "evaluation_existante",
        error: "L'élève a signé sa fiche d'évaluation dans l'application : le contrat la reprend. Validez-la après le bilan pratique pour y reporter les heures retenues.",
      };
    }
    const entry = input.evaluation as Extract<ContractEvaluationInput["evaluation"], { mode: "bureau" }>;
    const date = normalizeDate(String(entry.date ?? ""));
    if (!date) fieldErrors["evaluation.date"] = "Indiquez la date de l'évaluation (JJ/MM/AAAA).";
    else if (date > today(now)) fieldErrors["evaluation.date"] = "L'évaluation ne peut pas être dans le futur.";
    const hours = Number(entry.hours);
    if (!Number.isFinite(hours) || hours < 1 || hours > 80 || !Number.isInteger(hours * 2)) {
      fieldErrors["evaluation.hours"] = "Heures évaluées entre 1 et 80, par demi-heure.";
    }
    const points = entry.practicalPoints;
    if (points !== null && points !== undefined && (!Number.isFinite(points) || points < 0 || points > GRID_MAX)) {
      fieldErrors["evaluation.practicalPoints"] = `Score entre 0 et ${GRID_MAX}, ou laissez vide.`;
    }
    if (date && !fieldErrors["evaluation.hours"] && !fieldErrors["evaluation.practicalPoints"]) {
      manual = { date, hours, practicalPoints: points ?? null };
    }
  }
  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);

  c.startDate = startDate;
  c.durationMonths = months;
  c.evaluationMode = mode;
  if (mode === "bureau") c.manualEvaluation = manual;
  const summary =
    mode === "bureau" && manual
      ? `Évaluation saisie au bureau : ${formatHours(manual.hours)} évaluées le ${formatDateShort(parisDateTime(manual.date, 12).toISOString())}`
      : "Évaluation de départ rattachée automatiquement";
  addEvent(t, c, fullName(actor), `${summary} · début prévu le ${formatDateShort(parisDateTime(startDate!, 12).toISOString())}, ${months} mois`, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

/**
 * After a change of the lines: the discount follows them (none left without a file fee to give
 * back), then the schedule follows the total while its dates were not typed by hand (« Recalculer »
 * otherwise).
 */
function refreshSchedule(c: ContractRecord, now: Date): void {
  if (c.discount) {
    const line = discountLine(c.discount.kind, c.lines);
    c.discount = line && { ...c.discount, line };
  }
  const p = c.payment;
  if (p.split === null || p.customDates) return;
  const { totals } = contractLines(billedLines(c));
  if (totals.totalTtc <= 0) {
    p.instalments = [];
    return;
  }
  p.instalments = buildSchedule(totals.totalTtc, drivingHoursOf(c.lines), p.split, today(now)).map((i) => ({ dueDate: i.dueDate, offsetDays: i.offsetDays, amount: i.amount }));
}

/**
 * Step 2: retains a formula of the catalogue (its lines are copied into the contract: a frozen
 * copy) or the « Formule personnalisée » (`formulaId` null: the current lines are kept to edit).
 * Code "incompatible" (the reason: track, gearbox, inactive, not a training formula), "introuvable".
 */
export function writeChooseContractFormula(
  tenantSlug: string,
  actor: User,
  id: string,
  formulaId: string | null,
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  const s = t.students.get(c.studentId)!;
  if (formulaId === null) {
    c.formula = { formulaId: null, name: "Formule personnalisée", code: null, tracks: [s.profile.training], gearbox: s.profile.gearbox };
  } else {
    const formula = readFormulaCatalogue(t.slug, now).find((f) => f.id === formulaId);
    if (!formula) return { ok: false, code: "introuvable", error: "Cette formule n'existe plus dans le catalogue." };
    const reason = incompatibility(formula, s.profile.training, s.profile.gearbox);
    if (reason) return { ok: false, code: "incompatible", error: `Cette formule ne correspond pas à la formation de l'élève. ${reason}` };
    c.formula = { formulaId: formula.id, name: formula.name, code: formula.code || null, tracks: [...formula.tracks], gearbox: formula.gearbox };
    c.lines = formula.lines.map((l) => ({ label: l.label, quantity: l.quantity, unit: l.unit, unitPriceHt: l.unitPriceHt, vatRate: l.vatRate, driving: l.driving }));
  }
  refreshSchedule(c, now);
  const { totals } = contractLines(billedLines(c));
  addEvent(t, c, fullName(actor), `Formule retenue : ${c.formula.name} (${formatCurrency(totals.totalTtc / 100)} TTC, ${formatHours(drivingHoursOf(c.lines))} de conduite)`, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

/**
 * Step 2: the lines (« Ajouter / Retirer une prestation », edited quantities and prices), the
 * unit prices outside the package, and the formula's name (custom formula).
 * Each line: label, quantity (2 decimals), unit, unit price HT (cents), VAT rate, « Conduite »
 * (a driving line is counted in hours). Code "formule_requise" before a formula is chosen;
 * "invalide" with fieldErrors "lines.<i>.<field>", "unitPrices.<kind>", "name".
 */
export function writeSaveContractFormula(
  tenantSlug: string,
  actor: User,
  id: string,
  input: {
    name?: string;
    lines: ContractLineInput[];
    unitPrices: Array<{ kind: UnitPriceKind; priceTtc: number }>;
  },
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  if (!c.formula) return { ok: false, code: "formule_requise", error: "Choisissez d'abord une formule du catalogue ou la formule personnalisée." };
  const raw = Array.isArray(input?.lines) ? input.lines : [];
  const { lines: checked, fieldErrors } = validateLines(raw);
  const lines: ContractLineInput[] = checked.map((line, i) => {
    const unit = raw[i]?.unit;
    const driving = raw[i]?.driving === true;
    if (!LINE_UNITS.includes(unit)) fieldErrors[`lines.${i}.unit`] = "Choisissez l'unité : forfait, heure, pack ou prestation.";
    else if (driving && unit !== "heure") fieldErrors[`lines.${i}.unit`] = "Une ligne « Conduite » se compte en heures.";
    return { ...line, unit, driving };
  });
  let name = c.formula.name;
  if (input?.name !== undefined) {
    const cleaned = cleanText(input.name, 80);
    if (!cleaned || cleaned.length < 2) fieldErrors.name = "Nom de la formule : 2 à 80 caractères.";
    else name = cleaned;
  }
  const prices = c.unitPrices.map((u) => ({ ...u }));
  for (const item of Array.isArray(input?.unitPrices) ? input.unitPrices : []) {
    const target = prices.find((u) => u.kind === item?.kind);
    if (!target) continue;
    if (!Number.isInteger(item.priceTtc) || item.priceTtc < 0 || item.priceTtc > 100_000) fieldErrors[`unitPrices.${item.kind}`] = "Prix TTC entre 0 et 1 000 €, au centime près.";
    else target.priceTtc = item.priceTtc;
  }
  const priceOf = (kind: UnitPriceKind) => prices.find((u) => u.kind === kind)?.priceTtc ?? 0;
  if (priceOf("accompagnement_examen") > priceOf("heure_conduite")) {
    fieldErrors["unitPrices.accompagnement_examen"] ??= "Au plus le prix d'une heure de conduite.";
  }
  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);

  c.formula = { ...c.formula, name };
  c.lines = lines;
  c.unitPrices = prices;
  refreshSchedule(c, now);
  const { totals } = contractLines(billedLines(c));
  addEvent(t, c, fullName(actor), `Prestations et tarifs enregistrés : ${formatCurrency(totals.totalTtc / 100)} TTC, ${formatHours(drivingHoursOf(lines))} de conduite`, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

/**
 * « Privilège gérant — remise commerciale tracée » (null: « Aucune remise »): a line of Article 3,
 * with who granted it and when. Codes "interdit" (the manager only), "formule_requise", "invalide".
 */
export function writeSetContractDiscount(
  tenantSlug: string,
  actor: User,
  id: string,
  kind: ContractDiscountKind | null,
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  if (actor.role !== "gerant") return { ok: false, code: "interdit", error: "Seul le gérant accorde ou retire une remise." };
  if (!c.formula) return { ok: false, code: "formule_requise", error: "Choisissez d'abord une formule." };
  if ((c.discount?.kind ?? null) !== kind) {
    const line = kind && discountLine(kind, c.lines);
    if (kind && !line) return { ok: false, code: "invalide", error: "Ce contrat ne facture pas de frais de dossier." };
    const { lines, totals } = contractLines(line ? [...c.lines, line] : c.lines);
    if (line && totals.totalTtc <= 0) return { ok: false, code: "invalide", error: "La remise dépasse le montant du contrat." };
    c.discount = kind && line ? { kind, line, by: fullName(actor), at: now.toISOString() } : null;
    refreshSchedule(c, now);
    addEvent(t, c, fullName(actor), line ? `${line.label} : ${formatCurrency(lines.at(-1)!.totalTtc / 100)} TTC` : "Remise commerciale retirée", now);
  }
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

/**
 * The hours alert of step 2: "complement" adds a line « Heures de conduite complémentaires » of the
 * missing hours at the extra hour's price (Tarifs hors forfait); "garder" keeps the formula and
 * records the acknowledgement (who, when), recalled at step 4. Code "sans_ecart" without a gap.
 */
export function writeResolveContractHoursGap(
  tenantSlug: string,
  actor: User,
  id: string,
  decision: "complement" | "garder",
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  const gap = build(t, c, now).contract.hoursGap;
  if (!gap) return { ok: false, code: "sans_ecart", error: "La formule couvre déjà les heures évaluées." };
  if (decision === "complement") {
    c.lines.push({
      label: "Heures de conduite complémentaires (évaluation préalable)",
      quantity: gap.missingHours,
      unit: "heure",
      unitPriceHt: gap.complement.unitPriceHt,
      vatRate: gap.complement.vatRate,
      driving: true,
    });
    c.gapAck = null;
    refreshSchedule(c, now);
    addEvent(t, c, fullName(actor), `Complément de ${formatHours(gap.missingHours)} ajouté (${formatCurrency(gap.complement.totalTtc / 100)} TTC)`, now);
  } else {
    c.gapAck = { by: fullName(actor), at: now.toISOString(), evaluatedHours: gap.evaluatedHours, drivingHours: gap.drivingHours };
    addEvent(t, c, fullName(actor), `Formule gardée malgré l'écart : ${gap.message}`, now);
  }
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

/** Checks a schedule input against a total; returns the items or field errors (keyed "payment.<field>"). */
function checkSchedule(
  input: ContractPaymentInput | undefined,
  totalCents: number,
  totalHours: number,
  baseDay: string,
  fieldErrors: Record<string, string>,
): PaymentRecord | null {
  const split = input?.split;
  if (!CONTRACT_SPLITS.includes(split as ContractSplit)) fieldErrors["payment.split"] = "Choisissez le fractionnement : comptant, 2×, 3× ou 4×.";
  if (!CONTRACT_PAYMENT_METHODS.includes(input?.method as ContractPaymentMethod)) fieldErrors["payment.method"] = "Choisissez le moyen de paiement.";
  if (!FOLLOW_UPS.includes(input?.followUp as ContractFollowUp)) fieldErrors["payment.followUp"] = "Choisissez la règle de suivi.";
  else if (input?.followUp === "prelevement_auto" && input.method !== "carte") {
    fieldErrors["payment.followUp"] = "Le prélèvement automatique se fait sur la carte enregistrée : choisissez la carte bancaire.";
  }
  if (Object.keys(fieldErrors).some((k) => k.startsWith("payment."))) return null;
  let items: ScheduleItem[];
  let customDates = false;
  if (input!.instalments === undefined) {
    items = buildSchedule(totalCents, totalHours, split as ContractSplit, baseDay).map((i) => ({ dueDate: i.dueDate, offsetDays: i.offsetDays, amount: i.amount }));
  } else {
    const typed = Array.isArray(input!.instalments) ? input!.instalments : [];
    if (typed.length !== split) {
      fieldErrors["payment.instalments"] = `L'échéancier compte ${split} échéance${split! > 1 ? "s" : ""} : recalculez-le.`;
      return null;
    }
    const computed = buildSchedule(totalCents, totalHours, split as ContractSplit, baseDay);
    items = typed.map((item, i) => {
      const dueDate = normalizeDate(String(item?.dueDate ?? ""));
      if (!dueDate) fieldErrors[`payment.instalments.${i}.dueDate`] = "Date invalide (JJ/MM/AAAA).";
      if (!Number.isInteger(item?.amount) || item.amount <= 0) fieldErrors[`payment.instalments.${i}.amount`] = "Montant positif, au centime près.";
      return { dueDate: dueDate ?? "", offsetDays: dueDate === computed[i].dueDate ? computed[i].offsetDays : null, amount: item?.amount };
    });
    customDates = items.some((item, i) => item.dueDate !== computed[i].dueDate);
    if (!Object.keys(fieldErrors).some((k) => k.startsWith("payment."))) {
      const sum = items.reduce((s, i) => s + i.amount, 0);
      if (sum !== totalCents) {
        fieldErrors["payment.instalments"] = `Le total des échéances (${formatCurrency(sum / 100)}) doit être égal au total (${formatCurrency(totalCents / 100)}).`;
      } else if (items.some((item, i) => i > 0 && item.dueDate < items[i - 1].dueDate)) {
        fieldErrors["payment.instalments"] = "Les échéances doivent être dans l'ordre des dates.";
      }
    }
  }
  if (Object.keys(fieldErrors).some((k) => k.startsWith("payment."))) return null;
  return { split: split as ContractSplit, method: input!.method, followUp: input!.followUp, customDates, instalments: items };
}

/**
 * Step 3: fractionnement, moyen, règle de suivi and the schedule (computed when `instalments` is
 * omitted: « Recalculer »). Code "formule_requise" before a priced formula; "invalide" with
 * fieldErrors "payment.split", "payment.method", "payment.followUp", "payment.instalments",
 * "payment.instalments.<i>.dueDate|amount".
 */
export function writeSaveContractPayment(
  tenantSlug: string,
  actor: User,
  id: string,
  input: ContractPaymentInput,
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  const { totals } = contractLines(billedLines(c));
  if (!c.formula || totals.totalTtc <= 0) return { ok: false, code: "formule_requise", error: "Choisissez d'abord la formule et ses prix (étape 2)." };
  const fieldErrors: Record<string, string> = {};
  const payment = checkSchedule(input, totals.totalTtc, drivingHoursOf(c.lines), today(now), fieldErrors);
  if (!payment) return invalid(fieldErrors);
  // The schedule accepted with the quote stays as it is until « Recalculer ».
  c.payment = { ...payment, customDates: payment.customDates || (c.quoteNumber !== undefined && input.instalments !== undefined) };
  const amounts = payment.instalments.map((i) => formatCurrency(i.amount / 100)).join(" / ");
  addEvent(
    t,
    c,
    fullName(actor),
    `Échéancier enregistré : ${payment.split}× (${amounts}), ${CONTRACT_PAYMENT_METHOD_LABELS[payment.method!].toLowerCase()}, ${FOLLOW_UP_LABELS[payment.followUp!].toLowerCase()}`,
    now,
  );
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

/**
 * The mode of conclusion alone, saved as soon as it is chosen (steps 4 and 5). `rev` counts the
 * choices: one that arrives after a newer choice is refused (code "perime"), whatever the order of
 * the network.
 */
export function writeChooseConclusionMode(
  tenantSlug: string,
  actor: User,
  id: string,
  input: { conclusionMode: ContractConclusionMode; rev: number },
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  if (!CONCLUSION_MODES.includes(input?.conclusionMode)) return invalid({ conclusionMode: CONCLUSION_REQUIRED });
  if (!Number.isInteger(input.rev) || input.rev <= (c.conclusionRev ?? 0)) {
    return { ok: false, code: "perime", error: "Un choix plus récent est déjà enregistré : c'est lui qui est affiché." };
  }
  c.conclusionRev = input.rev;
  if (c.conclusionMode !== input.conclusionMode) {
    c.conclusionMode = input.conclusionMode;
    addEvent(t, c, fullName(actor), `Mode de conclusion : ${CONCLUSION_MODE_LABELS[input.conclusionMode].toLowerCase()}${withdrawalApplies(input.conclusionMode) ? " (rétractation de 14 jours)" : ""}`, now);
  }
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

const EMPTY_CONTRACT_COMPLIANCE: ContractCompliance = {
  place: "",
  support: null,
  evaluator: "",
  evaluatorLicence: "",
  evaluatorLicenceDate: null,
  theory: "",
  practice: "",
  examRegistration: "",
  rulesAnnexed: false,
};

/** « Informations du contrat » as typed at step 4. */
function checkCompliance(input: ContractCompliance, now: Date, fieldErrors: Record<string, string>): ContractCompliance {
  const line = (key: "place" | "evaluator" | "evaluatorLicence" | "examRegistration", max: number) => {
    const value = String(input[key] ?? "").replace(/\s+/g, " ").trim();
    if (value.length > max) fieldErrors[`compliance.${key}`] = `${max} caractères au plus.`;
    return value;
  };
  const text = (key: "theory" | "practice") => {
    const value = String(input[key] ?? "").replace(/\r\n/g, "\n").trim();
    if (value.length > 600) fieldErrors[`compliance.${key}`] = "600 caractères au plus.";
    return value;
  };
  const date = input.evaluatorLicenceDate ? normalizeDate(String(input.evaluatorLicenceDate)) : null;
  if (input.evaluatorLicenceDate && (!date || date > today(now))) fieldErrors["compliance.evaluatorLicenceDate"] = "Date de délivrance invalide ou dans le futur.";
  if (input.support !== null && !EVALUATION_SUPPORTS.includes(input.support)) fieldErrors["compliance.support"] = "Choisissez le moyen d'évaluation dans la liste.";
  return {
    place: line("place", 80),
    support: input.support,
    evaluator: line("evaluator", 80),
    evaluatorLicence: line("evaluatorLicence", 40),
    evaluatorLicenceDate: date,
    theory: text("theory"),
    practice: text("practice"),
    examRegistration: line("examRegistration", 160),
    rulesAnnexed: input.rulesAnnexed === true,
  };
}

/**
 * « Compléter automatiquement »: fills only what is empty, from the school's settings, the
 * validated evaluation, the lines of the contract and the texts the school kept. What has no
 * source stays empty and is named in `missing`: nothing is made up.
 */
export function writeAutofillCompliance(tenantSlug: string, actor: User, id: string, now: Date): ActionResult<{ filled: number; missing: string[] }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  const { contract } = build(t, c, now);
  const texts = stateOf(t).texts;
  const listed = (driving: boolean) => (contract.formula?.lines ?? []).filter((l) => l.unitPriceHt >= 0 && (driving ? l.driving : categoryOf(l.label) === "code")).map((l) => `${l.label} (${quantityLabel(l.quantity, l.unit)})`).join(", ");
  const before = { ...EMPTY_CONTRACT_COMPLIANCE, ...c.compliance };
  const next: ContractCompliance = {
    ...before,
    place: before.place || contract.school.address.city,
    evaluator: before.evaluator || (contract.evaluationSheet?.validation?.validatedBy ?? ""),
    theory: before.theory || texts?.theory || listed(false).slice(0, 600),
    practice: before.practice || texts?.practice || listed(true).slice(0, 600),
    examRegistration: before.examRegistration || (texts?.examRegistration ?? ""),
    rulesAnnexed: before.rulesAnnexed || (texts?.rulesAnnexed ?? false),
  };
  const filled = (Object.keys(next) as Array<keyof ContractCompliance>).filter((k) => next[k] !== before[k]).length;
  const labels: Array<[boolean, string]> = [
    [!next.support, "moyen d'évaluation"],
    [!next.evaluator, "évaluateur"],
    [!next.evaluatorLicence, "autorisation d'enseigner"],
    [!next.examRegistration, "responsable de l'inscription aux épreuves"],
  ];
  if (filled > 0) {
    c.compliance = next;
    addEvent(t, c, fullName(actor), "Informations du contrat complétées depuis les réglages, l'évaluation et les modèles", now);
  }
  return { ok: true, data: { filled, missing: labels.filter(([empty]) => empty).map(([, label]) => label) } };
}

/** « Garder ces textes comme modèle »: refused when a text names the student or their guardian (code "nominatif"). */
export function writeKeepContractTexts(tenantSlug: string, actor: User, id: string, now: Date): ActionResult {
  const t = tenantState(tenantSlug, now);
  const c = record(t, id);
  if (!c) return NOT_FOUND;
  const { theory, practice, examRegistration, rulesAnnexed } = c.compliance ?? EMPTY_CONTRACT_COMPLIANCE;
  const all = normalize(`${theory} ${practice} ${examRegistration}`);
  if (!all) return { ok: false, code: "vide", error: "Renseignez et enregistrez d'abord les textes à garder." };
  const { student, guardian } = build(t, c, now).contract;
  const personal = [student.firstName, student.lastName, student.email, student.phone, student.neph, ...(guardian ? [...guardian.name.split(/\s+/), guardian.email, guardian.phone] : [])]
    .map((v) => normalize(v ?? ""))
    .filter((v) => v.length > 2);
  const words = new Set(all.split(/[^\p{L}\p{N}@.+-]+/u));
  if (personal.some((v) => (/\s/.test(v) ? all.includes(v) : words.has(v)))) {
    return { ok: false, code: "nominatif", error: "Ces textes citent l'élève ou son représentant : retirez les données personnelles avant de les garder comme modèle." };
  }
  stateOf(t).texts = { theory, practice, examRegistration, rulesAnnexed };
  logAudit(t, fullName(actor), "contrats", "Textes du contrat gardés comme modèle", now);
  return { ok: true };
}

/** The contract made from a quote, and whether the student has a contract signed by everybody (billing opens then). */
export function readQuoteContract(t: TenantState, quoteNumber: string, studentId: string | null): { contract: { id: string; reference: string; status: ContractStatus } | null; billable: boolean } {
  const { contracts } = stateOf(t);
  const c = contracts.find((x) => x.quoteNumber === quoteNumber && x.status !== "annule");
  return {
    contract: c ? { id: c.id, reference: c.reference, status: c.status } : null,
    billable: c ? c.status === "signe_verrouille" : contracts.some((x) => x.studentId === studentId && x.status === "signe_verrouille"),
  };
}

/** Step 4: special conditions (2 000 characters at most), printed details, and the mode of conclusion and the cancellation rule when they are given. */
export function writeSaveContractControl(
  tenantSlug: string,
  actor: User,
  id: string,
  input: { conclusionMode?: ContractConclusionMode; specialConditions: string; compliance?: ContractCompliance; cancellationRule?: ContractCancellationRule },
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  const fieldErrors: Record<string, string> = {};
  if (input?.conclusionMode !== undefined && !CONCLUSION_MODES.includes(input.conclusionMode)) fieldErrors.conclusionMode = CONCLUSION_REQUIRED;
  const compliance = input?.compliance ? checkCompliance(input.compliance, now, fieldErrors) : undefined;
  const conditions = String(input?.specialConditions ?? "").replace(/\r\n/g, "\n").trim();
  if (conditions.length > 2000) fieldErrors.specialConditions = "2 000 caractères au plus.";
  const rule = input?.cancellationRule && { noticeHours: input.cancellationRule.noticeHours, text: String(input.cancellationRule.text ?? "").replace(/\r\n/g, "\n").trim() };
  if (rule) {
    if (!Number.isInteger(rule.noticeHours) || rule.noticeHours < 0 || rule.noticeHours > 168) fieldErrors["cancellationRule.noticeHours"] = "Choisissez le délai d'annulation.";
    if (!rule.text) fieldErrors["cancellationRule.text"] = "Saisissez les conditions de facturation (annulation et absence).";
    else if (rule.text.length > 1500) fieldErrors["cancellationRule.text"] = "1 500 caractères au plus.";
  }
  if (Object.keys(fieldErrors).length > 0) return invalid(fieldErrors);
  if (input.conclusionMode) c.conclusionMode = input.conclusionMode;
  if (compliance) c.compliance = compliance;
  if (rule) c.cancellationRule = rule;
  c.specialConditions = conditions;
  addEvent(t, c, fullName(actor), `Conformité enregistrée${c.conclusionMode ? ` : ${CONCLUSION_MODE_LABELS[c.conclusionMode].toLowerCase()}${withdrawalApplies(c.conclusionMode) ? " (rétractation de 14 jours)" : ""}` : ""}`, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

/**
 * « Valider le contrat & lancer la signature »: refused until the completeness is 100 % (code
 * "incomplet", the rubrics to complete in `error`), without the « J'ai relu » box ("relecture"),
 * when the contract changed since the screen reread ("version"), or for a remote signature by
 * somebody without a space ("sans_compte"): nothing is frozen then. Freezes the student, the guardian, the school's mentions and the
 * evaluation, sets the contract date (today) and the signers (2, or 3 for a minor at that date).
 */
export function writeSubmitContract(tenantSlug: string, actor: User, id: string, input: ContractSubmitInput, now: Date): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = draftOf(t, id);
  if ("ok" in found) return found;
  const { c } = found;
  const s = t.students.get(c.studentId)!;
  if (s.profile.archived) return { ok: false, code: "archive", error: "Ce dossier est archivé : le contrat ne peut pas partir en signature." };
  const { contract } = build(t, c, now);
  if (!contract.completeness.complete) {
    const todo = contract.completeness.rubrics.filter((r) => r.applicable && !r.complete).map((r) => r.label);
    if (!c.conclusionMode && todo.length === 1) return { ok: false, code: "incomplet", error: CONCLUSION_REQUIRED };
    return { ok: false, code: "incomplet", error: `Le contrat est complet à ${contract.completeness.percent} % : complétez ${todo.join(", ")} avant de passer à la signature.` };
  }
  if (input?.reread !== true) return { ok: false, code: "relecture", error: "Relisez le contrat et ses annexes, puis cochez la case avant de lancer la signature." };
  if (input.version !== contentVersion(contract)) return { ok: false, code: "version", error: "Le contrat a changé depuis votre relecture : relisez l'aperçu à jour, puis validez." };
  if (input.channel !== "face_a_face" && input.channel !== "distance") return { ok: false, code: "canal", error: "Choisissez comment recueillir les signatures." };
  const remote = input.channel === "distance";
  const remoteRoles = remote ? rolesFor(contract.student.isMinor).filter((r) => r !== "etablissement") : [];
  for (const role of remoteRoles) {
    const refusal = remoteRefusal(t, s, role, now);
    if (refusal) return refusal;
  }
  freeze(t, c, s, now);
  c.status = "a_signer";
  c.submittedAt = now.toISOString();
  addEvent(t, c, fullName(actor), `Contrat et annexes relus, passé à la signature (${c.signers.length} signataires, ${remote ? "lien à distance" : "sur place"}) : contenu figé`, now);
  for (const signer of c.signers) if (remoteRoles.some((r) => r === signer.role)) openRemote(s, signer, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

function freeze(t: TenantState, c: ContractRecord, s: StudentRecord, now: Date): void {
  const contractDate = today(now);
  const school = liveSchool(t, now);
  const student = liveStudent(t, s, contractDate);
  const guardian = student.isMinor ? liveGuardian(t, s, now) : null;
  const signerNames: Frozen["signerNames"] = {};
  for (const role of rolesFor(student.isMinor)) signerNames[role] = signerNameOf(role, school, student, guardian);
  c.frozen = {
    contractDate,
    school,
    student,
    guardian,
    profile: s.profile.training,
    gearbox: s.profile.gearbox,
    evaluation: liveEvaluation(t, c, now),
    evaluationSheet: liveEvaluationSheet(t, c, now),
    signerNames,
  };
  c.signers = rolesFor(student.isMinor).map((role) => ({ role, signature: null, remote: null }));
}

/** « Revenir au brouillon » (a contract to sign): the signatures already given and the remote requests are cleared. */
export function writeRevertContract(tenantSlug: string, actor: User, id: string, now: Date): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const c = record(t, id);
  if (!c) return NOT_FOUND;
  if (c.status !== "a_signer") return { ok: false, code: "statut", error: "Seul un contrat en cours de signature revient au brouillon." };
  const cleared = c.signers.filter((x) => x.signature).length;
  c.status = "brouillon";
  c.frozen = null;
  c.signers = [];
  c.submittedAt = null;
  addEvent(t, c, fullName(actor), `Revenu au brouillon${cleared > 0 ? ` : ${cleared} signature${cleared > 1 ? "s" : ""} effacée${cleared > 1 ? "s" : ""}` : ""}`, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

/** Abandons a draft or a contract to sign (status "annule", kept in the list). Reason: 500 characters at most. */
export function writeCancelContract(tenantSlug: string, actor: User, id: string, reason: string, now: Date): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const c = record(t, id);
  if (!c) return NOT_FOUND;
  if (c.status !== "brouillon" && c.status !== "a_signer") {
    return c.status === "annule" ? CANCELLED : LOCKED;
  }
  const why = String(reason ?? "").replace(/\s+/g, " ").trim().slice(0, 500) || "Brouillon abandonné";
  c.status = "annule";
  c.cancellation = { at: now.toISOString(), by: fullName(actor), reason: why };
  for (const signer of c.signers) signer.remote = null;
  addEvent(t, c, fullName(actor), `Contrat annulé : ${why}`, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

// ---------------------------------------------------------------------------
// Signatures

const SIGNATURE_STROKES_MAX = 60;
const SIGNATURE_POINTS_MAX = 600;
const CODE_ATTEMPTS_MAX = 5;

/** A drawn signature (moniteur pad): PNG data URL of 200 Ko at most, or normalized strokes. Null when unreadable. */
export function checkDrawing(value: unknown): FieldSignature | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.format === "png") return typeof v.dataUrl === "string" && checkSignature(v.dataUrl) === null ? { format: "png", dataUrl: v.dataUrl } : null;
  if (v.format !== "strokes" || !Array.isArray(v.strokes) || v.strokes.length === 0 || v.strokes.length > SIGNATURE_STROKES_MAX) return null;
  const strokes: Array<Array<[number, number]>> = [];
  let points = 0;
  const inPad = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
  for (const stroke of v.strokes) {
    if (!Array.isArray(stroke) || stroke.length === 0) return null;
    const list: Array<[number, number]> = [];
    for (const p of stroke) {
      if (!Array.isArray(p) || p.length !== 2 || !inPad(p[0]) || !inPad(p[1])) return null;
      list.push([p[0], p[1]]);
    }
    points += list.length;
    strokes.push(list);
  }
  return points >= 4 && points <= SIGNATURE_POINTS_MAX ? { format: "strokes", strokes } : null;
}

/** The SMS code typed before a remote signature (mock: 123456): null when right, each wrong one counts. */
export function checkSmsCode(sent: { codeSentAt: string | null; attempts: number } | undefined, typed: unknown): Failure | null {
  if (!sent?.codeSentAt) return { ok: false, code: "code_requis", error: "Demandez d'abord le code de signature : il est envoyé par SMS." };
  if (sent.attempts >= CODE_ATTEMPTS_MAX) return { ok: false, code: "code_bloque", error: "Trop d'essais : demandez un nouveau code." };
  if (String(typed ?? "").replace(/\s/g, "") === MOCK_SIGNATURE_CODE) return null;
  sent.attempts++;
  const left = CODE_ATTEMPTS_MAX - sent.attempts;
  return left > 0
    ? { ok: false, code: "code_invalide", error: `Code incorrect : il vous reste ${left} essai${left > 1 ? "s" : ""}.` }
    : { ok: false, code: "code_bloque", error: "Trop d'essais : demandez un nouveau code." };
}

type Target = { c: ContractRecord; a: AmendmentRecord | null; signers: SignerRecord[] };

/** The contract (or its avenant) to sign: status "a_signer". */
function targetOf(t: TenantState, id: string, amendmentId: string | null): Target | Failure {
  const c = record(t, id);
  if (!c) return NOT_FOUND;
  if (amendmentId) {
    const a = c.amendments.find((x) => x.id === amendmentId);
    if (!a) return { ok: false, code: "introuvable", error: "Cet avenant n'existe pas ou plus." };
    if (a.status !== "a_signer") return { ok: false, code: "statut", error: a.status === "brouillon" ? "L'avenant n'est pas encore passé à la signature." : "Cet avenant n'attend plus de signature." };
    return { c, a, signers: a.signers };
  }
  if (c.status !== "a_signer") {
    return { ok: false, code: "statut", error: c.status === "brouillon" ? "Le contrat n'est pas encore passé à la signature." : "Ce contrat n'attend plus de signature." };
  }
  return { c, a: null, signers: c.signers };
}

/** Records one signature; at the last one, seals and applies. */
function sign(
  t: TenantState,
  target: Target,
  role: ContractSignerRole,
  drawingRaw: unknown,
  acknowledged: unknown,
  channel: ContractSignatureChannel,
  collectedBy: string,
  deviceRaw: unknown,
  now: Date,
): ActionResult<{ contract: TrainingContract; sealed: boolean }> {
  const signer = target.signers.find((r) => r.role === role);
  if (!signer) return { ok: false, code: "non_requis", error: "Cette signature n'est pas demandée pour ce contrat." };
  if (signer.signature) return { ok: false, code: "deja_signe", error: "Cette signature a déjà été donnée." };
  if (acknowledged !== true) {
    return { ok: false, code: "acquittement", error: "Cochez « Lu et approuvé » pour confirmer avoir lu le contrat et en accepter les conditions." };
  }
  const drawing = checkDrawing(drawingRaw);
  if (!drawing) return { ok: false, code: "signature_invalide", error: "La signature n'a pas pu être lue : effacez le tracé et signez à nouveau." };
  const device =
    cleanText(typeof deviceRaw === "string" ? deviceRaw : "", 80) ??
    (channel === "face_a_face" ? "Appareil de l'auto-école" : role === "representant_legal" ? "Espace parent (signature à distance)" : "Espace élève (signature à distance)");
  const { c, a } = target;
  signer.signature = {
    signedAt: now.toISOString(),
    channel,
    mention: SIGNATURE_MENTION,
    acknowledgement: SIGNATURE_ACKNOWLEDGEMENT,
    drawing,
    collectedBy,
    device,
    ip: mockIp(`${a?.id ?? c.id}:${role}:${now.toISOString()}`),
  };
  if (signer.remote) signer.remote.codeSentAt = null;
  const reference = a?.reference ?? c.reference;
  const names = build(t, c, now).contract.signers;
  const name = names.find((x) => x.role === role)?.name ?? role;
  addEvent(t, c, collectedBy, `${reference} : signature ${role === "etablissement" ? "de l'établissement" : role === "eleve" ? "de l'élève" : "du représentant légal"} (${name}, ${channel === "face_a_face" ? "face à face" : "à distance"})`, now);
  const sealed = target.signers.every((r) => r.signature !== null);
  if (sealed) {
    if (a) sealAmendment(t, c, a, now);
    else sealContract(t, c, now);
  }
  return { ok: true, data: { contract: build(t, c, now).contract, sealed } };
}

/** Schedule dates follow the day of the last signature (unless typed by hand). */
function rebaseSchedule(p: PaymentRecord, day: string): void {
  if (p.customDates) return;
  p.instalments = p.instalments.map((i) => (i.offsetDays === null ? i : { ...i, dueDate: addDays(day, i.offsetDays) }));
}

function sealContract(t: TenantState, c: ContractRecord, now: Date, pay?: SeedPay): void {
  const last = c.signers.map((r) => r.signature!).sort((x, y) => x.signedAt.localeCompare(y.signedAt)).at(-1)!;
  rebaseSchedule(c.payment, dayKey(last.signedAt));
  c.status = "signe_verrouille";
  // The fingerprint covers the content as signed (statuses of the instalments excluded).
  const { contract } = build(t, c, now);
  c.seal = { sha256: sha256(contractSealText(contract)), sealedAt: now.toISOString(), device: last.device, ip: last.ip };
  for (const signer of c.signers) signer.remote = signer.remote ? { ...signer.remote, codeSentAt: null } : null;
  applyContract(t, c, contract, now, pay);
  addEvent(t, c, "Plateforme", `Signé et verrouillé : empreinte SHA-256 ${c.seal.sha256.slice(0, 12)}…, forfait et échéancier de l'élève mis à jour`, now);
}

function sealAmendment(t: TenantState, c: ContractRecord, a: AmendmentRecord, now: Date, pay?: SeedPay): void {
  const last = a.signers.map((r) => r.signature!).sort((x, y) => x.signedAt.localeCompare(y.signedAt)).at(-1)!;
  rebaseSchedule(a.payment, dayKey(last.signedAt));
  a.status = "signe_verrouille";
  const view = build(t, c, now).contract.amendments.find((x) => x.id === a.id)!;
  a.seal = { sha256: sha256(amendmentSealText(c, view)), sealedAt: now.toISOString(), device: last.device, ip: last.ip };
  applyAmendment(t, c, a, view, now, pay);
  addEvent(t, c, "Plateforme", `${a.reference} signé et verrouillé : empreinte SHA-256 ${a.seal.sha256.slice(0, 12)}…, forfait et échéancier mis à jour`, now);
}

/** store.ts's own payment seed (payment + invoice numbered later in date order). */
export type SeedPay = (s: StudentRecord, date: Date, label: string, amount: number, hours: number, method: PaymentMethod) => { invoiceNumber: string };

/** Adds the schedule to the student's plan; with the automatic debit, the first instalment is collected now (mock Stripe). */
function addInstalments(
  t: TenantState,
  s: StudentRecord,
  idPrefix: string,
  reference: string,
  labelPrefix: string,
  payment: ContractPayment,
  now: Date,
  pay?: SeedPay,
): void {
  const count = payment.instalments.length;
  const signedOn = today(now);
  for (const i of payment.instalments) {
    const installment: Installment = {
      id: `${idPrefix}-ech-${i.index}`,
      label: `${labelPrefix}échéance ${i.index}/${count}`,
      amount: i.amount / 100,
      hours: i.hours,
      // Accepted with an earlier quote: nothing is late before the contract exists.
      dueAt: endOfDay(i.dueDate < signedOn ? signedOn : i.dueDate),
      status: "a_venir",
      contractReference: reference,
      ...(payment.followUp === "manuel" && { manual: true as const }),
    };
    s.installments.push(installment);
    if (i.index === 1 && payment.followUp === "prelevement_auto" && payment.method === "carte" && !pay) {
      const invoice = recordPayment(t, s.profile.id, now, `${packageNameOf(s)} · ${installment.label}`, installment.amount, installment.hours, "carte");
      Object.assign(installment, { status: "payee", paidAt: now.toISOString(), paidMethod: "carte" as const, invoiceNumber: invoice.number });
    }
  }
}

function applyContract(t: TenantState, c: ContractRecord, contract: TrainingContract, now: Date, pay?: SeedPay): void {
  const s = t.students.get(c.studentId)!;
  const formula = contract.formula!;
  s.package = { id: formula.formulaId ?? c.id, name: formula.name, hours: formula.drivingHours, price: formula.totals.totalTtc / 100 };
  // The contract's schedule replaces what was left to pay on the previous plan.
  s.installments = s.installments.filter((i) => i.status === "payee");
  addInstalments(t, s, c.id, c.reference, "", contract.payment, now, pay);
}

function applyAmendment(t: TenantState, c: ContractRecord, a: AmendmentRecord, view: ContractAmendment, now: Date, pay?: SeedPay): void {
  const s = t.students.get(c.studentId)!;
  const prefix = `Avenant ${a.reference.split("-").at(-1)} · `;
  if (a.kind === "echeancier") {
    const replaced = new Set(a.remaining?.instalmentIds ?? []);
    s.installments = s.installments.filter((i) => !(replaced.has(i.id) && i.status !== "payee"));
  } else if (s.package) {
    s.package = {
      ...s.package,
      hours: Math.round((s.package.hours + view.drivingHours) * 100) / 100,
      price: Math.round((s.package.price + view.totals.totalTtc / 100) * 100) / 100,
    };
  }
  addInstalments(t, s, a.id, a.reference, prefix, view.payment, now, pay);
}

/**
 * Face-to-face signature on the school's device (staff): the school's card needs `canSignSchool`
 * ("contrats.signer", checked by the API layer too). Codes "statut", "non_requis", "deja_signe",
 * "acquittement", "signature_invalide", "interdit".
 */
export function writeSignContractInPerson(
  tenantSlug: string,
  actor: User,
  canSignSchool: boolean,
  id: string,
  amendmentId: string | null,
  input: ContractSignatureInput,
  now: Date,
): ActionResult<{ contract: TrainingContract; sealed: boolean }> {
  const t = tenantState(tenantSlug, now);
  const target = targetOf(t, id, amendmentId);
  if ("ok" in target) return target;
  if (input?.role === "etablissement" && !canSignSchool) {
    return { ok: false, code: "interdit", error: "Seul le gérant (ou une personne autorisée) signe pour l'établissement." };
  }
  return sign(t, target, input?.role, input?.signature, input?.acknowledged, "face_a_face", fullName(actor), input?.device, now);
}

/** Why this person cannot sign from their own space (null: they can). */
function remoteRefusal(t: TenantState, s: StudentRecord, role: Reader["role"], now: Date): Failure | null {
  if (role === "eleve") {
    if (findUserById(s.profile.id)?.role === "eleve") return null;
    return { ok: false, code: "sans_compte", error: `${fullName(s.profile)} n'a pas encore d'espace élève : faites-le signer sur cet appareil.` };
  }
  if (s.profile.legalGuardian && linkedParentId(t.slug, s, now) !== null) return null;
  return { ok: false, code: "sans_compte", error: "Le représentant légal n'a pas d'espace parent rattaché à cet élève : faites-le signer sur cet appareil." };
}

/** A new request replaces the last one: 7 days again, and the code already sent no longer signs. */
function openRemote(s: StudentRecord, signer: SignerRecord, now: Date): void {
  const phone = signer.role === "eleve" ? s.profile.phone : (s.profile.legalGuardian?.phone ?? "");
  signer.remote = { sentAt: now.toISOString(), sentTo: maskPhone(phone), codeSentAt: null, attempts: 0 };
}

/**
 * « Créer le lien de signature »: the student signs from their space, the legal guardian from the
 * parent space (SMS code, mock), for 7 days. The school passes the link on itself. Code "sans_compte" when the person has no
 * account to sign from (sign face to face then), "non_requis", "deja_signe", "statut".
 */
export function writeSendContractForRemoteSignature(
  tenantSlug: string,
  actor: User,
  id: string,
  amendmentId: string | null,
  roles: Array<"eleve" | "representant_legal">,
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const target = targetOf(t, id, amendmentId);
  if ("ok" in target) return target;
  const { c } = target;
  const s = t.students.get(c.studentId)!;
  const wanted = [...new Set(Array.isArray(roles) ? roles : [])].filter((r) => r === "eleve" || r === "representant_legal");
  if (wanted.length === 0) return invalid({ roles: "Choisissez à qui envoyer la demande de signature." });
  const sent: string[] = [];
  for (const role of wanted) {
    const signer = target.signers.find((r) => r.role === role);
    if (!signer) return { ok: false, code: "non_requis", error: "Le représentant légal ne signe que pour un élève mineur." };
    if (signer.signature) continue;
    const refusal = remoteRefusal(t, s, role, now);
    if (refusal) return refusal;
    openRemote(s, signer, now);
    sent.push(role === "eleve" ? "l'élève" : "le représentant légal");
  }
  if (sent.length > 0) addEvent(t, c, fullName(actor), `${target.a?.reference ?? c.reference} : lien de signature à distance (${REMOTE_SIGNATURE_DAYS} jours) créé pour ${sent.join(" et ")}`, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

/** The reader's target: the contract waiting for their signature, or its avenant. */
function remoteTargetOf(t: TenantState, c: ContractRecord, role: Reader["role"], amendmentId: string | null, now: Date): { target: Target; signer: SignerRecord } | Failure {
  const target = targetOf(t, c.id, amendmentId);
  if ("ok" in target) return target;
  const signer = target.signers.find((r) => r.role === role);
  if (!signer?.remote) return { ok: false, code: "non_demande", error: "Votre auto-école ne vous a pas demandé de signer ce document à distance." };
  if (signer.signature) return { ok: false, code: "deja_signe", error: "Vous avez déjà signé ce document." };
  if (remoteExpired(signer.remote, now)) return { ok: false, code: "expire", error: `Ce lien de signature a expiré (${REMOTE_SIGNATURE_DAYS} jours). Demandez-en un nouveau à votre auto-école.` };
  return { target, signer };
}

function requestCode(t: TenantState, c: ContractRecord, role: Reader["role"], amendmentId: string | null, now: Date): ActionResult<{ sentTo: string; sentAt: string }> {
  const found = remoteTargetOf(t, c, role, amendmentId, now);
  if ("ok" in found) return found;
  found.signer.remote!.codeSentAt = now.toISOString();
  found.signer.remote!.attempts = 0;
  return { ok: true, data: { sentTo: found.signer.remote!.sentTo, sentAt: now.toISOString() } };
}

function signRemote(
  t: TenantState,
  c: ContractRecord,
  role: Reader["role"],
  signerName: string,
  amendmentId: string | null,
  input: ContractRemoteSignatureInput,
  now: Date,
): ActionResult<{ contract: ClientContract; sealed: boolean }> {
  const found = remoteTargetOf(t, c, role, amendmentId, now);
  if ("ok" in found) return found;
  if (input?.version !== (found.target.a ?? c).submittedAt) return { ok: false, code: "version", error: "Ce document a été modifié depuis que vous l'avez ouvert. Rechargez la page et relisez-le avant de signer." };
  const wrongCode = checkSmsCode(found.signer.remote!, input?.code);
  if (wrongCode) return wrongCode;
  const result = sign(t, found.target, role, input?.signature, input?.acknowledged, "distance", signerName, input?.device, now);
  if (!result.ok) return result;
  return { ok: true, data: { contract: clientView(t, c, { role }, now), sealed: result.data.sealed } };
}

/** The signed-in student asks for the SMS code (mock: 123456). Codes "introuvable", "non_demande", "deja_signe", "statut". */
export function writeRequestStudentSignatureCode(userId: string, id: string, amendmentId: string | null, now: Date): ActionResult<{ sentTo: string; sentAt: string }> {
  const { t, s } = studentContext(userId, now);
  const c = record(t, id);
  if (!c || c.studentId !== s.profile.id) return NOT_FOUND;
  return requestCode(t, c, "eleve", amendmentId, now);
}

/** The signed-in student signs remotely (drawing, « Lu et approuvé », SMS code). Codes of requestCode + "code_requis", "code_invalide", "code_bloque", "acquittement", "signature_invalide". */
export function writeSignStudentContract(
  userId: string,
  id: string,
  amendmentId: string | null,
  input: ContractRemoteSignatureInput,
  now: Date,
): ActionResult<{ contract: ClientContract; sealed: boolean }> {
  const { t, s } = studentContext(userId, now);
  const c = record(t, id);
  if (!c || c.studentId !== s.profile.id) return NOT_FOUND;
  return signRemote(t, c, "eleve", fullName(s.profile), amendmentId, input, now);
}

export function writeRequestGuardianSignatureCode(
  parentId: string,
  childId: string,
  id: string,
  amendmentId: string | null,
  now: Date,
): ActionResult<{ sentTo: string; sentAt: string }> {
  const found = findChild(parentId, childId, now);
  if (!found) return { ok: false, code: "introuvable", error: "Cet élève n'est pas rattaché à votre compte." };
  const c = record(found.t, id);
  if (!c || c.studentId !== found.s.profile.id) return NOT_FOUND;
  return requestCode(found.t, c, "representant_legal", amendmentId, now);
}

export function writeSignGuardianContract(
  parentId: string,
  childId: string,
  id: string,
  amendmentId: string | null,
  input: ContractRemoteSignatureInput,
  now: Date,
): ActionResult<{ contract: ClientContract; sealed: boolean }> {
  const found = findChild(parentId, childId, now);
  if (!found) return { ok: false, code: "introuvable", error: "Cet élève n'est pas rattaché à votre compte." };
  const c = record(found.t, id);
  if (!c || c.studentId !== found.s.profile.id) return NOT_FOUND;
  const parent = findUserById(parentId);
  return signRemote(found.t, c, "representant_legal", parent ? fullName(parent) : "Représentant légal", amendmentId, input, now);
}

// ---------------------------------------------------------------------------
// Avenants

const AMENDMENT_LABELS: Record<ContractAmendmentKind, string> = {
  ajout_heures: "ajout d'heures",
  echeancier: "modification de l'échéancier",
  lignes_libres: "prestations",
};

function amendmentContent(
  t: TenantState,
  c: ContractRecord,
  a: Pick<AmendmentRecord, "kind" | "payment">,
  input: ContractAmendmentInput,
  now: Date,
): { reason: string; lines: ContractLineInput[]; payment: PaymentRecord } | Failure {
  const fieldErrors: Record<string, string> = {};
  const reason = cleanText(input?.reason, 300);
  if (!reason || reason.length < 3) fieldErrors.reason = "Indiquez l'objet de l'avenant (3 à 300 caractères).";
  let lines: ContractLineInput[] = [];
  if (a.kind === "ajout_heures") {
    const hours = Number(input?.hours);
    if (!Number.isFinite(hours) || hours < 0.5 || hours > 80 || !Number.isInteger(hours * 2)) fieldErrors.hours = "Entre 0,5 et 80 h, par demi-heure.";
    else {
      const { unitPriceHt, vatRate } = extraHourOf(c);
      lines = [{ label: "Heures de conduite supplémentaires", quantity: hours, unit: "heure", unitPriceHt, vatRate, driving: true }];
    }
  } else if (a.kind === "lignes_libres") {
    const raw = Array.isArray(input?.lines) ? input.lines : [];
    const { lines: checked, fieldErrors: lineErrors } = validateLines(raw);
    Object.assign(fieldErrors, lineErrors);
    lines = checked.map((line, i) => {
      const unit = raw[i]?.unit;
      const driving = raw[i]?.driving === true;
      if (!LINE_UNITS.includes(unit)) fieldErrors[`lines.${i}.unit`] = "Choisissez l'unité : forfait, heure, pack ou prestation.";
      else if (driving && unit !== "heure") fieldErrors[`lines.${i}.unit`] = "Une ligne « Conduite » se compte en heures.";
      return { ...line, unit, driving };
    });
  }
  const s = t.students.get(c.studentId);
  const remaining = a.kind === "echeancier" ? remainingOf(c, s) : null;
  if (remaining && remaining.amount <= 0) return { ok: false, code: "rien_a_payer", error: "Toutes les échéances de ce contrat sont réglées ou facturées : il n'y a pas d'échéancier à modifier." };
  const { totals } = contractLines(lines);
  const total = remaining ? remaining.amount : totals.totalTtc;
  const hours = remaining ? remaining.hours : drivingHoursOf(lines);
  const contractPayment = c.payment;
  const paymentInput: ContractPaymentInput = input?.payment ?? {
    split: a.payment.split ?? 1,
    method: a.payment.method ?? contractPayment.method ?? "carte",
    followUp: a.payment.followUp ?? contractPayment.followUp ?? "lien_relances",
  };
  let payment: PaymentRecord | null = a.payment;
  if (total > 0 && Object.keys(fieldErrors).length === 0) payment = checkSchedule(paymentInput, total, hours, today(now), fieldErrors);
  if (Object.keys(fieldErrors).length > 0 || !payment) return invalid(fieldErrors);
  return { reason: reason!, lines, payment };
}

/**
 * « Proposer un avenant » on a signed contract: "ajout_heures" (N h × the contract's extra hour
 * price), "echeancier" (a new schedule of what is left to pay), "lignes_libres". Its reference is
 * the contract's + « -A1 », « -A2 »… Codes "statut" (contract not signed), "avenant_en_cours",
 * "rien_a_payer", "invalide" (fieldErrors reason, hours, lines.<i>.<field>, payment.*).
 */
export function writeCreateContractAmendment(
  tenantSlug: string,
  actor: User,
  id: string,
  input: ContractAmendmentInput,
  now: Date,
): ActionResult<{ contract: TrainingContract; amendmentId: string }> {
  const t = tenantState(tenantSlug, now);
  const c = record(t, id);
  if (!c) return NOT_FOUND;
  if (c.status !== "signe_verrouille") return { ok: false, code: "statut", error: "Un avenant se propose sur un contrat signé et verrouillé." };
  if (c.amendments.some((a) => a.status === "brouillon" || a.status === "a_signer")) {
    return { ok: false, code: "avenant_en_cours", error: "Un avenant est déjà en préparation ou en signature pour ce contrat." };
  }
  const kind = input?.kind;
  if (kind !== "ajout_heures" && kind !== "echeancier" && kind !== "lignes_libres") return invalid({ kind: "Choisissez le type d'avenant." });
  const draft: Pick<AmendmentRecord, "kind" | "payment"> = { kind, payment: { split: null, method: null, followUp: null, customDates: false, instalments: [] } };
  const content = amendmentContent(t, c, draft, input, now);
  if ("ok" in content) return content;
  const at = now.toISOString();
  const a: AmendmentRecord = {
    id: `${c.id}-a${c.amendments.length + 1}`,
    reference: `${c.reference}-A${c.amendments.length + 1}`,
    kind,
    status: "brouillon",
    reason: content.reason,
    createdAt: at,
    createdBy: fullName(actor),
    updatedAt: at,
    submittedAt: null,
    lines: content.lines,
    payment: content.payment,
    signers: [],
    remaining: null,
    seal: null,
    cancellation: null,
  };
  c.amendments.push(a);
  addEvent(t, c, fullName(actor), `${a.reference} proposé (${AMENDMENT_LABELS[kind]}) : ${a.reason}`, now);
  return { ok: true, data: { contract: build(t, c, now).contract, amendmentId: a.id } };
}

function amendmentOf(t: TenantState, id: string, amendmentId: string): { c: ContractRecord; a: AmendmentRecord } | Failure {
  const c = record(t, id);
  if (!c) return NOT_FOUND;
  const a = c.amendments.find((x) => x.id === amendmentId);
  if (!a) return { ok: false, code: "introuvable", error: "Cet avenant n'existe pas ou plus." };
  return { c, a };
}

/** Saves a draft avenant (same input as the creation; its kind does not change). */
export function writeSaveContractAmendment(
  tenantSlug: string,
  actor: User,
  id: string,
  amendmentId: string,
  input: ContractAmendmentInput,
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = amendmentOf(t, id, amendmentId);
  if ("ok" in found) return found;
  const { c, a } = found;
  const blocked = draftOnly(a);
  if (blocked) return blocked;
  const content = amendmentContent(t, c, a, { ...input, kind: a.kind }, now);
  if ("ok" in content) return content;
  Object.assign(a, content, { updatedAt: now.toISOString() });
  addEvent(t, c, fullName(actor), `${a.reference} modifié : ${a.reason}`, now, { audit: false });
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

/** The avenant goes to signature (same signers as the contract). Code "incomplet". */
export function writeSubmitContractAmendment(tenantSlug: string, actor: User, id: string, amendmentId: string, now: Date): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = amendmentOf(t, id, amendmentId);
  if ("ok" in found) return found;
  const { c, a } = found;
  const blocked = draftOnly(a);
  if (blocked) return blocked;
  const view = build(t, c, now).contract.amendments.find((x) => x.id === a.id)!;
  if (!view.completeness.complete) return { ok: false, code: "incomplet", error: `Avenant incomplet : ${view.completeness.missing.join(", ")}.` };
  a.status = "a_signer";
  a.submittedAt = now.toISOString();
  a.remaining = a.kind === "echeancier" ? remainingOf(c, t.students.get(c.studentId)) : null;
  a.signers = c.signers.map((r) => ({ role: r.role, signature: null, remote: null }));
  addEvent(t, c, fullName(actor), `${a.reference} passé à la signature`, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

export function writeRevertContractAmendment(tenantSlug: string, actor: User, id: string, amendmentId: string, now: Date): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = amendmentOf(t, id, amendmentId);
  if ("ok" in found) return found;
  const { c, a } = found;
  if (a.status !== "a_signer") return { ok: false, code: "statut", error: "Seul un avenant en cours de signature revient au brouillon." };
  a.status = "brouillon";
  a.submittedAt = null;
  a.signers = [];
  a.remaining = null;
  addEvent(t, c, fullName(actor), `${a.reference} revenu au brouillon (signatures effacées)`, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

export function writeCancelContractAmendment(
  tenantSlug: string,
  actor: User,
  id: string,
  amendmentId: string,
  reason: string,
  now: Date,
): ActionResult<{ contract: TrainingContract }> {
  const t = tenantState(tenantSlug, now);
  const found = amendmentOf(t, id, amendmentId);
  if ("ok" in found) return found;
  const { c, a } = found;
  if (a.status !== "brouillon" && a.status !== "a_signer") return { ok: false, code: "statut", error: "Un avenant signé ne s'annule pas." };
  const why = String(reason ?? "").replace(/\s+/g, " ").trim().slice(0, 500) || "Avenant abandonné";
  a.status = "annule";
  a.cancellation = { at: now.toISOString(), by: fullName(actor), reason: why };
  addEvent(t, c, fullName(actor), `${a.reference} annulé : ${why}`, now);
  return { ok: true, data: { contract: build(t, c, now).contract } };
}

// ---------------------------------------------------------------------------
// Demo seed (dupont): a sealed contract with a signed avenant (Mehdi), a draft (Camille). Jules and
// Théa have none (« Créer le contrat » demos at 2 and 3 signatures); Léa and Nina are left alone.

/** A plausible handwritten stroke, normalized 0..1 (seed only). */
function seedDrawing(seed: number): FieldSignature {
  const wave = (offset: number) =>
    Array.from({ length: 9 }, (_, i): [number, number] => [
      Math.round((0.08 + i * 0.1) * 1000) / 1000,
      Math.round((0.55 + Math.sin((i + seed + offset) * 1.3) * 0.22) * 1000) / 1000,
    ]);
  return { format: "strokes", strokes: [wave(0), [[0.82, 0.3], [0.86, 0.72]]] };
}

function seedSignature(role: ContractSignerRole, at: Date, collectedBy: string, seed: number, id: string): ContractSignature {
  return {
    signedAt: at.toISOString(),
    channel: "face_a_face",
    mention: SIGNATURE_MENTION,
    acknowledgement: SIGNATURE_ACKNOWLEDGEMENT,
    drawing: seedDrawing(seed),
    collectedBy,
    device: "Tablette de l'accueil (Paris République)",
    ip: mockIp(`${id}:${role}:${at.toISOString()}`),
  };
}

/**
 * Called once by store.ts when the school's state is created, after the payments and before the
 * invoices are numbered. Never calls tenantState(): the state is being created.
 */
export function seedContracts(t: TenantState, now: Date, pay: SeedPay): void {
  if (t.slug !== "dupont" || stateOf(t).contracts.length > 0) return;
  const gerant = [...t.team.values()].find((m) => m.role === "gerant");
  const gerantName = gerant ? `${gerant.firstName} ${gerant.lastName}` : "La direction";
  const assistante = [...t.team.values()].find((m) => m.role === "assistante" && m.status === "actif");
  const assistanteName = assistante ? `${assistante.firstName} ${assistante.lastName}` : gerantName;
  const catalogue = readFormulaCatalogue(t.slug, now);

  // 1. Mehdi Ait Ouali (adult, B manual): paper evaluation typed at the office (30 h, 30 / 50),
  // Formule B manuelle 30 h in 3× by card with payment links, signed face to face 50 days ago;
  // then an avenant of 5 extra hours collected on his card, signed 6 days ago.
  const mehdi = t.students.get("s-mehdi");
  const b30 = catalogue.find((f) => f.id === "f-b30");
  if (mehdi && b30) {
    const created = parisTime(now, -52, 10, 5);
    const c = newRecord(t, mehdi.profile.id, created, assistanteName, now);
    stateOf(t).contracts.push(c);
    c.events.push({ at: created.toISOString(), actor: assistanteName, summary: `Brouillon créé pour ${fullName(mehdi.profile)}` });
    c.evaluationMode = "bureau";
    c.manualEvaluation = { date: dayKey(parisTime(now, -53, 12).toISOString()), hours: 30, practicalPoints: 16.8 };
    c.startDate = dayKey(parisTime(now, -49, 12).toISOString());
    c.formula = { formulaId: b30.id, name: b30.name, code: b30.code || null, tracks: [...b30.tracks], gearbox: b30.gearbox };
    c.lines = b30.lines.map((l) => ({ label: l.label, quantity: l.quantity, unit: l.unit, unitPriceHt: l.unitPriceHt, vatRate: l.vatRate, driving: l.driving }));
    const signedDay = dayKey(parisTime(now, -50, 12).toISOString());
    const { totals } = contractLines(c.lines);
    c.payment = {
      split: 3,
      method: "carte",
      followUp: "lien_relances",
      customDates: false,
      instalments: buildSchedule(totals.totalTtc, drivingHoursOf(c.lines), 3, signedDay).map((i) => ({ dueDate: i.dueDate, offsetDays: i.offsetDays, amount: i.amount })),
    };
    c.conclusionMode = "locaux";
    const submitted = parisTime(now, -50, 10, 40);
    freezeAt(t, c, mehdi, submitted);
    c.status = "a_signer";
    c.submittedAt = submitted.toISOString();
    c.events.push({ at: submitted.toISOString(), actor: assistanteName, summary: `Passé à la signature (${c.signers.length} signataires) : contenu figé` });
    const schoolAt = parisTime(now, -50, 10, 52);
    const studentAt = parisTime(now, -50, 10, 54);
    c.signers.find((r) => r.role === "etablissement")!.signature = seedSignature("etablissement", schoolAt, gerantName, 1, c.id);
    c.signers.find((r) => r.role === "eleve")!.signature = seedSignature("eleve", studentAt, assistanteName, 4, c.id);
    // Generic payments of the seed out: the contract's schedule is what he paid (balance kept or above).
    const needed = mehdi.payments.reduce((sum, p) => sum + p.hours, 0);
    for (let i = t.invoices.length - 1; i >= 0; i--) if (t.invoices[i].studentId === mehdi.profile.id) t.invoices.splice(i, 1);
    mehdi.payments = [];
    mehdi.installments = [];
    pay(mehdi, new Date(mehdi.profile.enrolledAt), "Frais de dossier", t.settings.pricing.registrationFee, 0, "carte");
    sealContract(t, c, studentAt, pay);
    c.updatedAt = studentAt.toISOString();
    payDue(t, mehdi, c.reference, now, pay, "carte");

    // The avenant: 5 extra hours at the contract's extra hour price, 1×, automatic debit of the card.
    const amendmentAt = parisTime(now, -6, 17, 20);
    const draft: Pick<AmendmentRecord, "kind" | "payment"> = { kind: "ajout_heures", payment: { split: null, method: null, followUp: null, customDates: false, instalments: [] } };
    const content = amendmentContent(t, c, draft, {
      kind: "ajout_heures",
      reason: "Ajout de 5 h de conduite avant la présentation à l'examen",
      hours: 5,
      payment: { split: 1, method: "carte", followUp: "prelevement_auto" },
    }, amendmentAt);
    if (!("ok" in content)) {
      const a: AmendmentRecord = {
        id: `${c.id}-a1`,
        reference: `${c.reference}-A1`,
        kind: "ajout_heures",
        status: "a_signer",
        reason: content.reason,
        createdAt: parisTime(now, -6, 17, 5).toISOString(),
        createdBy: assistanteName,
        updatedAt: amendmentAt.toISOString(),
        submittedAt: parisTime(now, -6, 17, 10).toISOString(),
        lines: content.lines,
        payment: { ...content.payment, instalments: content.payment.instalments.map((i) => ({ ...i, dueDate: dayKey(amendmentAt.toISOString()) })) },
        signers: c.signers.map((r) => ({ role: r.role, signature: null, remote: null })),
        remaining: null,
        seal: null,
        cancellation: null,
      };
      c.amendments.push(a);
      c.events.push({ at: a.createdAt, actor: assistanteName, summary: `${a.reference} proposé (ajout d'heures) : ${a.reason}` });
      a.signers.find((r) => r.role === "etablissement")!.signature = seedSignature("etablissement", parisTime(now, -6, 17, 15), gerantName, 2, a.id);
      a.signers.find((r) => r.role === "eleve")!.signature = seedSignature("eleve", amendmentAt, assistanteName, 5, a.id);
      sealAmendment(t, c, a, amendmentAt, pay);
      c.updatedAt = amendmentAt.toISOString();
      payDue(t, mehdi, a.reference, now, pay, "carte");
    }
    // Anything the lessons still need beyond the schedule was bought at the hourly rate.
    const paid = mehdi.payments.reduce((sum, p) => sum + p.hours, 0);
    if (paid < needed) {
      const missing = Math.ceil(needed - paid);
      pay(mehdi, parisTime(now, -3, 18), "Heures de conduite supplémentaires", missing * t.settings.pricing.hourlyRate, missing, "carte");
    }
  }

  // 2. Camille Roux (adult, B manual, accelerated): a draft at 67 % — no evaluation yet, mode of
  // conclusion to choose; Formule B manuelle 25 h in 2× by transfer.
  const camille = t.students.get("s-camille");
  const b25 = catalogue.find((f) => f.id === "f-b25");
  if (camille && b25) {
    const created = parisTime(now, -3, 15, 10);
    const c = newRecord(t, camille.profile.id, created, assistanteName, now);
    stateOf(t).contracts.push(c);
    c.events.push({ at: created.toISOString(), actor: assistanteName, summary: `Brouillon créé pour ${fullName(camille.profile)}` });
    c.formula = { formulaId: b25.id, name: b25.name, code: b25.code || null, tracks: [...b25.tracks], gearbox: b25.gearbox };
    c.lines = b25.lines.map((l) => ({ label: l.label, quantity: l.quantity, unit: l.unit, unitPriceHt: l.unitPriceHt, vatRate: l.vatRate, driving: l.driving }));
    const { totals } = contractLines(c.lines);
    c.payment = {
      split: 2,
      method: "virement",
      followUp: "lien_relances",
      customDates: false,
      instalments: buildSchedule(totals.totalTtc, drivingHoursOf(c.lines), 2, dayKey(created.toISOString())).map((i) => ({ dueDate: i.dueDate, offsetDays: i.offsetDays, amount: i.amount })),
    };
    const saved = parisTime(now, -3, 15, 25);
    c.events.push({ at: saved.toISOString(), actor: assistanteName, summary: `Formule retenue : ${b25.name} (${formatCurrency(totals.totalTtc / 100)} TTC)` });
    c.updatedAt = saved.toISOString();
  }
}

/** Freezes at a past instant (seed): the contract date is that day. */
function freezeAt(t: TenantState, c: ContractRecord, s: StudentRecord, at: Date): void {
  freeze(t, c, s, at);
}

/** Seed: the instalments of `reference` due by now are paid on their due date (payment link). */
function payDue(t: TenantState, s: StudentRecord, reference: string, now: Date, pay: SeedPay, method: PaymentMethod): void {
  for (const i of s.installments) {
    if (i.contractReference !== reference || i.status === "payee" || i.dueAt > now.toISOString()) continue;
    const at = new Date(Math.min(Date.parse(i.dueAt) - 6 * 3_600_000, now.getTime() - 3_600_000));
    const { invoiceNumber } = pay(s, at, `${packageNameOf(s)} · ${i.label}`, i.amount, i.hours, method);
    Object.assign(i, { status: "payee", paidAt: at.toISOString(), paidMethod: method, invoiceNumber });
  }
}
