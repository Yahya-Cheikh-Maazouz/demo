// Staff dashboard (« Tableau de bord gérant & secrétaire », client feedback of 6 Dec 2026) in the
// mock of the backend: every figure of the page, computed here from the existing data (invoices,
// payments, instalments, lessons, exam results, RdvPermis, the instructors' office) and never in
// the UI. One read per block; each takes `can`, the caller's rights, and leaves out (null) what the
// person may not see. Pages go through src/lib/api/tableau-de-bord.ts, never this file.
//
// Rules (D15–D19 of the brief), each documented where it is computed:
// - money: amounts in euros (the Administratif documents are in cents: converted once, here);
// - exam results: exam-results.ts (store + writeExamResult), re-exported below;
// - students: active, pipeline status, without lesson for 4 weeks, ready without exam;
// - planning fill: planning-board.ts occupancyOf, the same figure as the planning's indicator.
//
// Import cycle: this file imports store.ts and modules that import it; store.ts never imports this
// file (its seed goes through dashboard-seed.ts and exam-results.ts).

import { dayKey, formatCurrency, formatDate, formatDuration, formatHours, formatMonthLong, formatMonthShort } from "@/lib/format";
import { addDays, mondayOf, parisDateTime } from "@/lib/paris-time";
import { isDriving, motifsOf } from "@/lib/planning-motifs";
import { pieceReminderOf } from "@/lib/student-dossier";
import type {
  BillingDocument,
  DashboardAlert,
  DashboardAlerts,
  DashboardEInvoicing,
  DashboardExamsPlaces,
  DashboardFirstAttempt,
  DashboardHeader,
  DashboardKpis,
  DashboardMonthInvoice,
  DashboardOverdueInvoice,
  DashboardPendingCollection,
  DashboardPipelineStatus,
  DashboardRegistrations,
  DashboardRevenueMonths,
  DashboardStudentRef,
  DashboardStudentStatuses,
  ExamResult,
  Installment,
  Lesson,
  LessonType,
  PaymentMethod,
  Permission,
} from "@/lib/types";
import { countProspects, readAllBillingDocuments } from "./administratif";
import { readStudentTheoryHistory } from "./code-sessions";
import { readEvaluationsOverview } from "./evaluation";
import { examResultsOf } from "./exam-results";
import { officeState, readFieldCancellations, readSecretariatRequests, readSyncConflicts } from "./instructor-office";
import { phaseOf, trackOf } from "./parcours-seed";
import { occupancyOf } from "./planning-board";
import { readExams } from "./rdvpermis";
import { derivedGlobalPercent } from "./remc";
import {
  computeBalance,
  findTenantBySlug,
  fullName,
  isActive,
  occupies,
  packageNameOf,
  readLateCancellationReviews,
  readRecentNoShows,
  tenantState,
  type StudentRecord,
  type TenantState,
} from "./store";
import { livretRecordOf } from "./student-space";

export { EXAM_RESULT_LABELS, examResultOfLesson, examResultsOf, writeExamResult } from "./exam-results";

/** The caller's rights (the API passes `(p) => can(user, p)`). */
export type DashboardRights = (permission: Permission) => boolean;

const DAY_MS = 24 * 3_600_000;
/** « Sans leçon depuis 4 semaines » (D18). */
const INACTIVE_DAYS = 28;
/** « Contrôle technique à vérifier » when due within this many days, or past (D17). */
const INSPECTION_NOTICE_DAYS = 30;
/** « Prêt sans examen planifié »: REMC progress from which a student is ready (D18). */
const READY_REMC_PERCENT = 80;

// ---------------------------------------------------------------------------
// Shared helpers

/** The school's state, with the lazily seeded modules the figures depend on (the instructors' office seeds an exam RDV and the mock exams). */
function schoolState(tenantSlug: string, now: Date): TenantState {
  const t = tenantState(tenantSlug, now);
  officeState(t, now);
  return t;
}

const euros = (cents: number) => cents / 100;
/** Sums of euros kept to the cent (no floating noise). */
const round2 = (value: number) => Math.round(value * 100) / 100;
const sum = (values: number[]) => round2(values.reduce((total, v) => total + v, 0));
const plural = (count: number, one: string, many: string) => (count > 1 ? many : one);

