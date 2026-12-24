// « Transférer des élèves »: scope, conflicts, history, personal links and the two signatures.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { TransferInput } from "@/lib/lesson-transfer";
import { officeContext } from "@/lib/mock/instructor-office";
import { writeLessonDone } from "@/lib/mock/instructor-space";
import { readStudentReports, sealLesson, writeLessonReport, writeSignLesson } from "@/lib/mock/lesson-file";
import { readAccess, readTransferPlan, readTransfers, writeTransfer } from "@/lib/mock/lesson-transfer";
import { writeCreateLessons, writeUpdateLesson, draftOf } from "@/lib/mock/planning-staff";
import { writeRules } from "@/lib/mock/settings";
import { computeBalance, findUserById, type TenantState } from "@/lib/mock/store";
import type { LessonDraft, User } from "@/lib/types";

const SCHOOL = "dupont";
/** Wednesday 23 December 2026, 11:00 in Paris. */
const NOW = new Date("2026-12-23T10:00:00Z");
const gerant = findUserById("u-gerant-dupont") as User;
const STROKES = { format: "strokes", strokes: [[[0.1, 0.1], [0.3, 0.6], [0.5, 0.2], [0.8, 0.7], [0.9, 0.3]]] };

let t: TenantState;
/** Three lessons with Sophie from 8 February 2027, far from the seeded planning: Jules twice, Léa once. */
let ids: { jules1: string; lea: string; jules2: string };

const draft = (patch: Partial<LessonDraft>): LessonDraft => ({
  studentId: "u-jules", motifs: ["conduite"], adminTopic: null, date: "2027-02-08", startTime: "10:00", durationMinutes: 60, status: "confirme",
  instructorId: "i-sophie", vehicle: "auto", meetingPoint: "", office: "", licence: "", gearbox: null, series: null, financialException: false, ...patch,
});
function book(patch: Partial<LessonDraft>): string {
  const before = new Set(t.lessons.map((l) => l.id));
  const saved = writeCreateLessons(SCHOOL, gerant, draft(patch), { allowException: false }, NOW);
  assert.ok(saved.ok, JSON.stringify(saved));
  return t.lessons.find((l) => !before.has(l.id))!.id;
}
const input = (patch: Partial<TransferInput> = {}): TransferInput => ({ fromId: "i-sophie", toId: "i-karim", start: "2027-02-08", end: "2027-02-14", studentIds: null, choices: {}, excluded: [], ...patch });
const plan = (patch: Partial<TransferInput> = {}, now = NOW) => {
  const result = readTransferPlan(SCHOOL, input(patch), now);
  assert.ok(result.ok, JSON.stringify(result));
  return result.data;
};
function transfer(patch: Partial<TransferInput> = {}, mode: "temporaire" | "definitif" = "temporaire", requestId = "demande-1") {
  const confirmed = plan(patch).lessons.filter((l) => !l.excluded).map((l) => l.id);
  return writeTransfer(SCHOOL, gerant, input(patch), { requestId, confirmed, mode }, NOW);
}
function done<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  assert.ok(result.ok, JSON.stringify(result));
  return result as Extract<T, { ok: true }>;
}
const lesson = (id: string) => t.lessons.find((l) => l.id === id)!;
const tokenOf = (path: string) => path.split("/").pop()!;
const links = (requestId = "demande-1") => {
  const record = t.transfers!.find((x) => x.requestId === requestId)!;
  const view = readTransfers(SCHOOL, NOW).find((v) => v.id === record.id)!;
  const find = (role: string, name: RegExp) => view.links.find((l) => l.role === role && name.test(l.name))!;
  return { karim: find("moniteur", /Karim/), jules: find("eleve", /Jules/), lea: find("eleve", /Léa/) };
};

beforeEach(() => {
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  // The first reading completes the demo data: done before any measure.
  ({ t } = officeContext(SCHOOL, NOW));
  const { rules } = t.settings;
  done(writeRules(SCHOOL, gerant, { ...rules, paymentControl: { ...rules.paymentControl, mode: "sans_blocage" } }, NOW));
  ids = { jules1: book({}), lea: book({ studentId: "s-lea", startTime: "14:00" }), jules2: book({ date: "2027-02-10" }) };
});

