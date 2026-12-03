// Staff API of the RdvPermis module (planning P8), demo mode: fictitious slots, a basket of places,
// local exam drafts, NEPH correspondences and convocation slips. Today it reads the in-memory mock
// (src/lib/mock/rdvpermis.ts); tomorrow each function becomes an HTTP call to the backend, which
// will talk to the official service once the school has its editor access. Keep signatures stable.
//
// Rights: every function needs "planning.rdvpermis". On top of it, what shows or chooses students
// (candidates, NEPH, slips) needs "eleves.voir", and « Valider les places » (it books « Examen »
// RDV on the planning) needs "planning.gerer". Reads throw on a missing right (pages check can()
// first); mutations return { ok: false, code: "interdit" }. Read-only / suspended school: reads only.
// Every function reads the session (cookies): render the callers inside <Suspense>.

import { redirect } from "next/navigation";
import { connection } from "next/server";
import * as rdvpermis from "@/lib/mock/rdvpermis";
import * as store from "@/lib/mock/store";
import { can } from "@/lib/permissions";
import type {
  RdvPermisBooking,
  RdvPermisBookingQuery,
  RdvPermisCentre,
  RdvPermisExams,
  RdvPermisPlace,
  RdvPermisSlip,
  RdvPermisSlipSummary,
  RdvPermisValidation,
} from "@/lib/rdvpermis-types";
import { requireStaff } from "@/lib/session";
import type { ActionResult, Permission } from "@/lib/types";
import { subscriptionBlock } from "./subscription-status";

const MUTATION_LATENCY_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, MUTATION_LATENCY_MS));

const FORBIDDEN: Partial<Record<Permission, string>> = {
  "planning.rdvpermis": "Vous n'avez pas accès aux fonctions RdvPermis.",
  "planning.gerer": "Vous n'avez pas le droit de créer des rendez-vous sur le planning.",
  "eleves.voir": "Vous n'avez pas accès aux dossiers élèves.",
};

type Failure = { ok: false; code: string; error: string };

function forbidden(permission: Permission): Failure {
  return { ok: false, code: "interdit", error: FORBIDDEN[permission] ?? "Action non autorisée." };
}

/** Ids are opaque; anything that cannot be one is refused before reaching the mock. */
const ID = /^[\w-]{1,80}$/;
const INVALID: Failure = { ok: false, code: "invalide", error: "Cette action est introuvable. Rechargez la page." };

async function context() {
  const user = await requireStaff();
  // Cookies alone can be resolved during a prerender; connection() makes "now" a request-time value.
  await connection();
  return { user, tenant: user.tenantSlug, now: new Date() };
}

async function readContext(...permissions: Permission[]) {
  const ctx = await context();
  // Suspended school: only the gérant still signs in, and only to settle the subscription.
  if (store.readSubscriptionStatus(ctx.tenant, ctx.now) === "suspendu") redirect("/gestion/abonnement");
  for (const permission of ["planning.rdvpermis" as Permission, ...permissions]) {
    if (!can(ctx.user, permission)) throw new Error(FORBIDDEN[permission]);
  }
  return ctx;
}

type WriteContext = { error: Failure } | { ctx: Awaited<ReturnType<typeof context>> };

/** Context of a mutation: the rights ("planning.rdvpermis" and `permissions`), then the subscription. */
async function writeContext(...permissions: Permission[]): Promise<WriteContext> {
  const ctx = await context();
  for (const permission of ["planning.rdvpermis" as Permission, ...permissions]) {
    if (!can(ctx.user, permission)) return { error: forbidden(permission) };
  }
  const blocked = subscriptionBlock(ctx.tenant, ctx.now);
  if (blocked) return { error: blocked };
  await settle();
  return { ctx };
}

// ---------------------------------------------------------------------------
// Reads

/** « Réserver »: referential, favourites, the week's fictitious slots of the chosen centre, the basket. */
export async function getRdvPermisBooking(query: RdvPermisBookingQuery = {}): Promise<RdvPermisBooking> {
  const { user, tenant, now } = await readContext();
  return rdvpermis.readBooking(tenant, now, query, {
    withStudents: can(user, "eleves.voir"),
    canValidate: can(user, "planning.gerer"),
  });
}

/** « Mes examens »: KPIs, NEPH correspondences (null without "eleves.voir"), upcoming exams. */
export async function getRdvPermisExams(): Promise<RdvPermisExams> {
  const { user, tenant, now } = await readContext();
  return rdvpermis.readExams(tenant, now, { withStudents: can(user, "eleves.voir") });
}

