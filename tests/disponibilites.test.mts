// Student's usual week: rules of the ranges, saving, and what the staff planning reads from it.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createWeekSaver, type SaveResult, type SaveStatus } from "@/features/disponibilites/week-saver";
import { lessonPreference, rangeCount, rangesByDay, weekError } from "@/lib/availability";
import { checkLessonDraft } from "@/lib/mock/planning-staff";
import { writeAvailabilities } from "@/lib/mock/student-space";
import { writeUpdateStudent } from "@/lib/mock/students-admin";
import { computeBalance, findUserById, readInvoices, readPayments, tenantState } from "@/lib/mock/store";
import type { Availability, LessonDraft } from "@/lib/types";

const SCHOOL = "dupont";
/** Wednesday 23 December 2026, 11:00 in Paris. */
const NOW = new Date("2026-12-23T10:00:00Z");

const range = (day: Availability["day"], from: string, to: string): Availability => ({ day, from, to });
/** The client's mockup: 9 ranges. */
const WEEK = [
  range("Lundi", "08:00", "12:00"), range("Lundi", "17:00", "19:00"), range("Mardi", "14:30", "17:00"),
  range("Mercredi", "09:00", "12:00"), range("Mercredi", "14:00", "18:00"), range("Jeudi", "14:30", "17:00"),
  range("Vendredi", "13:30", "17:00"), range("Samedi", "09:00", "16:00"), range("Dimanche", "08:00", "19:00"),
];

const recorded = (id = "u-jules") => tenantState(SCHOOL, NOW).students.get(id)!.profile.availabilities;
const save = (week: Availability[], replaces = recorded()) => writeAvailabilities("u-jules", week, replaces, NOW);
const code = (result: { ok: boolean; code?: string }) => (result.ok ? "ok" : result.code);

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates?: Map<string, unknown> }).__aeTenantStates?.clear();
});

test("semaine de la maquette : enregistrée telle quelle, dimanche compris, puis vidée", () => {
  assert.equal(code(save([...WEEK].reverse())), "ok");
  assert.deepEqual(recorded(), WEEK);
  assert.equal(rangeCount(recorded().length), "9 plages");
  assert.deepEqual(rangesByDay(WEEK)[0], { day: "Lundi", labels: ["8h – 12h", "17h – 19h"] });
  assert.equal(code(save([])), "ok");
  assert.deepEqual(recorded(), []);
  assert.deepEqual([0, 1, 2].map(rangeCount), ["0 plage", "1 plage", "2 plages"]);
});

test("validations : hors bornes, hors pas, vide, doublon ou chevauchement laissent la semaine intacte", () => {
  save(WEEK);
  for (const bad of [
    [range("Lundi", "06:30", "08:00")], [range("Lundi", "20:00", "21:30")], [range("Lundi", "14:15", "15:00")],
    [range("Lundi", "10:00", "10:00")], [range("Lundi", "11:00", "10:00")], [range("Lundi", "8:00", "10:00")],
    [range("Mardi", "14:30", "17:00"), range("Mardi", "14:30", "17:00")], [range("Mardi", "14:30", "17:00"), range("Mardi", "15:00", "16:00")],
    [range("Lundi", "08:00", "09:00"), range("Férié" as "Lundi", "08:00", "09:00")],
  ]) {
    assert.equal(code(save(bad)), "invalide", JSON.stringify(bad));
    assert.deepEqual(recorded(), WEEK);
  }
  assert.equal(weekError([range("Lundi", "07:00", "07:30"), range("Lundi", "20:30", "21:00")]), null);
  assert.equal(weekError([range("Lundi", "08:00", "10:00"), range("Lundi", "10:00", "12:00")]), null);
});

test("ancienne plage hors grille : conservée tant que l'élève ne la change pas", () => {
  const old = range("Lundi", "06:30", "07:30");
  assert.equal(weekError([old, range("Mardi", "08:00", "09:00")], [old]), null);
  assert.notEqual(weekError([old], []), null);
});

test("deux sessions : une semaine ancienne n'écrase pas la nouvelle, un renvoi identique passe", () => {
  const before = recorded();
  assert.equal(code(save(WEEK, before)), "ok");
  assert.equal(code(save([], before)), "modifie");
  assert.deepEqual(recorded(), WEEK);
  assert.equal(code(save(WEEK, before)), "ok");
});

test("la semaine d'un élève ne touche ni les autres élèves, ni les leçons, ni le solde", () => {
  const t = tenantState(SCHOOL, NOW);
  const others = () => JSON.stringify([...t.students.values()].filter((s) => s.profile.id !== "u-jules").map((s) => s.profile.availabilities));
  const facts = () => JSON.stringify([others(), t.lessons, computeBalance(t, "u-jules", NOW), readInvoices("u-jules", NOW), readPayments("u-jules", NOW)]);
  const before = facts();
  save(WEEK);
  assert.equal(facts(), before);
  assert.throws(() => writeAvailabilities("inconnu", [], [], NOW));
});

