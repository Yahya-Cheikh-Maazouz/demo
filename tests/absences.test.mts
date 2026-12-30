// Absences of a driving lesson: excused or not, corrected, cancelled. One debit at most, no free hour.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { contractNoticeHours } from "@/lib/mock/contracts";
import { officeContext } from "@/lib/mock/instructor-office";
import { readPlanningBoard } from "@/lib/mock/planning-board";
import { writeCreateLessons, writeDeclarePresence, writeMoveLessonByStaff } from "@/lib/mock/planning-staff";
import { trainingHours } from "@/lib/mock/parcours-seed";
import { computeBalance, findUserById, freeCancellationUntil, lessonsForFamily, readStudentFile, type TenantState } from "@/lib/mock/store";
import type { LessonDraft, User } from "@/lib/types";

const SCHOOL = "dupont";
const NOW = new Date("2026-12-23T10:00:00Z");
/** The lessons of these tests are on 8 and 15 February 2027, 10:00 in Paris: started, not closed. */
const AFTER = new Date("2027-02-15T09:10:00Z");
const gerant = findUserById("u-gerant-dupont") as User;
let t: TenantState;

const draft = (patch: Partial<LessonDraft>): LessonDraft => ({
  studentId: "u-jules", motifs: ["conduite"], adminTopic: null, date: "2027-02-08", startTime: "10:00", durationMinutes: 60, status: "confirme",
  instructorId: "i-sophie", vehicle: "auto", meetingPoint: "", office: "", licence: "", gearbox: null, series: null, financialException: true, ...patch,
});
const available = (now = AFTER, id = "u-jules") => computeBalance(t, id, now).afterReservationsHours;
const practice = () => trainingHours(t, t.students.get("u-jules")!).done;
const lesson = (id: string) => t.lessons.find((l) => l.id === id)!;
function book(patch: Partial<LessonDraft> = {}): string {
  const before = new Set(t.lessons.map((l) => l.id));
  const saved = writeCreateLessons(SCHOOL, gerant, draft(patch), { allowException: true }, NOW);
  assert.ok(saved.ok, JSON.stringify(saved));
  const created = t.lessons.find((l) => !before.has(l.id))!;
  created.status = "confirme";
  return created.id;
}
const decide = (id: string, presence: "absent" | "excusee" | "corriger", reason = "", seen?: string) => writeDeclarePresence(SCHOOL, gerant, id, presence, AFTER, { reason, seen });

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  ({ t } = officeContext(SCHOOL, NOW));
  // Ten bookable hours, whatever the demo data says.
  t.lessons = t.lessons.filter((l) => l.studentId !== "u-jules");
  const s = t.students.get("u-jules")!;
  s.payments = [{ ...s.payments[0], hours: 10 }];
  assert.equal(available(), 10);
});

test("A01, A02, A04 : la retenue devient une restitution ou un débit, sans arrondi ni conduite", () => {
  for (const [minutes, presence, final] of [[60, "excusee", 10], [60, "absent", 9], [90, "excusee", 10], [90, "absent", 8.5]] as const) {
    t.lessons = t.lessons.filter((l) => l.studentId !== "u-jules");
    const id = book({ durationMinutes: minutes });
    const practised = practice();
    assert.equal(available(), 10 - minutes / 60, "retenue avant la décision");
    assert.ok(decide(id, presence).ok);
    assert.equal(available(), final);
    assert.equal(practice(), practised);
  }
});

test("A03 : sans retenue, aucun crédit offert et un seul débit", () => {
  // A request that was never answered holds nothing once its time has passed.
  const id = book();
  lesson(id).status = "a_confirmer";
  assert.equal(available(), 10);
  lesson(id).status = "confirme";
  assert.ok(decide(id, "excusee").ok);
  assert.equal(available(), 10);
});

