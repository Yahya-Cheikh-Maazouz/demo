// « Seuil, alertes et blocage »: the saved rules decide at the office (Planning) and online.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { readDashboardAlerts } from "@/lib/mock/dashboard";
import { checkLessonDraft, writeCreateLessons } from "@/lib/mock/planning-staff";
import { writeRules } from "@/lib/mock/settings";
import { bookingControlOf, computeBalance, findUserById, tenantState, withHourBalanceChange, type StudentRecord, type TenantState } from "@/lib/mock/store";
import type { LessonDraft, PaymentControlRules, User } from "@/lib/types";

const SCHOOL = "dupont";
/** Wednesday 23 December 2026, 11:00 in Paris. */
const NOW = new Date("2026-12-23T10:00:00Z");
const gerant = { ...findUserById("u-claire"), firstName: "Claire", lastName: "Dupont" } as User;

let t: TenantState;
/** No hours left, and a payment due. */
let thea: StudentRecord;

/** Thursday 12:00–13:00 for four weeks, from 7 January 2027. */
const draft = (patch: Partial<LessonDraft> = {}): LessonDraft => ({
  studentId: thea.profile.id, motifs: ["conduite"], adminTopic: null, date: "2027-01-07", startTime: "12:00", durationMinutes: 60, status: "confirme",
  instructorId: null, vehicle: "auto", meetingPoint: "", office: "", licence: "", gearbox: null, series: { weekdays: [4], weeks: 4 }, financialException: false, ...patch,
});
function rules(control: Partial<PaymentControlRules>, threshold = 1) {
  const current = t.settings.rules;
  const result = writeRules(SCHOOL, gerant, { ...current, lowBalanceThresholdHours: threshold, paymentControl: { ...current.paymentControl, ...control } }, NOW);
  assert.ok(result.ok, JSON.stringify(result));
}
function check(patch: Partial<LessonDraft> = {}, allowException = true) {
  const result = checkLessonDraft(SCHOOL, draft(patch), { allowException }, NOW);
  assert.ok(result.ok, JSON.stringify(result));
  return result.data;
}

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  t = tenantState(SCHOOL, NOW);
  thea = t.students.get("s-thea")!;
  rules({ mode: "controle_paiements", blockAtZeroWhenPaymentDue: true, allowManualUnblock: true });
});

test("contrôle activé : quatre séances à zéro heure projettent −4 h et sont bloquées", () => {
  assert.equal(computeBalance(t, "s-thea", NOW).afterReservationsHours, 0);
  const c = check();
  assert.equal(c.occurrences.length, 4);
  assert.equal(c.blocking, true);
  assert.match(c.issues.filter((i) => i.kind === "financiere").map((i) => i.message).join(" "), /[−-]4\s?h/);
  assert.equal(bookingControlOf(t, thea, NOW).blocked, true);
  const saved = writeCreateLessons(SCHOOL, gerant, draft(), { allowException: true }, NOW);
  assert.equal(saved.ok, false);
});

test("dérogation : enregistrée au nom du gérant si elle est autorisée, refusée sinon", () => {
  const granted = writeCreateLessons(SCHOOL, gerant, draft({ financialException: true }), { allowException: true }, NOW);
  assert.ok(granted.ok, JSON.stringify(granted));
  const booked = t.lessons.filter((l) => l.studentId === "s-thea" && l.exception);
  assert.equal(booked.length, 4);
  assert.match(booked[0].exception!.by, /Claire/);

  rules({ allowManualUnblock: false });
  const c = check({ date: "2027-02-04", financialException: true });
  assert.equal(c.exceptionAllowed, false);
  assert.equal(c.blocking, true);
  assert.equal(writeCreateLessons(SCHOOL, gerant, draft({ date: "2027-02-04", financialException: true }), { allowException: true }, NOW).ok, false);
});

test("sans blocage : le verrou financier tombe, les autres contrôles restent", () => {
  rules({ mode: "sans_blocage" });
  const c = check();
  assert.equal(c.blocking, false);
  assert.ok(c.issues.some((i) => i.kind === "financiere" && !i.blocking), "l'alerte reste affichée");
  assert.equal(bookingControlOf(t, thea, NOW).blocked, false);
  assert.ok(writeCreateLessons(SCHOOL, gerant, draft({ series: null }), { allowException: false }, NOW).ok);
  assert.equal(check({ series: null }).blocking, true, "le même créneau n'est plus libre");
});

test("forfait soldé : jamais bloqué, même à zéro heure", () => {
  const camille = t.students.get("s-camille")!;
  assert.equal(computeBalance(t, "s-camille", NOW).afterReservationsHours, 0);
  assert.equal(bookingControlOf(t, camille, NOW).blocked, false);
  assert.equal(check({ studentId: "s-camille" }).issues.some((i) => i.kind === "financiere" && i.blocking), false);
});

test("seuil d'alerte à 1 h : équipe et élève prévenus au seuil, pas au-dessus", () => {
  const low = () => readDashboardAlerts(SCHOOL, NOW, () => true).items.find((a) => a.kind === "soldes")?.details.map((d) => d.id) ?? [];
  assert.equal(computeBalance(t, "s-romain", NOW).availableHours, 1);
  assert.ok(low().includes("s-romain"));
  rules({}, 0.5);
  assert.ok(!low().includes("s-romain"));

  rules({}, 1);
  const romain = t.students.get("s-romain")!;
  delete romain.lowBalanceNotified;
  withHourBalanceChange(t, "s-romain", NOW, () => undefined);
  assert.equal(romain.lowBalanceNotified, undefined, "rien sans débit");
  const lesson = t.lessons.find((l) => l.studentId === "s-romain" && l.status === "effectue")!;
  withHourBalanceChange(t, "s-romain", NOW, () => void t.lessons.push({ ...lesson, id: "debit-test", durationHours: 0.5 }));
  assert.equal(romain.lowBalanceNotified, true, "prévenu au débit suivant");
});
