// Student-facing API. Today it reads the in-memory mock; tomorrow each function becomes
// an HTTP call to the backend with the session cookie. Keep signatures stable.
//
// Every function reads the session (cookies), so callers are dynamic: render them inside
// <Suspense>. Mutations are meant to be called from Server Actions.

import { connection } from "next/server";
import { requireStudent } from "@/lib/session";
import { subscriptionBlock } from "./subscription-status";
import * as store from "@/lib/mock/store";
import * as studentSpace from "@/lib/mock/student-space";
import * as parcours from "@/lib/mock/parcours";
import * as administratif from "@/lib/mock/administratif";
import * as codeSessions from "@/lib/mock/code-sessions";
import * as instructorOffice from "@/lib/mock/instructor-office";
import * as contracts from "@/lib/mock/contracts";
import { studentCalendarEvents } from "@/lib/mock/student-calendar";
import * as lessonFile from "@/lib/mock/lesson-file";
import { readAccess } from "@/lib/mock/lesson-transfer";
import { writeFile, type FileInput } from "@/lib/mock/student-files";
import type { LessonSheet } from "@/lib/lesson-file";
import type { OpenedAccess } from "@/lib/lesson-transfer";
import { lessonReportDocument, type LessonReportDocument } from "./lecons";
import type { ClientContract, ContractRemoteSignatureInput } from "@/lib/types";
import type { BookingFilters, BookingRequestInput, BookingSearch, ClientBillingDocument, StudentFieldFollowUp } from "@/lib/types";
import type {
  BookingMonth,
  BookingMonthQuery,
  LateCancellationJustificationInput,
  StudentCodeSession,
  StudentCodeSessions,
} from "@/lib/types";
import type {
  CarnetAccess,
  StudentParcours,
  TrainingTrack,
  ActionResult,
  Availability,
  Balance,
  BookingRules,
  BookingWeek,
  DownloadableDocument,
  HourPack,
  Installment,
  Instructor,
  Invoice,
  Lesson,
  LessonRequestInput,
  Livret,
  Mailbox,
  Message,
  MessageParty,
  PersonalCalendarEvent,
  Payment,
  PaymentMethod,
  RequiredDocument,
  Slot,
  StudentProfile,
} from "@/lib/types";

const MUTATION_LATENCY_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, MUTATION_LATENCY_MS));

async function context() {
  const user = await requireStudent();
  // Cookies alone can be resolved during a prerender; connection() makes "now" a request-time value.
  await connection();
  return { userId: user.id, tenant: user.tenantSlug, now: new Date() };
}

/** Server time as ISO string. Pass it to components that need "today" (never call new Date() in render). */
export async function getNow(): Promise<string> {
  const { now } = await context();
  return now.toISOString();
}

export async function getStudentProfile(): Promise<StudentProfile> {
  const { userId, now } = await context();
  return store.readProfile(userId, now);
}

/** `upcoming`: future, not cancelled, soonest first. `history`: everything else, latest first. */
export async function getLessons(): Promise<{ now: string; upcoming: Lesson[]; history: Lesson[] }> {
  const { userId, tenant, now } = await context();
  const nowIso = now.toISOString();
  const lessons = lessonFile.hideHeldReports(tenant, store.readLessons(userId, now), now);
  return {
    now: nowIso,
    upcoming: lessons.filter((l) => l.start > nowIso && l.status !== "annule"),
    history: lessons.filter((l) => l.start <= nowIso || l.status === "annule").reverse(),
  };
}

/** Personal calendar data, scoped on the server to the authenticated student's own records. */
export async function getStudentPersonalCalendar(fromIso: string, toIso: string): Promise<PersonalCalendarEvent[]> {
  const { userId, tenant, now } = await context();
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 40 * 24 * 60 * 60 * 1000) {
    throw new Error("Période de planning invalide.");
  }
  const lessons = lessonFile.hideHeldReports(tenant, store.readLessons(userId, now), now);
  const code = codeSessions.readStudentCodeSessions(tenant, userId, now);
  return studentCalendarEvents(lessons, [...code.upcoming, ...code.history], fromIso, toIso);
}

export async function getBookingRules(): Promise<BookingRules> {
  const { userId, now } = await context();
  return store.readBookingRules(userId, now);
}