/** "2026-12" of an instant, Paris time. */
const monthOf = (iso: string) => dayKey(iso).slice(0, 7);
/** The month `offset` months after "YYYY-MM". */
function shiftMonth(month: string, offset: number): string {
  const [year, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, m - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}
/** Mid-month instant, for the labels (never on a time zone edge). */
const monthInstant = (month: string) => parisDateTime(`${month}-15`, 12).toISOString();
/** « décembre 2026 ». */
const monthLabel = (month: string) => `${formatMonthLong(monthInstant(month))} ${month.slice(0, 4)}`;
/** « déc. » (axis). */
const monthShortLabel = (month: string) => formatMonthShort(monthInstant(month));

/** Whole Paris days from the day of `fromIso` to the day of `toIso` (0 the same day). */
const parisDaysBetween = (fromIso: string, toIso: string) =>
  Math.round((Date.parse(`${dayKey(toIso)}T00:00:00Z`) - Date.parse(`${dayKey(fromIso)}T00:00:00Z`)) / DAY_MS);

const studentHref = (id: string) => `/gestion/eleves/${encodeURIComponent(id)}`;
const documentHref = (number: string) => `/gestion/administratif/devis-factures/${encodeURIComponent(number)}`;
const lessonHref = (l: Pick<Lesson, "id" | "start">) => `/gestion/planning?${new URLSearchParams({ vue: "jour", date: dayKey(l.start), rdv: l.id })}`;
const weekHref = (day: string) => `/gestion/planning?${new URLSearchParams({ vue: "semaine", date: day })}`;
const RDVPERMIS_BOOKING_HREF = `/gestion/planning?${new URLSearchParams({ vue: "rdvpermis", onglet: "reserver" })}`;

const studentName = (t: TenantState, id: string) => {
  const p = t.students.get(id)?.profile;
  return p ? fullName(p) : "Élève supprimé";
};
const activeStudents = (t: TenantState) => [...t.students.values()].filter((s) => !s.profile.archived);
const byName = (a: StudentRecord, b: StudentRecord) =>
  a.profile.lastName.localeCompare(b.profile.lastName, "fr") || a.profile.firstName.localeCompare(b.profile.firstName, "fr");
const studentRef = (s: StudentRecord): DashboardStudentRef => ({ id: s.profile.id, name: fullName(s.profile), office: s.profile.office, href: studentHref(s.profile.id) });

// ---------------------------------------------------------------------------
// Money (D15)

/**
 * Invoices that make the turnover: every `BillingDocument` of kind facture (Administratif and
 * payment invoices) or avoir. A cancelled invoice still counts in the month it was issued; its
 * credit note (negative total) cancels it in its own month.
 */
function turnoverDocuments(tenantSlug: string, now: Date): BillingDocument[] {
  return readAllBillingDocuments(tenantSlug, now).filter((d) => d.kind === "facture" || d.kind === "avoir");
}

/** « Chiffre d'affaires » of a Paris month: TTC of the invoices issued that month + the month's credit notes (negative). */
function turnoverOfMonth(docs: BillingDocument[], month: string): { amount: number; invoices: BillingDocument[]; documents: BillingDocument[] } {
  const documents = docs.filter((d) => monthOf(d.issuedAt) === month).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt) || b.number.localeCompare(a.number));
  return {
    amount: sum(documents.map((d) => euros(d.totals.totalTtc))),
    invoices: documents.filter((d) => d.kind === "facture"),
    documents,
  };
}

/**
 * « Encaissé » (D15): the students' payments by payment date (a payment invoice only mirrors its
 * payment: it is the payment that counts, once) + the Administratif invoices paid, at their payment
 * date (« factures d'acompte » aside: their money is already the student's payments). Cash taken at the agency and still waiting for the gérant's validation is no payment yet.
 */
function collections(t: TenantState, docs: BillingDocument[]): Array<{ label: string; date: string; amount: number; method: PaymentMethod }> {
  const invoiceLabel = new Map(docs.map((d) => [d.number, d.title]));
  const fromStudents = [...t.students.values()].flatMap((s) =>
    s.payments.map((p) => ({
      label: `${fullName(s.profile)} · ${invoiceLabel.get(p.invoiceNumber) ?? "Paiement"}`,
      date: p.date,
      amount: p.amount,
      method: p.method,
    })),
  );
  const fromInvoices = docs
    .filter((d) => d.origin === "administratif" && d.kind === "facture" && !d.installmentId)
    .flatMap((d) =>
      (d.payments ?? (d.payment ? [{ ...d.payment, amount: d.totals.totalTtc }] : [])).map((p) => ({ label: `${d.client.name} · ${d.number}`, date: p.at, amount: euros(p.amount), method: p.method })),
    );
  return [...fromStudents, ...fromInvoices].sort((a, b) => b.date.localeCompare(a.date));
}

/** Something left to collect: an unpaid instalment (due or not) or an Administratif invoice « à payer ». */
type Receivable = {
  fileKey: string;
  fileLabel: string;
  studentId: string | null;
  /** The instalment's or the invoice's own key in the « Factures échues » list. */
  key: string;
  kind: "echeance" | "facture";
  reference: string;
  amount: number;
  dueAt: string;
  href: string;
};

/**
 * Every receivable of the school (D15). Instalments: the payment plans of the students (archived
 * ones included: a debt stays a debt), each one the unit of payment (a partial payment of a
 * contract = its paid instalments). Invoices: the Administratif invoices still « à payer » (payment
 * invoices are paid when issued), due at their `dueAt` (issue day + 30 days by default); a
 * student's invoice joins the student's file, a client typed by hand is a file of its own. A
 * « facture d'acompte » is the debt of its instalment, already counted.
 */
