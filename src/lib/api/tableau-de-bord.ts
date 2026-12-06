// Staff dashboard API (« Tableau de bord gérant & secrétaire », /gestion, D21). Today it reads the
// in-memory mock (src/lib/mock/dashboard.ts); tomorrow each function becomes an HTTP call to the
// backend with the session cookie. Keep signatures stable.
//
// One read per block. Each re-checks its right like the real API will; a person without the right
// of a block gets null (the page simply leaves the block out) — a read never throws for a missing
// right. Inside a payload, a part with its own right is null when that right is missing
// (getDashboardKpis, getDashboardAlerts). Amounts in euros (TTC), dates ISO, `now` in every payload.
// Rights (D20): finances.voir (turnover, collections, e-invoicing), impayes.voir (overdue),
// eleves.voir (students, exam results), planning.voir (planning fill, exams, vehicles).
// All functions read the session (cookies): render their callers inside <Suspense>.

import { redirect } from "next/navigation";
import { connection } from "next/server";
import * as dashboard from "@/lib/mock/dashboard";
import * as store from "@/lib/mock/store";
import { can } from "@/lib/permissions";
import { requireStaff } from "@/lib/session";
import type {
  ActionResult,
  DashboardAlerts,
  DashboardEInvoicing,
  DashboardExamsPlaces,
  DashboardFirstAttempt,
  DashboardHeader,
  DashboardKpis,
  DashboardMonthInvoice,
  DashboardOverdueInvoice,
  DashboardPendingCollection,
  DashboardRegistrations,
  DashboardRevenueMonths,
  DashboardStudentStatuses,
  ExamResult,
  ExamResultValue,
  Permission,
} from "@/lib/types";
import { subscriptionBlock } from "./subscription-status";

const MUTATION_LATENCY_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, MUTATION_LATENCY_MS));

async function context() {
  const user = await requireStaff();
  // Cookies alone can be resolved during a prerender; connection() makes "now" a request-time value.
  await connection();
  return { user, tenant: user.tenantSlug, now: new Date(), allowed: (permission: Permission) => can(user, permission) };
}

async function readContext() {
  const ctx = await context();
  // Suspended school: only the gérant still signs in, and only to settle the subscription.
  if (store.readSubscriptionStatus(ctx.tenant, ctx.now) === "suspendu") redirect("/gestion/abonnement");
  return ctx;
}

/** Runs `read` when the person has `permission`, else null (the block is left out). */
async function readIf<T>(permission: Permission, read: (tenant: string, now: Date) => T): Promise<T | null> {
  const { tenant, now, allowed } = await readContext();
  return allowed(permission) ? read(tenant, now) : null;
}

/** « Bonjour, {firstName} » · « L'essentiel de votre journée à {schoolName} »: every staff member. */
export async function getDashboardHeader(): Promise<DashboardHeader> {
  const { user, tenant, now } = await readContext();
  return dashboard.readDashboardHeader(tenant, user.firstName, now);
}

/** The six indicators; each one is null without its right (the grid reflows). */
export async function getDashboardKpis(): Promise<DashboardKpis> {
  const { tenant, now, allowed } = await readContext();
  return dashboard.readDashboardKpis(tenant, now, allowed);
}

/** « Factures émises ce mois-ci » (finances.voir): the month's invoices and credit notes, latest first. */
export async function getDashboardMonthInvoices(): Promise<DashboardMonthInvoice[] | null> {
  return readIf("finances.voir", dashboard.readDashboardMonthInvoices);
}

/** « Réussite au premier passage » (eleves.voir): this month's first attempts with their result, latest first. */
export async function getDashboardFirstAttempts(): Promise<DashboardFirstAttempt[] | null> {
  return readIf("eleves.voir", dashboard.readDashboardFirstAttempts);
}

/** « Encaissements en attente » (finances.voir): the files with something left to collect, the most overdue first. */
export async function getDashboardPendingCollections(): Promise<DashboardPendingCollection[] | null> {
  return readIf("finances.voir", dashboard.readDashboardPendingCollections);
}

/** « Factures échues » (impayes.voir): overdue instalments and invoices, the oldest due date first. */
export async function getDashboardOverdueInvoices(): Promise<DashboardOverdueInvoice[] | null> {
  return readIf("impayes.voir", dashboard.readDashboardOverdueInvoices);
}

/**
 * « Alertes à traiter »: only the non-empty rows the person may see (each with its own right);
 * `todayAppointments` null without "planning.voir".
 */
export async function getDashboardAlerts(): Promise<DashboardAlerts> {
  const { tenant, now, allowed } = await readContext();
  return dashboard.readDashboardAlerts(tenant, now, allowed);
}

/** « Facturation électronique » (finances.voir): local counters until the connector exists (V2). */
export async function getDashboardEInvoicing(): Promise<DashboardEInvoicing | null> {
  return readIf("finances.voir", dashboard.readDashboardEInvoicing);
}

/** « Examens et places » (planning.voir); `canOpenRdvPermis` says whether « Ouvrir RdvPermis » is allowed. */
export async function getDashboardExamsPlaces(): Promise<DashboardExamsPlaces | null> {
  const { tenant, now, allowed } = await readContext();
  return allowed("planning.voir") ? dashboard.readDashboardExamsPlaces(tenant, now, allowed) : null;
}

/** « Élèves en cours par statut » (eleves.voir). */
export async function getDashboardStudentStatuses(): Promise<DashboardStudentStatuses | null> {
  return readIf("eleves.voir", dashboard.readDashboardStudentStatuses);
}

/** « Inscriptions par mois » of the current year (eleves.voir). */
export async function getDashboardRegistrations(): Promise<DashboardRegistrations | null> {
  return readIf("eleves.voir", dashboard.readDashboardRegistrations);
}

/** « Chiffre d'affaires · 6 mois » (finances.voir). */
export async function getDashboardRevenue6Months(): Promise<DashboardRevenueMonths | null> {
  return readIf("finances.voir", dashboard.readDashboardRevenue6Months);
}

/**
 * « Résultat de l'examen » of an « Examen » RDV of the planning (D16): « Admis » / « Ajourné »,
 * or « Corriger » the recorded one. Needs "planning.presence"; only once the exam has started, and
 * never on a cancelled one. Adds a line to the RDV's history. Codes "interdit", "introuvable",
 * "invalide", "a_venir", "indisponible", "lecture_seule", "suspendu".
 */
export async function recordExamResult(lessonId: string, result: ExamResultValue): Promise<ActionResult<{ result: ExamResult }>> {
  const { user, tenant, now } = await context();
  if (!can(user, "planning.presence")) {
    return { ok: false, code: "interdit", error: "Vous n'avez pas le droit de saisir le résultat d'un examen." };
  }
  const blocked = subscriptionBlock(tenant, now);
  if (blocked) return blocked;
  await settle();
  return dashboard.writeExamResult(tenant, `${user.firstName} ${user.lastName}`, lessonId, result, now);
}