/** Free slots for the next 14 days, already filtered by the booking rules (notice, leaves, overlaps). */
export async function getAvailableSlots(): Promise<{
  now: string;
  rules: BookingRules;
  referent: Instructor;
  slots: Slot[];
}> {
  const { userId, now } = await context();
  return {
    now: now.toISOString(),
    rules: store.readBookingRules(userId, now),
    referent: store.readProfile(userId, now).referentInstructor,
    slots: store.readAvailableSlots(userId, now),
  };
}

export async function getBalance(): Promise<Balance> {
  const { userId, now } = await context();
  return store.readBalance(userId, now);
}

export async function getInvoices(): Promise<Invoice[]> {
  const { userId, now } = await context();
  return store.readInvoices(userId, now);
}

export async function getPayments(): Promise<Payment[]> {
  const { userId, now } = await context();
  return store.readPayments(userId, now);
}

export async function getInstallments(): Promise<Installment[]> {
  const { userId, now } = await context();
  return store.readInstallments(userId, now);
}

export async function getHourPacks(): Promise<HourPack[]> {
  const { userId, now } = await context();
  return store.readHourPacks(userId, now);
}

export async function getRequiredDocuments(): Promise<RequiredDocument[]> {
  const { userId, now } = await context();
  return store.readRequiredDocuments(userId, now);
}

export async function getDownloadableDocuments(): Promise<DownloadableDocument[]> {
  const { userId, now } = await context();
  return store.readDownloadables(userId, now);
}

/** ISO date of the pending account deletion request, if any. */
export async function getDeletionRequest(): Promise<string | null> {
  const { userId, now } = await context();
  return store.readDeletionRequest(userId, now);
}

// ---------------------------------------------------------------------------
// Mutations

/**
 * « Annuler la leçon ». `request`: a request the instructor had not confirmed yet (always free).
 * In time (more than freeCancellationHours before the start): free, the slot is released.
 * Late, as the school's rule lateCancellationPolicy says:
 * - "blocage": code "delai_depasse" (the message names the deadline and the agency's phone);
 * - "justificatif": code "justificatif_requis" without `justification`; with it (file checked by
 *   the Server Action: PDF/JPG/PNG, 5 Mo), the lesson is cancelled, `chargedHours` stay charged and
 *   `pendingReview` is true until the gérant accepts (re-credited) or refuses the proof.
 * Other codes: "introuvable", "deja_annulee", "invalide" (fieldErrors reason, comment, fileName).
 */
export async function cancelLesson(
  lessonId: string,
  justification?: LateCancellationJustificationInput,
): Promise<ActionResult<{ late: boolean; chargedHours: number; request: boolean; pendingReview: boolean }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writeCancelLesson(userId, lessonId, now, justification);
}

/** « Je confirme ce nouvel horaire » on a lesson the agency moved (« Déplacé »). Code "introuvable". */
export async function acknowledgeReschedule(lessonId: string): Promise<ActionResult<{ lesson: Lesson }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writeAcknowledgeReschedule(userId, lessonId, now);
}

/** Mock of a Stripe payment: succeeds immediately and returns the generated invoice. */
export async function purchaseHourPack(
  packId: string,
  method: Extract<PaymentMethod, "carte" | "klarna">,
): Promise<ActionResult<{ invoice: Invoice }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writePurchasePack(userId, packId, method, now);
}

export async function payInstallment(
  installmentId: string,
  method: Extract<PaymentMethod, "carte" | "klarna">,
): Promise<ActionResult<{ invoice: Invoice }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writePayInstallment(userId, installmentId, method, now);
}

/** Validate type and size in the Server Action before calling this (PDF, JPG, PNG; 10 Mo max). */
export async function uploadRequiredDocument(documentId: string, file: Pick<FileInput, "fileName" | "kind" | "bytes">): Promise<ActionResult> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  const student = store.findUserById(userId);
  if (!student || !documentId.startsWith("doc-")) return { ok: false, code: "introuvable", error: "Pièce inconnue." };
  const saved = writeFile(tenant, { by: store.fullName(student), origin: "eleve" }, userId, documentId, { ...file, version: crypto.randomUUID() }, now);
  if (saved.ok) return { ok: true };
  return saved.code === "deja_valide" ? { ...saved, error: "Cette pièce est déjà validée par l'auto-école." } : saved;
}

export async function updateContactDetails(
  input: Pick<StudentProfile, "email" | "phone" | "phoneSecondary" | "address">,
): Promise<ActionResult<{ profile: StudentProfile }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writeContactDetails(userId, input, now);
}

/**
 * RGPD: the export is prepared by the backend and sent by e-mail. Like the deletion request below,
 * it stays available in read-only mode: a person's rights do not depend on the school's subscription.
 */