function receivables(t: TenantState, docs: BillingDocument[]): { open: Receivable[]; paidInstallments: Map<string, number>; planned: Map<string, number> } {
  const open: Receivable[] = [];
  const paidInstallments = new Map<string, number>();
  const planned = new Map<string, number>();
  for (const s of t.students.values()) {
    const fileKey = `eleve:${s.profile.id}`;
    const unpaid = s.installments.filter((i) => i.status !== "payee");
    if (unpaid.length === 0) continue;
    planned.set(fileKey, sum(s.installments.map((i) => i.amount)));
    paidInstallments.set(fileKey, sum(s.installments.filter((i) => i.status === "payee").map((i) => i.amount)));
    for (const i of unpaid) open.push(installmentReceivable(s, i));
  }
  for (const d of docs) {
    if (d.origin !== "administratif" || d.kind !== "facture" || d.status !== "a_payer" || d.installmentId) continue;
    const student = d.client.kind === "eleve" && d.client.refId ? t.students.get(d.client.refId) : undefined;
    const fileKey = student ? `eleve:${student.profile.id}` : `client:${d.client.name}`;
    open.push({
      fileKey,
      fileLabel: student ? fullName(student.profile) : d.client.name,
      studentId: student?.profile.id ?? null,
      key: `facture:${d.number}`,
      kind: "facture",
      reference: d.number,
      amount: euros(d.left ?? d.totals.totalTtc),
      dueAt: d.dueAt ?? d.issuedAt,
      href: documentHref(d.number),
    });
  }
  return { open, paidInstallments, planned };
}

function installmentReceivable(s: StudentRecord, i: Installment): Receivable {
  return {
    fileKey: `eleve:${s.profile.id}`,
    fileLabel: fullName(s.profile),
    studentId: s.profile.id,
    key: `echeance:${i.id}`,
    kind: "echeance",
    reference: `${i.contractReference ?? packageNameOf(s)} · ${i.label}`,
    amount: i.amount,
    dueAt: i.dueAt,
    href: studentHref(s.profile.id),
  };
}

/** Overdue (« Impayés », D15): not paid and past its due date (`dueAt < now`), like the student's balance (amountDueOf). */
const isOverdue = (r: Receivable, now: Date) => Date.parse(r.dueAt) < now.getTime();

/** « Encaissements en attente »: one row per file with something left, the most overdue first. */
function pendingCollectionsOf(t: TenantState, docs: BillingDocument[], now: Date): DashboardPendingCollection[] {
  const { open, paidInstallments, planned } = receivables(t, docs);
  const files = new Map<string, Receivable[]>();
  for (const r of open) files.set(r.fileKey, [...(files.get(r.fileKey) ?? []), r]);
  return [...files.entries()]
    .map(([key, items]): DashboardPendingCollection => {
      const left = sum(items.map((r) => r.amount));
      const paid = paidInstallments.get(key) ?? 0;
      const invoicedInvoices = sum(items.filter((r) => r.kind === "facture").map((r) => r.amount));
      const upcoming = items.filter((r) => !isOverdue(r, now)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
      const first = items[0];
      return {
        key,
        label: first.fileLabel,
        studentId: first.studentId,
        invoiced: round2((planned.get(key) ?? 0) + invoicedInvoices),
        paid,
        left,
        overdue: sum(items.filter((r) => isOverdue(r, now)).map((r) => r.amount)),
        nextDueAt: upcoming[0]?.dueAt ?? null,
        // The student's file; for a client typed by hand, their (first) invoice.
        href: first.studentId ? studentHref(first.studentId) : first.href,
      };
    })
    .sort((a, b) => b.overdue - a.overdue || b.left - a.left || a.label.localeCompare(b.label, "fr"));
}

/** « Factures échues »: every overdue instalment and invoice, the oldest due date first. */
function overdueItemsOf(t: TenantState, docs: BillingDocument[], now: Date): DashboardOverdueInvoice[] {
  const nowIso = now.toISOString();
  return receivables(t, docs)
    .open.filter((r) => isOverdue(r, now))
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.fileLabel.localeCompare(b.fileLabel, "fr"))
    .map((r) => ({
      key: r.key,
      kind: r.kind,
      reference: r.reference,
      client: r.fileLabel,
      studentId: r.studentId,
      dueAt: r.dueAt,
      daysLate: Math.max(0, parisDaysBetween(r.dueAt, nowIso)),
      left: r.amount,
      href: r.href,
    }));
}

// ---------------------------------------------------------------------------
// Exam results (D16)

const inMonth = (iso: string, month: string) => monthOf(iso) === month;

/**
 * « Réussite au premier passage » (D16): the first attempts (attempt 1) whose exam date is in the
 * current Paris month, with a result recorded; rate = whole % of « admis », null when none.
 */
function firstAttemptsOf(t: TenantState, now: Date): ExamResult[] {
  const month = monthOf(now.toISOString());
  return examResultsOf(t).filter((r) => r.attempt === 1 && inMonth(r.date, month) && Date.parse(r.date) <= now.getTime());
}

const rateOf = (results: ExamResult[]) =>
  results.length > 0 ? Math.round((results.filter((r) => r.result === "admis").length / results.length) * 100) : null;

/** « Permis obtenus sur 12 mois » (D18): « admis » results whose exam is within the last 365 days. */
function licencesOf(t: TenantState, now: Date): number {
  const since = now.getTime() - 365 * DAY_MS;
  return examResultsOf(t).filter((r) => r.result === "admis" && Date.parse(r.date) > since && Date.parse(r.date) <= now.getTime()).length;
}

// ---------------------------------------------------------------------------
// Students (D18)

/** Motifs that make a « leçon » for the inactivity rule: driving, assessment, pedagogical meeting, exam (not the code, not the office). */
const FOLLOW_UP_MOTIFS: ReadonlySet<LessonType> = new Set(["conduite", "examen_blanc", "evaluation", "rdv_pedagogique", "examen"]);
const isFollowUp = (l: Lesson) => motifsOf(l).some((m) => FOLLOW_UP_MOTIFS.has(m));
const isExam = (l: Lesson) => motifsOf(l).includes("examen");
const isFuture = (l: Lesson, now: Date) => Date.parse(l.start) > now.getTime();