test("périmètre : période, élèves choisis, séances réalisées ou signées jamais proposées", () => {
  assert.deepEqual(plan().lessons.map((l) => l.id), [ids.jules1, ids.lea, ids.jules2]);
  assert.deepEqual(plan({ studentIds: ["s-lea"] }).lessons.map((l) => l.id), [ids.lea]);
  assert.deepEqual(plan({ end: "2027-02-08" }).lessons.map((l) => l.id), [ids.jules1, ids.lea]);
  lesson(ids.jules1).status = "effectue";
  assert.deepEqual(plan().lessons.map((l) => l.id), [ids.lea, ids.jules2]);
  assert.equal(plan().kept, 1);
  assert.equal(readTransferPlan(SCHOOL, input({ toId: "i-sophie" }), NOW).ok, false);
});

test("conflit : affiché par séance, bloque tant qu'elle n'est pas exclue, sans rien modifier", () => {
  // Karim teaches Nina while Léa has her lesson.
  book({ studentId: "s-nina", instructorId: "i-karim", startTime: "14:00" });
  const before = structuredClone(t.lessons);
  const rows = plan().lessons;
  assert.deepEqual(rows.map((l) => l.issues.length > 0), [false, true, false]);
  assert.deepEqual(t.lessons, before, "l'aperçu ne change rien");
  const refused = transfer();
  assert.equal(refused.ok === false && refused.code, "conflit");
  assert.deepEqual(t.lessons, before);

  done(transfer({ excluded: [ids.lea] }));
  assert.equal(lesson(ids.jules1).instructor?.id, "i-karim");
  assert.equal(lesson(ids.lea).instructor?.id, "i-sophie", "l'exception reste au moniteur");
});

test("plafond du jour déjà dépassé : le remplacement n'ajoute pas d'heure, il passe ; un ajout reste refusé", () => {
  t.settings.rules.booking.maxDrivingHoursPerDay = 0.5;
  assert.deepEqual(plan().lessons.flatMap((l) => l.issues), []);
  assert.equal(done(transfer()).data.lessons, 3);
  assert.throws(() => book({ startTime: "16:00" }), /Plafond/);
});

test("transfert : ni doublon, ni débit, ni présence ; référent gardé, passé intact, trace complète", () => {
  const past = structuredClone(t.lessons.filter((l) => l.start < NOW.toISOString()));
  const count = t.lessons.length;
  const balance = computeBalance(t, "u-jules", NOW);
  const { data } = done(transfer());
  assert.equal(data.lessons, 3);
  assert.equal(t.lessons.length, count);
  assert.deepEqual(computeBalance(t, "u-jules", NOW), balance);
  assert.deepEqual(t.lessons.filter((l) => l.start < NOW.toISOString()), past);
  for (const id of Object.values(ids)) assert.equal(lesson(id).status, "confirme");
  assert.equal(t.students.get("u-jules")!.profile.referentInstructor.id, "i-sophie");
  assert.match(lesson(ids.lea).history!.at(-1)!.detail, /Sophie Laurent → Karim Benali/);
  assert.match(t.audit.map((a) => a.summary).join("\n"), /Transfert de 3 séances : Sophie Laurent → Karim Benali/);
  assert.doesNotMatch(JSON.stringify([t.audit, t.transfers]), /maladie/i);

  done(writeTransfer(SCHOOL, gerant, input(), { requestId: "demande-1", confirmed: [], mode: "temporaire" }, NOW));
  assert.equal(t.transfers!.length, 1, "la même demande ne s'applique qu'une fois");
});

test("liste changée entre l'affichage et la confirmation : refusée", () => {
  const confirmed = plan().lessons.map((l) => l.id);
  book({ date: "2027-02-11" });
  const result = writeTransfer(SCHOOL, gerant, input(), { requestId: "r", confirmed, mode: "temporaire" }, NOW);
  assert.equal(result.ok === false && result.code, "perimetre");
  assert.equal(lesson(ids.jules1).instructor?.id, "i-sophie");
});

test("définitif : le remplaçant devient référent des seuls élèves transférés", () => {
  done(transfer({ studentIds: ["u-jules"] }, "definitif"));
  assert.equal(t.students.get("u-jules")!.profile.referentInstructor.id, "i-karim");
  assert.equal(t.students.get("s-lea")!.profile.referentInstructor.id, "i-sophie");
});