export async function requestDataExport(): Promise<ActionResult> {
  await context();
  await settle();
  return { ok: true };
}

/** RGPD: invoices are kept for the legal retention period even after deletion. */
export async function requestAccountDeletion(): Promise<ActionResult> {
  const { userId, now } = await context();
  await settle();
  return store.writeDeletionRequest(userId, now);
}

// ---------------------------------------------------------------------------
// Booking requests (the referent instructor confirms them)

/** One week of the referent's agenda, hour by hour. `weekStart` ("YYYY-MM-DD"), null for the current week. */
export async function getBookingWeek(weekStart: string | null, type: LessonRequestInput["type"]): Promise<BookingWeek> {
  const { userId, now } = await context();
  return store.readBookingWeek(userId, weekStart, type, now);
}

/**
 * The booking grid with the student's filters (instructor among those they may book, moment of
 * the day, duration that must fit), the bookable instructors and, for a week without any free
 * cell, the next free one. Filters the student may not use fall back to the defaults.
 */
export async function searchBookingWeek(
  weekStart: string | null,
  type: LessonRequestInput["type"],
  filters: BookingFilters,
): Promise<BookingSearch> {
  const { userId, now } = await context();
  return store.readBookingSearch(userId, weekStart, type, filters, now);
}

/**
 * Section 1 « Réserver une leçon »: one month of free 1-hour driving slots of an instructor the
 * student may book, the selected day's slots, the credit (after reservations), the weekly quota
 * and, when the student cannot book at all, why (`blocked`: credit, starting evaluation, code,
 * suspended training, read-only school). Every query field may be null (defaults: the first
 * month and day with a free slot, the referent, the student's office). A slot shown is a slot
 * requestLesson accepts (same rules).
 */
export async function getBookingMonth(query: BookingMonthQuery): Promise<BookingMonth> {
  const { userId, now } = await context();
  return store.readBookingMonth(userId, query, now);
}

/**
 * « Réserver ce créneau ». The API checks everything again at once and reserves the hours: the
 * lesson is "a_confirmer" (« En attente du moniteur ») when the school's rule
 * requireInstructorConfirmation is on, else "confirme". `input.office` sets the meeting point.
 * Codes: "invalide", "moniteur_non_autorise", "evaluation_requise", "code_requis",
 * "solde_insuffisant" (strict for driving lessons: recharge first), "creneau_indisponible", "delai",
 * "hors_periode", "quota_rdv", "quota_heures", "formation_suspendue", "lecture_seule".
 * `options.acceptPendingPayment` is ignored since 18 Nov 2026 (students can no longer book
 * without credit); kept so the former week grid still compiles.
 */
export async function requestLesson(
  input: BookingRequestInput,
  options: { acceptPendingPayment?: boolean } = {},
): Promise<ActionResult<{ lesson: Lesson }>> {
  void options;
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writeRequestLesson(userId, input, now);
}

// ---------------------------------------------------------------------------
// Code sessions (cours de code en salle): they do not use the driving-hours credit

/** Sessions of the school not over yet (section 2) and the ones the student attended (history of section 3). */
export async function getCodeSessions(): Promise<StudentCodeSessions> {
  const { userId, tenant, now } = await context();
  return codeSessions.readStudentCodeSessions(tenant, userId, now);
}

/** « S'inscrire ». Codes: "introuvable", "passe", "deja_inscrit", "complet", "conflit", "formation_suspendue", "lecture_seule". */
export async function registerCodeSession(sessionId: string): Promise<ActionResult<{ session: StudentCodeSession }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return codeSessions.writeRegisterCodeSession(userId, sessionId, now);
}

/**
 * « Se désinscrire », until `unregisterUntil` (school rule codeUnregisterHours before the start).
 * Codes: "introuvable", "non_inscrit", "passe", "delai_depasse", "lecture_seule".
 */
export async function unregisterCodeSession(sessionId: string): Promise<ActionResult<{ session: StudentCodeSession }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return codeSessions.writeUnregisterCodeSession(userId, sessionId, now);
}

/** "Je suis prêt(e)" on an upcoming confirmed lesson. */
export async function confirmReady(lessonId: string): Promise<ActionResult<{ lesson: Lesson }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return store.writeReadyForLesson(userId, lessonId, now);
}

// ---------------------------------------------------------------------------
// Messaging

export async function getMailbox(): Promise<Mailbox> {
  const { userId, now } = await context();
  return studentSpace.readMailbox(userId, now);
}