export function lessonsByStudent(t: TenantState): Map<string, Lesson[]> {
  const map = new Map<string, Lesson[]>();
  for (const l of t.lessons) map.set(l.studentId, [...(map.get(l.studentId) ?? []), l]);
  return map;
}

/** An « Examen » RDV still to come (requested, confirmed or waiting for payment). */
const hasPlannedExam = (lessons: Lesson[], now: Date) => lessons.some((l) => isExam(l) && isActive(l) && isFuture(l, now));

/**
 * Pipeline status of an active file (D18, « Élèves en cours par statut »), the highest reached:
 * - examen_planifie: an « Examen » RDV still to come;
 * - conduite: a driving lesson done or still planned (motifs that count in the driving cap);
 * - code: no driving yet, and the code under way or obtained (a code lesson done or planned, a
 *   code session registration, or the code obtained);
 * - inscrit: enrolled, nothing started yet;
 * - prospect: not enrolled yet, so never the status of a file (counted apart, countProspects).
 */
export function pipelineStatusOf(t: TenantState, s: StudentRecord, lessons: Lesson[], now: Date): Exclude<DashboardPipelineStatus, "prospect"> {
  if (hasPlannedExam(lessons, now)) return "examen_planifie";
  if (lessons.some((l) => isDriving(l) && (l.status === "effectue" || isActive(l)))) return "conduite";
  const codeStarted =
    trackOf(s).codeObtainedAt !== null ||
    lessons.some((l) => motifsOf(l).includes("code") && (l.status === "effectue" || isActive(l))) ||
    (readStudentTheoryHistory(t.slug, s.profile.id, now)?.entries.length ?? 0) > 0;
  return codeStarted ? "code" : "inscrit";
}

/**
 * « Sans leçon depuis 4 semaines ni leçon prévue » (D18): active, enrolled 28 days ago or more, no
 * lesson done in the last 28 days and none to come (driving, examen blanc, évaluation, RDV
 * pédagogique or exam: code sessions and office appointments do not count). Code-only files (a
 * formula without driving hours and never a driving lesson) are left out.
 */
function inactiveStudentsOf(t: TenantState, now: Date): Array<{ s: StudentRecord; lastLesson: Lesson | null }> {
  const lessons = lessonsByStudent(t);
  const since = now.getTime() - INACTIVE_DAYS * DAY_MS;
  return activeStudents(t)
    .filter((s) => Date.parse(s.profile.enrolledAt) <= since)
    .map((s) => {
      const own = (lessons.get(s.profile.id) ?? []).filter(isFollowUp);
      const done = own.filter((l) => l.status === "effectue").sort((a, b) => b.start.localeCompare(a.start));
      const codeOnly = s.package?.hours === 0 && !own.some(isDriving);
      const recent = done.some((l) => Date.parse(l.start) >= since);
      const upcoming = own.some((l) => isActive(l) && isFuture(l, now));
      return { s, lastLesson: done[0] ?? null, keep: !codeOnly && !recent && !upcoming };
    })
    .filter((x) => x.keep)
    .map(({ s, lastLesson }) => ({ s, lastLesson }))
    .sort((a, b) => byName(a.s, b.s));
}

/**
 * « Prêt sans examen planifié » (D18, same rule for the « Examens » alert and « Examens et
 * places »): active, code obtained, ready on the practical side — the latest examen blanc of the
 * instructors is favorable, or the REMC progress of the livret is 80 % or more —, no « Examen » RDV
 * to come and no « admis » result. AAC / CS: only once the AFFI is validated (accompaniment phase):
 * before it, the student is still in formation initiale and cannot sit the exam.
 */
export function readyWithoutExamOf(t: TenantState, now: Date): StudentRecord[] {
  const lessons = lessonsByStudent(t);
  const office = officeState(t, now);
  const passed = new Set(examResultsOf(t).filter((r) => r.result === "admis").map((r) => r.studentId));
  return activeStudents(t)
    .filter((s) => {
      if (trackOf(s).codeObtainedAt === null || passed.has(s.profile.id)) return false;
      if (s.profile.training !== "B" && phaseOf(s) !== "accompagnement") return false;
      if (hasPlannedExam(lessons.get(s.profile.id) ?? [], now)) return false;
      const lastMockExam = office.mockExams.filter((x) => x.studentId === s.profile.id).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (lastMockExam?.favorable) return true;
      return derivedGlobalPercent(livretRecordOf(t, s, now).skills, s.profile.gearbox) >= READY_REMC_PERCENT;
    })
    .sort(byName);
}

// ---------------------------------------------------------------------------
// Planning (D17, D19)

/** This Monday–Sunday of `now` (Paris), or the next one. */
function weekRange(now: Date, weeksAhead: number): { from: string; to: string; monday: string } {
  const monday = addDays(mondayOf(dayKey(now.toISOString())), 7 * weeksAhead);
  return { from: parisDateTime(monday).toISOString(), to: parisDateTime(addDays(monday, 7)).toISOString(), monday };
}