test("fiche élève : modifiable par l'école avec plus de 12 plages et un dimanche", () => {
  const half = Array.from({ length: 14 }, (_, i) => range("Dimanche", `${String(7 + i).padStart(2, "0")}:00`, `${String(7 + i).padStart(2, "0")}:30`));
  assert.equal(code(save(half)), "ok");
  assert.equal(code(writeUpdateStudent(SCHOOL, findUserById("u-gerant-dupont")!, "u-jules", { phone: "06 11 22 33 44" }, NOW)), "ok");
  assert.equal(recorded().length, 14);
});

test("leçon comparée à la semaine : couverte, à cheval, trou entre deux plages, non renseignée", () => {
  /** Monday 4 January 2027 (UTC+1). */
  const at = (time: string, minutes: number, week = WEEK) => lessonPreference(week, "2027-01-04", new Date(`2027-01-04T${time}:00+01:00`).toISOString(), minutes).status;
  assert.equal(at("11:00", 60), "couvert");
  assert.equal(at("11:30", 60), "hors_plage");
  assert.equal(at("13:00", 60), "hors_plage");
  assert.equal(at("07:30", 60), "hors_plage");
  assert.equal(at("09:30", 60, [range("Lundi", "08:00", "10:00"), range("Lundi", "10:00", "12:00")]), "couvert");
  assert.equal(at("09:30", 60, [range("Lundi", "08:00", "10:00"), range("Lundi", "10:30", "12:00")]), "hors_plage");
  assert.equal(at("11:00", 60, []), "non_renseigne");
  // Summer time (UTC+2), a Sunday.
  assert.deepEqual(lessonPreference(WEEK, "2027-07-04", "2027-07-04T06:00:00.000Z", 60), { status: "couvert", day: "Dimanche", ranges: ["8h – 19h"] });
});

test("nouveau RDV : préférence indicative par séance, jamais un motif de blocage", () => {
  save(WEEK);
  const draft: LessonDraft = {
    studentId: "u-jules", motifs: ["conduite"], adminTopic: null, date: "2027-01-04", startTime: "13:00", durationMinutes: 60, status: "confirme",
    instructorId: null, vehicle: "auto", meetingPoint: "", office: "", licence: "", gearbox: null, series: null, financialException: false,
  };
  const check = (change: Partial<LessonDraft>) => {
    const result = checkLessonDraft(SCHOOL, { ...draft, ...change }, { allowException: true }, NOW);
    assert.ok(result.ok, JSON.stringify(result));
    return result.data;
  };
  const outside = check({});
  assert.equal(outside.occurrences[0].preference?.status, "hors_plage");
  const issues = JSON.stringify(outside.issues);
  save([]);
  assert.equal(check({}).occurrences[0].preference?.status, "non_renseigne");
  assert.equal(JSON.stringify(check({}).issues), issues);
  save(WEEK);
  // Monday and Tuesday at 15:00: only Tuesday is covered, before and after the clocks change.
  const series = check({ startTime: "15:00", date: "2027-03-22", series: { weekdays: [1, 2], weeks: 2 } });
  assert.deepEqual(series.occurrences.map((o) => o.preference?.status), ["hors_plage", "couvert", "hors_plage", "couvert"]);
  assert.equal(check({ motifs: ["evaluation"] }).occurrences[0].preference, null);
  assert.equal(check({ studentId: null }).occurrences[0].preference, null);
});

test("enregistrement : une requête à la fois, la dernière semaine gagne, un échec se reprend", async () => {
  const sent: Array<{ week: Availability[]; replaces: Availability[]; answer: (r: SaveResult) => void; fail: () => void }> = [];
  const states: SaveStatus[] = [];
  const saver = createWeekSaver([], (week, replaces) => new Promise((answer, fail) => sent.push({ week, replaces, answer, fail: () => fail(new Error("réseau")) })), (s) => states.push(s));
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const [a, b, c] = [WEEK.slice(0, 1), WEEK.slice(0, 2), WEEK.slice(0, 3)];

  saver.save(a);
  saver.save(b);
  saver.save(c);
  assert.equal(sent.length, 1);
  sent[0].answer({ ok: true });
  await tick();
  assert.deepEqual([sent.length, sent[1].week, sent[1].replaces], [2, c, a]);
  assert.equal(states.at(-1)!.kind, "saving");
  sent[1].fail();
  await tick();
  assert.equal(states.at(-1)!.kind, "error");
  void saver.flush();
  assert.deepEqual([sent[2].week, sent[2].replaces], [c, a]);
  sent[2].answer({ ok: true });
  await tick();
  assert.equal(states.at(-1)!.kind, "saved");

  saver.save(a);
  sent[3].answer({ ok: false, message: "modifiée", recorded: b });
  await tick();
  saver.settle(b, true);
  assert.deepEqual([sent[4].week, sent[4].replaces], [a, b]);
});