/** Unread received messages, for the navigation badge and the bell. */
export async function getUnreadMessagesCount(): Promise<number> {
  const { userId, now } = await context();
  return studentSpace.readUnreadCount(userId, now);
}

/** Code "invalide" with fieldErrors (to, subject, body). */
export async function sendMessage(input: { to: MessageParty; subject: string; body: string }): Promise<ActionResult<{ message: Message }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return studentSpace.writeSendMessage(userId, input, now);
}

/** Reading is consulting: allowed in a read-only school too (like the RGPD requests), so the unread badges clear. */
export async function markMessageRead(messageId: string): Promise<ActionResult> {
  const { userId, now } = await context();
  return studentSpace.writeMarkMessageRead(userId, messageId, now);
}

// ---------------------------------------------------------------------------
// Availabilities, skills record

/**
 * The student's usual week, saved as a whole; indicative, the agency plans the lessons with it.
 * `replaces`: the week they were editing (code "modifie" when another session changed it meanwhile).
 */
export async function updateAvailabilities(availabilities: Availability[], replaces: Availability[]): Promise<ActionResult> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return studentSpace.writeAvailabilities(userId, availabilities, replaces, now);
}

// The starting evaluation (getStartingEvaluation, submitStartingEvaluation) is in ./evaluation.ts.

/** REMC skills record, filled in by the instructors (read-only for the student). */
export async function getLivret(): Promise<Livret> {
  const { userId, now } = await context();
  return studentSpace.readLivret(userId, now);
}

/**
 * « Suivi pédagogique » (M14): the schemas drawn during the student's lessons, the instructors'
 * observations marked visible to them, and the mock-exam reports. Newest first; read-only.
 */
export async function getFieldFollowUp(): Promise<StudentFieldFollowUp> {
  const { userId, tenant, now } = await context();
  return instructorOffice.readStudentFieldFollowUp(tenant, userId, now);
}

/** Lesson reports waiting for the student's signature, then the published ones. */
export async function getLessonReports(): Promise<{ toSign: LessonSheet[]; published: LessonSheet[] }> {
  const { userId, tenant, now } = await context();
  return lessonFile.readStudentReports(tenant, userId, now);
}

/** Personal link after a change of instructor: refused, expired or withdrawn, it gives no lesson. */
export async function openTransferAccess(token: string): Promise<{ access: OpenedAccess; toSign: LessonSheet[]; published: string[] }> {
  const { userId, tenant, now } = await context();
  const access = readAccess(tenant, token, "eleve", userId, now);
  const ids = access.state === "valide" ? access.lessons.map((l) => l.id) : [];
  return {
    access,
    toSign: ids.length ? lessonFile.readStudentReports(tenant, userId, now).toSign.filter((s) => ids.includes(s.id)) : [],
    published: lessonFile.publishedAmong(tenant, ids, now),
  };
}

/** The student's own signed report, for its PDF; null when it is not theirs or not published. */
export async function getMyLessonReport(lessonId: string): Promise<LessonReportDocument | null> {
  const { userId, tenant, now } = await context();
  return lessonReportDocument(tenant, userId, lessonId, now);
}