/** Vehicles whose contrôle technique is due within 30 days or past (D17), the soonest first. */
function inspectionsDueOf(t: TenantState, now: Date) {
  const today = dayKey(now.toISOString());
  const limit = addDays(today, INSPECTION_NOTICE_DAYS);
  return t.staff.vehicles
    .filter((v): v is typeof v & { technicalInspectionDue: string } => typeof v.technicalInspectionDue === "string" && v.technicalInspectionDue <= limit)
    .sort((a, b) => a.technicalInspectionDue.localeCompare(b.technicalInspectionDue))
    .map((v) => ({ vehicle: v, due: v.technicalInspectionDue, late: v.technicalInspectionDue < today }));
}

// ---------------------------------------------------------------------------
// Reads (one per block, D21)

export function readDashboardHeader(tenantSlug: string, firstName: string, now: Date): DashboardHeader {
  return { now: now.toISOString(), firstName, schoolName: findTenantBySlug(tenantSlug)?.name ?? "" };
}

/** The six indicators; a part the person may not see is null (D20). */
export function readDashboardKpis(tenantSlug: string, now: Date, can: DashboardRights): DashboardKpis {
  const t = schoolState(tenantSlug, now);
  const month = monthOf(now.toISOString());
  const money = can("finances.voir") || can("impayes.voir");
  const docs = money ? turnoverDocuments(tenantSlug, now) : [];
  const allDocs = money ? readAllBillingDocuments(tenantSlug, now) : [];

  let revenueMonth: DashboardKpis["revenueMonth"] = null;
  let pendingCollections: DashboardKpis["pendingCollections"] = null;
  if (can("finances.voir")) {
    const turnover = turnoverOfMonth(docs, month);
    revenueMonth = { amount: turnover.amount, invoices: turnover.invoices.length };
    const pending = pendingCollectionsOf(t, allDocs, now);
    pendingCollections = { amount: sum(pending.map((p) => p.left)), files: pending.length };
  }
  let overdue: DashboardKpis["overdue"] = null;
  if (can("impayes.voir")) {
    const items = overdueItemsOf(t, allDocs, now);
    overdue = { amount: sum(items.map((i) => i.left)), invoices: items.length };
  }
  let firstAttempt: DashboardKpis["firstAttempt"] = null;
  let activeStudentsKpi: DashboardKpis["activeStudents"] = null;
  if (can("eleves.voir")) {
    const attempts = firstAttemptsOf(t, now);
    firstAttempt = { rate: rateOf(attempts), passed: attempts.filter((r) => r.result === "admis").length, total: attempts.length };
    // « Élèves actifs » = files not archived; « nouvelles inscriptions » = enrolled this Paris month (D18).
    const active = activeStudents(t);
    activeStudentsKpi = { count: active.length, newThisMonth: active.filter((s) => inMonth(s.profile.enrolledAt, month)).length };
  }
  let planningFill: DashboardKpis["planningFill"] = null;
  if (can("planning.voir")) {
    const week = weekRange(now, 0);
    const o = occupancyOf(t, week.from, week.to, now);
    planningFill = { percent: o.percent, freeHours: o.freeHours, availableHours: o.availableHours, bookedHours: o.bookedHours };
  }
  return { now: now.toISOString(), revenueMonth, firstAttempt, planningFill, pendingCollections, activeStudents: activeStudentsKpi, overdue };
}

/** « Factures émises ce mois-ci » (finances.voir): the month's invoices and credit notes, latest first. */
export function readDashboardMonthInvoices(tenantSlug: string, now: Date): DashboardMonthInvoice[] {
  const { documents } = turnoverOfMonth(turnoverDocuments(tenantSlug, now), monthOf(now.toISOString()));
  return documents.map((d) => ({
    id: d.id,
    number: d.number,
    kind: d.kind === "avoir" ? "avoir" : "facture",
    client: d.client.name,
    issuedAt: d.issuedAt,
    totalTtc: euros(d.totals.totalTtc),
    cancelled: d.status === "annulee",
    href: documentHref(d.number),
  }));
}

/** « Réussite au premier passage » dialog (eleves.voir): the month's first attempts, latest first. */
export function readDashboardFirstAttempts(tenantSlug: string, now: Date): DashboardFirstAttempt[] {
  const t = schoolState(tenantSlug, now);
  const lessons = new Map(t.lessons.map((l) => [l.id, l]));
  return firstAttemptsOf(t, now)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((r) => {
      const lesson = r.lessonId ? lessons.get(r.lessonId) : undefined;
      return { studentId: r.studentId, studentName: studentName(t, r.studentId), date: r.date, result: r.result, href: lesson ? lessonHref(lesson) : studentHref(r.studentId) };
    });
}

/** « Encaissements en attente » dialog (finances.voir). */
export function readDashboardPendingCollections(tenantSlug: string, now: Date): DashboardPendingCollection[] {
  const t = schoolState(tenantSlug, now);
  return pendingCollectionsOf(t, readAllBillingDocuments(tenantSlug, now), now);
}

/** « Factures échues » dialog (impayes.voir). */
export function readDashboardOverdueInvoices(tenantSlug: string, now: Date): DashboardOverdueInvoice[] {
  const t = schoolState(tenantSlug, now);
  return overdueItemsOf(t, readAllBillingDocuments(tenantSlug, now), now);
}