test("A05 : corriger dans les deux sens ne déplace qu'une durée, avec motif, auteur et instant", () => {
  const id = book();
  const seen: number[] = [];
  const step = (presence: "absent" | "excusee", reason = "") => {
    assert.ok(decide(id, presence, reason).ok);
    seen.push(available());
  };
  step("absent");
  assert.equal(decide(id, "excusee").ok, false, "une correction demande un motif");
  step("excusee", "Certificat médical reçu");
  step("excusee");
  step("excusee");
  step("absent", "Certificat non valable");
  assert.deepEqual(seen, [9, 10, 10, 10, 9]);
  assert.deepEqual(lesson(id).regularizations?.map((r) => r.hours), [1, -1]);
  const trace = lesson(id).history!.filter((h) => h.action === "absence" || h.action === "correction");
  assert.equal(trace.length, 3);
  assert.match(trace[1].detail, /Certificat médical reçu/);
  assert.ok(trace.every((h) => h.by && h.at.endsWith("Z")));
});

test("A06 : une occurrence de la série, pas les autres", () => {
  const first = book();
  const second = book({ date: "2027-02-15" });
  const others = available(AFTER, "s-lea");
  assert.equal(available(), 8);
  assert.ok(decide(first, "excusee").ok);
  assert.equal(available(), 9);
  assert.equal(lesson(second).status, "confirme");
  assert.equal(available(AFTER, "s-lea"), others);
});

test("A08 : deux onglets, une seule conséquence ; un report garde une seule retenue", () => {
  const id = book();
  assert.ok(decide(id, "absent", "", "confirme").ok);
  assert.ok(decide(id, "absent", "", "confirme").ok, "la même décision, rejouée");
  assert.equal(available(), 9);
  const late = decide(id, "excusee", "Autre onglet", "confirme");
  assert.equal(!late.ok && late.code, "modifie");
  assert.equal(available(), 9);
  const moved = book({ date: "2027-02-22" });
  const held = available();
  const report = writeMoveLessonByStaff(SCHOOL, gerant, moved, { start: "2027-02-23T09:00:00.000Z" }, NOW);
  assert.ok(report.ok, JSON.stringify(report));
  assert.equal(lesson(moved).start, "2027-02-23T09:00:00.000Z");
  assert.equal(available(), held);
});

test("l'absence excusée quitte le planning, reste au dossier et peut devenir « présent »", () => {
  const id = book();
  assert.ok(decide(id, "excusee", "Grève des transports").ok);
  const board = readPlanningBoard(SCHOOL, AFTER, "2027-02-08T00:00:00Z", "2027-02-09T00:00:00Z");
  assert.ok(!board.lessons.some((l) => l.id === id));
  const file = readStudentFile(SCHOOL, "u-jules", AFTER)!;
  assert.ok(file.history.some((l) => l.id === id && l.excused));
  assert.equal(file.stats.noShows, 0);
  assert.equal(file.stats.cancellations, 0);
  assert.ok(!JSON.stringify(lessonsForFamily(t, "u-jules")).includes("Grève"), "le motif reste à l'école");
  assert.ok(decide(id, "corriger").ok);
  assert.equal(lesson(id).status, "effectue");
  assert.equal(available(), 9);
});

test("A07 : le délai est celui du contrat signé, sinon celui de l'école", () => {
  const start = Date.parse("2027-02-08T09:00:00Z");
  const until = (hours: number) => new Date(start - hours * 3_600_000).toISOString();
  const signed = [...t.students.keys()].find((id) => contractNoticeHours(t, id) !== null)!;
  assert.ok(signed, "un contrat signé dans les données de démonstration");
  const notice = contractNoticeHours(t, signed)!;
  for (const school of [notice + 1, notice + 24]) {
    t.settings.rules.booking.freeCancellationHours = school;
    assert.equal(freeCancellationUntil(t, "eleve-sans-contrat", start), until(school));
    assert.equal(freeCancellationUntil(t, signed, start), until(notice));
  }
});