/** « Bordereaux »: one slip per centre, day and licence group of the validated places, today and later. */
export async function getRdvPermisSlips(): Promise<RdvPermisSlipSummary[]> {
  const { tenant, now } = await readContext();
  return rdvpermis.readSlips(tenant, now);
}

/**
 * The blank slip, always available (client e-mail of 2 Dec 2026: « juste l'intégrer pour le
 * téléchargement »): the establishment box from Réglages → Identité, the rest filled in by hand.
 * No student data, so "planning.rdvpermis" is enough.
 */
export async function getRdvPermisBlankSlip(): Promise<RdvPermisSlip> {
  const { tenant, now } = await readContext();
  return rdvpermis.readBlankSlip(tenant, now);
}

/** The printable slip of validated places (NEPH, births: needs "eleves.voir"); null when it does not exist (any more). */
export async function getRdvPermisSlip(id: string): Promise<RdvPermisSlip | null> {
  const { tenant, now } = await readContext("eleves.voir");
  if (!ID.test(id)) return null;
  return rdvpermis.readSlip(tenant, id, now);
}

// ---------------------------------------------------------------------------
// Basket

export async function addRdvPermisPlace(slotId: string): Promise<ActionResult<{ place: RdvPermisPlace; count: number }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  if (!/^[\w-]{1,120}$/.test(slotId)) return INVALID;
  return rdvpermis.writeAddPlace(w.ctx.tenant, slotId, w.ctx.now);
}

export async function removeRdvPermisPlace(placeId: string): Promise<ActionResult<{ place: RdvPermisPlace }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  if (!ID.test(placeId)) return INVALID;
  return rdvpermis.writeRemovePlace(w.ctx.tenant, placeId, w.ctx.now);
}

/** Candidate of a place (null clears it): a student whose NEPH correspondence is ready. */
export async function assignRdvPermisStudent(placeId: string, studentId: string | null): Promise<ActionResult<{ studentName: string | null }>> {
  const w = await writeContext("eleves.voir");
  if ("error" in w) return w.error;
  if (!ID.test(placeId) || (studentId !== null && !ID.test(studentId))) return INVALID;
  return rdvpermis.writeAssignStudent(w.ctx.tenant, placeId, studentId, w.ctx.now);
}

/** « Assigner au moniteur »: the instructor who accompanies the candidates (null clears it). */
export async function assignRdvPermisInstructor(instructorId: string | null): Promise<ActionResult<{ instructorName: string | null }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  if (instructorId !== null && !ID.test(instructorId)) return INVALID;
  return rdvpermis.writeBasketInstructor(w.ctx.tenant, instructorId, w.ctx.now);
}

export async function clearRdvPermisBasket(): Promise<ActionResult<{ removed: number }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  return rdvpermis.writeClearBasket(w.ctx.tenant, w.ctx.now);
}

/** « Valider les places »: exam drafts + « Examen » RDV; refused places stay in the basket with their reason. */
export async function validateRdvPermisPlaces(): Promise<ActionResult<RdvPermisValidation>> {
  const w = await writeContext("planning.gerer", "eleves.voir");
  if ("error" in w) return w.error;
  return rdvpermis.writeValidatePlaces(w.ctx.tenant, store.fullName(w.ctx.user), w.ctx.now);
}

// ---------------------------------------------------------------------------
// Preferences and connector

export async function setRdvPermisFavourite(centreId: string, favourite: boolean): Promise<ActionResult<{ centre: RdvPermisCentre }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  if (!ID.test(centreId)) return INVALID;
  return rdvpermis.writeFavourite(w.ctx.tenant, centreId, favourite, w.ctx.now);
}

export async function setRdvPermisNotify(notify: boolean): Promise<ActionResult> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  return rdvpermis.writeNotify(w.ctx.tenant, notify, w.ctx.now);
}

export async function saveRdvPermisCcEmails(raw: string): Promise<ActionResult<{ emails: string[] }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  if (raw.length > 2000) return { ok: false, code: "invalide", error: "La liste est trop longue." };
  return rdvpermis.writeCcEmails(w.ctx.tenant, raw, w.ctx.now);
}

/** Demo answer of the connector: nothing is transmitted, the official access stays pending. */
export async function testRdvPermisConnector(): Promise<ActionResult<{ testedAt: string }>> {
  const w = await writeContext();
  if ("error" in w) return w.error;
  return rdvpermis.writeTestConnector(w.ctx.tenant, w.ctx.now);
}