/**
 * « Alertes à traiter » (D8): one row per non-empty kind the person may see, in this order —
 * Finance (impayes.voir), Élèves (eleves.voir), Véhicules (planning.voir), Planning (planning.voir),
 * Examens (eleves.voir), then the « Demandes à traiter » cards (D2) with the right of their card.
 */
export function readDashboardAlerts(tenantSlug: string, now: Date, can: DashboardRights): DashboardAlerts {
  const t = schoolState(tenantSlug, now);
  const nowIso = now.toISOString();
  const today = dayKey(nowIso);
  const items: DashboardAlert[] = [];
  const push = (alert: Omit<DashboardAlert, "details"> & { details?: DashboardAlert["details"] }) => {
    if (alert.count > 0) items.push({ ...alert, details: alert.details ?? [] });
  };

  if (can("impayes.voir")) {
    // Files (students or clients) with an overdue amount: « solde à régulariser ».
    const files = new Map<string, { label: string; amount: number; href: string }>();
    for (const item of overdueItemsOf(t, readAllBillingDocuments(tenantSlug, now), now)) {
      const key = item.studentId ? `eleve:${item.studentId}` : `client:${item.client}`;
      const file = files.get(key) ?? { label: item.client, amount: 0, href: item.href };
      file.amount = round2(file.amount + item.left);
      files.set(key, file);
    }
    push({
      kind: "finance",
      chip: "Finance",
      count: files.size,
      label: `${files.size} ${plural(files.size, "dossier avec un solde à régulariser", "dossiers avec un solde à régulariser")}`,
      href: "#factures-echues",
      details: [...files.entries()].map(([id, f]) => ({ id, label: f.label, detail: `${formatCurrency(f.amount)} en retard`, href: f.href })),
    });
  }
  if (can("eleves.voir")) {
    const inactive = inactiveStudentsOf(t, now);
    push({
      kind: "eleves",
      chip: "Élèves",
      count: inactive.length,
      label: `${inactive.length} ${plural(inactive.length, "élève sans leçon depuis 4 semaines", "élèves sans leçon depuis 4 semaines")}`,
      href: "/gestion/eleves",
      details: inactive.map(({ s, lastLesson }) => ({
        id: s.profile.id,
        label: fullName(s.profile),
        detail: lastLesson ? `Dernière leçon le ${formatDate(lastLesson.start)}` : "Aucune leçon effectuée",
        href: studentHref(s.profile.id),
      })),
    });
  }
  if (can("eleves.voir")) {
    // « Me rappeler de relancer à J+3 si incomplet » (Dossier): a task of the office, nothing is sent.
    const waiting = [...t.students.values()]
      .filter((s) => !s.profile.archived && !s.inactive && !s.remindersPaused)
      .flatMap((s) => {
        const reminder = pieceReminderOf(s);
        return reminder && reminder.at <= nowIso ? [{ s, ...reminder }] : [];
      })
      .sort((a, b) => a.at.localeCompare(b.at));
    push({
      kind: "pieces",
      chip: "Élèves",
      count: waiting.length,
      label: `${waiting.length} ${plural(waiting.length, "dossier à relancer pour ses pièces", "dossiers à relancer pour leurs pièces")}`,
      href: "/gestion/eleves",
      details: waiting.map(({ s, at, pieces }) => ({
        id: s.profile.id,
        label: fullName(s.profile),
        detail: `${pieces.length} ${plural(pieces.length, "pièce attendue", "pièces attendues")} · rappel du ${formatDate(at)}`,
        href: `${studentHref(s.profile.id)}?onglet=dossier`,
      })),
    });
  }
  if (can("eleves.voir")) {
    // « Seuil d'alerte » (Réglages): the hours left, as in the message the student receives.
    const low = [...t.students.values()]
      .filter((s) => !s.profile.archived && !s.inactive)
      .map((s) => ({ s, balance: computeBalance(t, s.profile.id, now) }))
      .filter(({ balance }) => balance.paidHours > 0 && balance.availableHours <= balance.lowThresholdHours)
      .sort((a, b) => a.balance.availableHours - b.balance.availableHours);
    push({
      kind: "soldes",
      chip: "Élèves",
      count: low.length,
      label: `${low.length} ${plural(low.length, "élève au seuil d'alerte d'heures", "élèves au seuil d'alerte d'heures")}`,
      href: "/gestion/eleves",
      details: low.map(({ s, balance }) => ({
        id: s.profile.id,
        label: fullName(s.profile),
        detail: balance.availableHours < 0 ? `${formatDuration(-balance.availableHours)} à couvrir` : `${formatDuration(balance.availableHours)} sur le solde`,
        href: studentHref(s.profile.id),
      })),
    });
  }
  if (can("planning.voir")) {
    const due = inspectionsDueOf(t, now);
    push({
      kind: "vehicules",
      chip: "Véhicules",
      count: due.length,
      label: `${due.length} ${plural(due.length, "véhicule : contrôle technique à vérifier", "véhicules : contrôle technique à vérifier")}`,
      href: weekHref(due[0]?.due && due[0].due > today ? due[0].due : today),
      details: due.map(({ vehicle, due: day, late }) => ({
        id: vehicle.id,
        label: `${vehicle.label} · ${vehicle.plate}`,
        detail: `${late ? "Contrôle technique dépassé depuis le" : "Contrôle technique avant le"} ${formatDate(parisDateTime(day, 12).toISOString())}`,
        href: null,
      })),
    });
    // « h libres la semaine prochaine » (D19): the same occupancy as the planning's indicator.
    const next = weekRange(now, 1);
    const free = occupancyOf(t, next.from, next.to, now).freeHours;
    push({
      kind: "planning",
      chip: "Planning",
      count: free,
      label: `${formatHours(free)} ${plural(free, "libre la semaine prochaine", "libres la semaine prochaine")}`,
      href: weekHref(next.monday),
    });
  }
  if (can("eleves.voir")) {
    const ready = readyWithoutExamOf(t, now);
    push({
      kind: "examens",
      chip: "Examens",
      count: ready.length,
      label: `${ready.length} ${plural(ready.length, "élève prêt sans examen planifié", "élèves prêts sans examen planifié")}`,
      href: can("planning.rdvpermis") ? RDVPERMIS_BOOKING_HREF : "/gestion/eleves",
      details: ready.map((s) => ({ id: s.profile.id, label: fullName(s.profile), detail: null, href: studentHref(s.profile.id) })),
    });
  }

  // « Demandes à traiter » (D2): the counts of the existing cards, with their rights.
  if (can("eleves.voir")) {
    const late = readLateCancellationReviews(tenantSlug, now).filter((r) => r.justification.decision === "en_attente").length;
    push({
      kind: "annulations_tardives",
      chip: "Planning",
      count: late,
      label: `${late} ${plural(late, "justificatif d'annulation tardive à examiner", "justificatifs d'annulation tardive à examiner")}`,
      href: "#annulations-tardives",
    });
  }
  if (can("planning.voir")) {
    const field = readFieldCancellations(tenantSlug, now).filter((n) => !n.handled).length;
    push({
      kind: "annulations_terrain",
      chip: "Moniteurs",
      count: field,
      label: `${field} ${plural(field, "annulation terrain à traiter", "annulations terrain à traiter")}`,
      href: "#annulations-terrain",
    });
    const requests = readSecretariatRequests(tenantSlug, now).filter((r) => r.status === "en_attente").length;
    push({
      kind: "demandes_moniteurs",
      chip: "Moniteurs",
      count: requests,
      label: `${requests} ${plural(requests, "demande des moniteurs en attente", "demandes des moniteurs en attente")}`,
      href: "#demandes-moniteurs",
    });
    // Only the conflicts the office decides (a lesson moved by the office waits for the tablet).
    const conflicts = readSyncConflicts(tenantSlug, now).filter((c) => c.status === "ouvert" && c.code === "CONFLICT_REVIEW").length;
    push({
      kind: "conflits_synchro",
      chip: "Moniteurs",
      count: conflicts,
      label: `${conflicts} ${plural(conflicts, "conflit de synchronisation à arbitrer", "conflits de synchronisation à arbitrer")}`,
      href: "#conflits-synchro",
    });
  }
  if (can("eleves.voir")) {
    const overview = readEvaluationsOverview(tenantSlug, now);
    const toValidate = overview.rows.filter((r) => r.status === "signee").length;
    const toQuote = can("administratif.gerer") ? overview.rows.filter((r) => r.quoteToPrepare).length : 0;
    const parts = [
      ...(toValidate > 0 ? [`${toValidate} ${plural(toValidate, "évaluation de départ à valider", "évaluations de départ à valider")}`] : []),
      ...(toQuote > 0 ? [`${toQuote} devis à préparer`] : []),
    ];
    push({ kind: "evaluations", chip: "Évaluations", count: toValidate + toQuote, label: parts.join(" · "), href: "#evaluations-a-valider" });
    const absences = readRecentNoShows(tenantSlug, now).length;
    push({
      kind: "absences",
      chip: "Élèves",
      count: absences,
      label: `${absences} ${plural(absences, "absence non justifiée sur 7 jours", "absences non justifiées sur 7 jours")}`,
      href: "#absences-recentes",
    });
  }

  // « Rendez-vous du jour (N) »: today's RDV on the planning, cancelled and to-replan ones excluded.
  const todayAppointments = can("planning.voir") ? t.lessons.filter((l) => dayKey(l.start) === today && occupies(l) && t.students.has(l.studentId)).length : null;
  return { now: nowIso, items, todayAppointments, todayHref: `/gestion/planning?${new URLSearchParams({ vue: "jour", date: today })}` };
}