test("liens : la bonne personne, ses seules leçons, et rien après l'échéance", () => {
  done(transfer());
  const { karim, jules, lea } = links();
  const open = (path: string, role: "moniteur" | "eleve", person: string, now = NOW) => readAccess(SCHOOL, tokenOf(path), role, person, now);
  const mine = open(jules.path, "eleve", "u-jules");
  assert.deepEqual(mine.state === "valide" && mine.lessons.map((l) => l.id), [ids.jules1, ids.jules2]);
  assert.equal(open(jules.path, "eleve", "s-lea").state, "refuse", "lien d'un autre élève");
  assert.equal(open(karim.path, "moniteur", "i-sophie").state, "refuse");
  assert.equal(open(karim.path, "eleve", "i-karim").state, "refuse");
  assert.equal(open("inconnu", "eleve", "u-jules").state, "refuse");
  const all = open(karim.path, "moniteur", "i-karim");
  assert.equal(all.state === "valide" && all.lessons.length, 3);
  assert.equal(open(lea.path, "eleve", "s-lea", new Date("2027-02-16T00:00:00Z")).state, "expire");
});

test("nouvelle réaffectation : l'ancien accès du remplaçant est retiré, même si la leçon lui revient", () => {
  done(transfer({ studentIds: ["s-lea"] }));
  const old = tokenOf(links().karim.path);
  const oldLea = tokenOf(links().lea.path);
  const back = (instructorId: string) => done(writeUpdateLesson(SCHOOL, gerant, ids.lea, { ...draftOf(t, lesson(ids.lea)), instructorId, vehicle: "auto" }, { allowException: false }, NOW));
  back("i-sophie");
  assert.equal(readAccess(SCHOOL, old, "moniteur", "i-karim", NOW).state, "retire");
  assert.equal(readAccess(SCHOOL, oldLea, "eleve", "s-lea", NOW).state, "valide", "l'élève garde l'accès à sa leçon");
  done(transfer({ studentIds: ["s-lea"] }, "temporaire", "demande-2"));
  assert.equal(readAccess(SCHOOL, old, "moniteur", "i-karim", NOW).state, "retire");
  assert.equal(readAccess(SCHOOL, oldLea, "eleve", "s-lea", NOW).state, "retire", "remplacé par son nouveau lien");
  assert.equal(readAccess(SCHOOL, tokenOf(links("demande-2").karim.path), "moniteur", "i-karim", NOW).state, "valide");
});

test("signatures : le remplaçant et l'élève, chacun la sienne ; publié une seule fois après les deux", () => {
  done(transfer());
  const later = new Date("2027-02-08T12:00:00Z");
  const { state } = officeContext(SCHOOL, later);
  const l = lesson(ids.jules1);
  const karim = { role: "instructor" as const, id: "i-karim", name: "Karim Benali" };
  const jules = { role: "student" as const, id: "u-jules", name: "Jules Durand" };
  assert.equal(writeSignLesson(SCHOOL, l.id, karim, STROKES, later).ok, false, "le transfert ne valide aucune présence");
  assert.equal(writeLessonDone(SCHOOL, "i-sophie", l.id, later).ok, false);
  assert.equal(writeLessonDone(SCHOOL, "i-karim", ids.jules2, later).ok, false, "pas avant la leçon");
  done(writeLessonDone(SCHOOL, "i-karim", l.id, later));
  assert.ok(!l.presence, "réalisée, mais pas encore signée");
  done(writeLessonReport(SCHOOL, l.id, { skills: [], comment: "Bonne séance.", nextGoal: "" }, { name: karim.name, instructorId: karim.id }, later));
  assert.equal(writeSignLesson(SCHOOL, l.id, { role: "instructor", id: "i-sophie", name: "Sophie Laurent" }, STROKES, later).ok, false, "la référente n'a pas assuré la séance");
  assert.equal(writeSignLesson(SCHOOL, l.id, { ...jules, id: "s-lea" }, STROKES, later).ok, false);

  const published = () => readStudentReports(SCHOOL, "u-jules", later).published.filter((s) => s.id === l.id);
  assert.equal(done(writeSignLesson(SCHOOL, l.id, karim, STROKES, later)).data.published, false);
  assert.equal(published().length, 0, "une seule signature : en attente");
  assert.equal(done(writeSignLesson(SCHOOL, l.id, jules, STROKES, later)).data.published, true);
  assert.equal(published().length, 1);
  assert.equal(lesson(ids.jules1).presence?.kind, "signee");
  const sealed = state.lessonFiles!.get(l.id)!.sealed;
  sealLesson(t, state, l, new Date("2027-02-09T12:00:00Z"));
  assert.equal(state.lessonFiles!.get(l.id)!.sealed, sealed, "publié une seule fois");
  assert.equal(writeSignLesson(SCHOOL, l.id, jules, STROKES, later).ok, false);
  assert.equal(published()[0].signatures.instructor!.name, "Karim Benali");
  assert.equal(published()[0].signatures.student!.at, later.toISOString());
});