/** Codes: "introuvable", "bilan_vide", "deja_signe", "invalide" (signature). */
export async function signLessonReport(lessonId: string, drawing: unknown): Promise<ActionResult<{ published: boolean }>> {
  const user = await requireStudent();
  const { tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return lessonFile.writeSignLesson(tenant, lessonId, { role: "student", id: user.id, name: store.fullName(user) }, drawing, now);
}

// ---------------------------------------------------------------------------
// Training profile (B / AAC / CS) and the AAC / CS track

/** Profile, gearbox, phase, code (ETG), minimum hours, AFFI… of the student, whatever the profile. */
export async function getTrainingTrack(): Promise<TrainingTrack> {
  const { userId, now } = await context();
  return parcours.readTrainingTrack(userId, now);
}

/** The signed-in student's own attestation, nobody else's. */
export async function getMyAffi(version: number | null): Promise<parcours.AffiDocument | null> {
  const { userId, now } = await context();
  return parcours.readStudentAffi(userId, version, now);
}

/** "Mon parcours" (AAC / CS): null for a B student, whose page answers "not found". */
export async function getParcours(): Promise<StudentParcours | null> {
  const { userId, now } = await context();
  return parcours.readStudentParcours(userId, now);
}

/**
 * The one flag of the log book (carnet de bord) and the km counter: open for AAC / CS once the
 * instructor has validated the AFFI. Check it before showing or writing anything of the log book.
 */
export async function getCarnetAccess(): Promise<CarnetAccess> {
  const { userId, now } = await context();
  return parcours.readCarnetAccess(userId, now);
}

// ---------------------------------------------------------------------------
// Quotes and invoices made out to the student by the school (Administratif module)

/** Sent quotes (never drafts), invoices and credit notes made out to the student, latest first. */
export async function getBillingDocuments(): Promise<ClientBillingDocument[]> {
  const { userId, tenant, now } = await context();
  return administratif.readStudentBillingDocuments(tenant, userId, now);
}

/** Null when the document does not exist or is not the student's. */
export async function getBillingDocument(number: string): Promise<ClientBillingDocument | null> {
  const { userId, tenant, now } = await context();
  return administratif.readStudentBillingDocument(tenant, userId, "eleve", number, now);
}

/** « Recevoir le code par SMS » before signing a quote online. Codes "introuvable", "statut", "non_requis" (a minor's guardian signs), "lecture_seule". */
export async function requestQuoteSignatureCode(number: string): Promise<ActionResult<{ sentTo: string; sentAt: string }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return administratif.writeRequestQuoteCode(tenant, userId, "eleve", number, now);
}

/** Signs a quote online: the drawing, « Bon pour accord » and the SMS code (mock: 123456). Codes as signMyContract. */
export async function signMyQuote(number: string, input: ContractRemoteSignatureInput): Promise<ActionResult<{ document: ClientBillingDocument }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return administratif.writeSignQuote(tenant, userId, "eleve", number, input, now);
}

/** « Refuser le devis ». Codes "introuvable", "statut", "lien", "deja_signe", "non_requis", "invalide", "lecture_seule". */
export async function refuseMyQuote(number: string, reason: string): Promise<ActionResult> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return administratif.writeRefuseQuote(tenant, userId, "eleve", number, reason, now);
}

// ---------------------------------------------------------------------------
// Training contract (« contrat d'enseignement de la conduite »): read it once signed, or sign it
// remotely when the school asked for it (drawing, « Lu et approuvé », SMS code — mock: 123456).
// Never a draft. Ids are opaque: anything that cannot be one is refused before reaching the API.

const CONTRACT_ID = /^[\w-]{1,80}$/;

/** The student's contracts: signed and verrouillés, or waiting for their remote signature. Latest first. */
export async function getMyContracts(): Promise<ClientContract[]> {
  const { userId, now } = await context();
  return contracts.readStudentContracts(userId, now);
}

/** Null when the contract is not the student's, is a draft, or does not wait for their signature. */
export async function getMyContract(id: string): Promise<ClientContract | null> {
  const { userId, now } = await context();
  if (!CONTRACT_ID.test(id)) return null;
  return contracts.readStudentContract(userId, id, now);
}

/**
 * « Recevoir le code par SMS » before signing (the contract, or the avenant `amendmentId`).
 * Codes "introuvable", "non_demande", "deja_signe", "statut", "lecture_seule".
 */
export async function requestContractSignatureCode(
  id: string,
  amendmentId: string | null = null,
): Promise<ActionResult<{ sentTo: string; sentAt: string }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  if (!CONTRACT_ID.test(id) || (amendmentId !== null && !CONTRACT_ID.test(amendmentId))) return { ok: false, code: "introuvable", error: "Ce contrat n'existe pas ou plus." };
  await settle();
  return contracts.writeRequestStudentSignatureCode(userId, id, amendmentId, now);
}

/**
 * « Signer le contrat »: the drawing, « Lu et approuvé » ticked and the SMS code. At the last
 * signature the contract is sealed (`sealed` true). Codes "code_requis", "code_invalide",
 * "code_bloque", "acquittement", "signature_invalide", "deja_signe", "non_demande", "statut".
 */
export async function signMyContract(
  id: string,
  input: ContractRemoteSignatureInput,
  amendmentId: string | null = null,
): Promise<ActionResult<{ contract: ClientContract; sealed: boolean }>> {
  const { userId, tenant, now } = await context();
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  if (!CONTRACT_ID.test(id) || (amendmentId !== null && !CONTRACT_ID.test(amendmentId))) return { ok: false, code: "introuvable", error: "Ce contrat n'existe pas ou plus." };
  await settle();
  return contracts.writeSignStudentContract(userId, id, amendmentId, input, now);
}