/**
 * « Facturation électronique » (finances.voir, D9): an honest placeholder until the connector to a
 * Plateforme Agréée exists (V2). Local figures only: invoices issued this month; « e-reporting »
 * = the month's invoices to private persons (students and prospects, « Particulier »; clients typed
 * by hand are not known to be persons), cancelled ones excluded; nothing sent, nothing received.
 */
export function readDashboardEInvoicing(tenantSlug: string, now: Date): DashboardEInvoicing {
  const t = schoolState(tenantSlug, now);
  const { invoices } = turnoverOfMonth(turnoverDocuments(tenantSlug, now), monthOf(now.toISOString()));
  const privatePerson = (d: BillingDocument) => {
    if (d.client.kind === "prospect") return true;
    if (d.client.kind !== "eleve" || !d.client.refId) return false;
    return t.students.get(d.client.refId)?.profile.studentType !== "Entreprise";
  };
  return {
    now: now.toISOString(),
    issuedThisMonth: invoices.length,
    awaitingResponse: 0,
    rejected: 0,
    received: null,
    eReportingSales: invoices.filter((d) => d.status !== "annulee" && privatePerson(d)).length,
    // The client model has no company flag yet: no professional invoice to prepare.
    proInvoicesReady: 0,
    connector: "a_connecter",
  };
}

/** « Examens et places » (planning.voir, D10): RdvPermis is a simulation, places and delays stay unknown (null). */
export function readDashboardExamsPlaces(tenantSlug: string, now: Date, can: DashboardRights): DashboardExamsPlaces {
  const t = schoolState(tenantSlug, now);
  const next = t.lessons
    .filter((l) => isExam(l) && isActive(l) && Date.parse(l.start) >= now.getTime() && t.students.has(l.studentId))
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  return {
    now: now.toISOString(),
    readyWithoutExam: readyWithoutExamOf(t, now).length,
    nextExam: next ? { start: next.start, studentName: studentName(t, next.studentId), lessonId: next.id } : null,
    drafts: readExams(tenantSlug, now, { withStudents: false }).kpis.localDrafts,
    placesThisWeek: null,
    averageDelayDays: null,
    nextOpening: null,
    canOpenRdvPermis: can("planning.rdvpermis"),
  };
}

export const PIPELINE_LABELS: Record<DashboardPipelineStatus, string> = {
  prospect: "Prospect",
  inscrit: "Inscrit",
  code: "Code",
  conduite: "Conduite",
  examen_planifie: "Examen planifié",
};
const STATUS_ORDER: DashboardPipelineStatus[] = ["prospect", "inscrit", "code", "conduite", "examen_planifie"];

/** « Élèves en cours par statut » (eleves.voir, D11): one status per active file, plus the prospects (no file to list); counts sum to the total. */
export function readDashboardStudentStatuses(tenantSlug: string, now: Date): DashboardStudentStatuses {
  const t = schoolState(tenantSlug, now);
  const lessons = lessonsByStudent(t);
  const groups = new Map<DashboardPipelineStatus, StudentRecord[]>(STATUS_ORDER.map((k) => [k, []]));
  const active = activeStudents(t).sort(byName);
  for (const s of active) groups.get(pipelineStatusOf(t, s, lessons.get(s.profile.id) ?? [], now))!.push(s);
  const prospects = countProspects(tenantSlug, now);
  return {
    now: now.toISOString(),
    total: active.length + prospects,
    statuses: STATUS_ORDER.map((key) => {
      const students = groups.get(key)!;
      return { key, label: PIPELINE_LABELS[key], count: key === "prospect" ? prospects : students.length, students: students.map(studentRef) };
    }),
    licencesLast12Months: licencesOf(t, now),
  };
}

/** « Inscriptions par mois » (eleves.voir, D12): January to December of the current Paris year, every file (archived ones too). */
export function readDashboardRegistrations(tenantSlug: string, now: Date): DashboardRegistrations {
  const t = schoolState(tenantSlug, now);
  const current = monthOf(now.toISOString());
  const year = Number(current.slice(0, 4));
  const students = [...t.students.values()].sort((a, b) => a.profile.enrolledAt.localeCompare(b.profile.enrolledAt));
  return {
    now: now.toISOString(),
    year,
    months: Array.from({ length: 12 }, (_, i) => {
      const month = `${year}-${String(i + 1).padStart(2, "0")}`;
      const future = month > current;
      const enrolled = future ? [] : students.filter((s) => monthOf(s.profile.enrolledAt) === month);
      return {
        month,
        label: monthLabel(month),
        shortLabel: monthShortLabel(month),
        count: enrolled.length,
        future,
        students: enrolled.map((s) => ({ id: s.profile.id, name: fullName(s.profile), enrolledAt: s.profile.enrolledAt, href: studentHref(s.profile.id) })),
      };
    }),
  };
}

/** « Chiffre d'affaires · 6 mois » (finances.voir, D12): the current month and the 5 previous ones, oldest first. */
export function readDashboardRevenue6Months(tenantSlug: string, now: Date): DashboardRevenueMonths {
  const t = schoolState(tenantSlug, now);
  const allDocs = readAllBillingDocuments(tenantSlug, now);
  const docs = allDocs.filter((d) => d.kind === "facture" || d.kind === "avoir");
  const payments = collections(t, allDocs);
  const current = monthOf(now.toISOString());
  return {
    now: now.toISOString(),
    months: Array.from({ length: 6 }, (_, i) => {
      const month = shiftMonth(current, i - 5);
      const turnover = turnoverOfMonth(docs, month);
      const received = payments.filter((p) => monthOf(p.date) === month && Date.parse(p.date) <= now.getTime());
      return {
        month,
        label: monthLabel(month),
        shortLabel: monthShortLabel(month),
        invoicedTtc: turnover.amount,
        collected: sum(received.map((p) => p.amount)),
        invoices: turnover.documents.map((d) => ({ number: d.number, client: d.client.name, issuedAt: d.issuedAt, totalTtc: euros(d.totals.totalTtc), href: documentHref(d.number) })),
        payments: received,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// For the smoke test and the seed's checks (not used by the API)

export const dashboardInternals = { inactiveStudentsOf, readyWithoutExamOf, pipelineStatusOf, lessonsByStudent, weekRange };
