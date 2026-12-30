// A lesson closed on the tablet: two agreements on one content, one closing, a fingerprint that can
// be checked, the authorisation of the day, corrections as new versions.
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { authorizationIssue, checkSeal, readSeal, type SealContent } from "@/lib/closing-seal";
import { formatTime } from "@/lib/format";
import { closingFingerprintText } from "@/lib/pedagogy";
import { readClosingVerdict, writeCorrectClosing, writeTeachingAuthorization } from "@/lib/mock/closing";
import { officeContext, type OfficeState } from "@/lib/mock/instructor-office";
import { fieldLessonView, readFieldSnapshot, writeFieldOperations } from "@/lib/mock/instructor-sync";
import { draftOf, writeCreateLessons, writeUpdateLesson } from "@/lib/mock/planning-staff";
import { computeBalance, findUserById, type TenantState } from "@/lib/mock/store";
import { FieldSyncEngine } from "@/lib/offline/engine";
import { sha256Hex } from "@/lib/offline/crypto";
import type { FieldOperation, LessonDraft, User } from "@/lib/types";

const SCHOOL = "dupont";
/** Wednesday, 10:30 in Paris: the lesson of 10:00 has started. */
const BOOKED = new Date("2026-12-23T07:00:00Z");
const NOW = new Date("2026-12-23T10:30:00Z");
const gerant = findUserById("u-gerant-dupont") as User;
const STROKES = { format: "strokes" as const, strokes: [[[0.1, 0.2], [0.3, 0.4], [0.5, 0.2], [0.7, 0.6]]] as Array<Array<[number, number]>> };
let t: TenantState;
let state: OfficeState;
let sent: FieldOperation[][];

Object.defineProperty(globalThis.navigator, "onLine", { value: true, configurable: true });
const hours = () => computeBalance(t, "u-jules", NOW).availableHours;

function book(instructorId = "i-karim"): string {
  const before = new Set(t.lessons.map((l) => l.id));
  const draft: LessonDraft = {
    studentId: "u-jules", motifs: ["conduite"], adminTopic: null, date: "2026-12-23", startTime: "11:00", durationMinutes: 60, status: "confirme",
    instructorId, vehicle: "auto", meetingPoint: "", office: "", licence: "", gearbox: null, series: null, financialException: true,
  };
  const saved = writeCreateLessons(SCHOOL, gerant, draft, { allowException: true }, BOOKED);
  assert.ok(saved.ok, JSON.stringify(saved));
  const lesson = t.lessons.find((l) => !before.has(l.id))!;
  lesson.status = "confirme";
  return lesson.id;
}
const lessonOf = (id: string) => t.lessons.find((l) => l.id === id)!;

async function tablet(instructorId = "i-karim") {
  const engine = new FieldSyncEngine({
    scope: { tenant: SCHOOL, instructorId },
    transport: {
      sync: async (operations, client) => { sent.push(operations); return writeFieldOperations(SCHOOL, instructorId, structuredClone(operations), client, NOW); },
      snapshot: async (client) => ({ ok: true, data: structuredClone(readFieldSnapshot(SCHOOL, instructorId, NOW, { record: true, client })) }),
    },
  });
  await engine.syncNow();
  assert.ok(engine.getState().snapshot);
  return engine;
}
function closing(engine: FieldSyncEngine, id: string, durationHours = 1) {
  const { profile, lessons, students } = engine.getState().snapshot!;
  const lesson = lessons.find((l) => l.id === id)!;
  const name = `${lesson.student.firstName} ${lesson.student.lastName}`;
  const content: SealContent = {
    fileReference: students.find((s) => s.id === lesson.studentId)?.fileReference ?? null, studentId: lesson.studentId, studentName: name, lessonId: id, lessonVersion: lesson.version,
    kind: lesson.kindLabel, start: lesson.start, durationMinutes: durationHours * 60, plannedInstructor: lesson.plannedInstructor,
    instructor: { id: profile.instructor.id, name: `${profile.instructor.firstName} ${profile.instructor.lastName}` },
    authorization: { number: profile.teachingAuthorization ?? "", validUntil: profile.authorizationValidUntil }, remarks: ["Rond-point : à revoir"], signer: "eleve", signerName: name,
  };
  return { lessonId: id, durationHours, signer: "eleve" as const, signerName: name, studentSignature: STROKES, instructorSignature: STROKES, studentSignedAt: "2026-12-23T10:28:00.000Z", instructorSignedAt: "2026-12-23T10:29:00.000Z", content };
}

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: NOW });
  (globalThis as unknown as { __aeTenantStates: Map<string, unknown> }).__aeTenantStates.clear();
  ({ t, state } = officeContext(SCHOOL, BOOKED));
  t.lessons = t.lessons.filter((l) => l.studentId !== "u-jules" && !(l.start.startsWith("2026-12-23") && ["i-karim", "i-sophie"].includes(l.instructor?.id ?? "")));
  sent = [];
});

test("E02, E04 : le remplaçant clôture avec son autorisation, une seule fois, et tout reste figé", async () => {
  const id = book("i-sophie");
  const moved = writeUpdateLesson(SCHOOL, gerant, id, { ...draftOf(t, lessonOf(id)), instructorId: "i-karim" }, { allowException: true }, BOOKED);
  assert.ok(moved.ok, JSON.stringify(moved));
  const engine = await tablet();
  const before = hours();
  const [first, second] = await Promise.all([engine.enqueueClosing(closing(engine, id)), engine.enqueueClosing(closing(engine, id))]);
  assert.equal(first, second, "un double appui rend la même clôture");
  assert.equal((await engine.enqueueClosing(closing(engine, id))).operationId, first.operationId);
  await engine.syncNow();
  await engine.syncNow();
  assert.equal(sent.flat().filter((o) => o.type === "LESSON_COMPLETE_AND_SIGN").length, 1);
  assert.equal(lessonOf(id).status, "effectue");
  assert.equal(hours(), before - 1, "un seul mouvement");

  const proof = state.proofs.get(id)!;
  const seal = readSeal(proof.sealed)!;
  assert.equal(seal.authorization.number, "E 18 093 0457 1");
  assert.equal(seal.plannedInstructor?.id, "i-sophie");
  assert.deepEqual(seal.agreements.map((a) => a.role), ["eleve", "moniteur"]);
  assert.match(seal.closedAt, /Z$/);
  assert.ok(writeTeachingAuthorization(SCHOOL, gerant, "i-karim", { number: "DEMO-AUT-99", validUntil: "" }, NOW).ok);
  assert.deepEqual([state.proofs.get(id)!.fingerprint, readSeal(state.proofs.get(id)!.sealed)!.authorization.number], [first.fingerprint, "E 18 093 0457 1"]);
  assert.equal(readClosingVerdict(SCHOOL, id, NOW), "concordante");
});

test("E02 : autorisation manquante ou expirée ce jour-là", async () => {
  assert.match(authorizationIssue({ number: null, validUntil: null }, "2026-12-23")!, /non renseignée/);
  assert.match(authorizationIssue({ number: "A", validUntil: "2026-12-22" }, "2026-12-23")!, /expirée/);
  assert.equal(authorizationIssue({ number: "A", validUntil: "2026-12-23" }, "2026-12-23"), null);
  const id = book();
  assert.ok(writeTeachingAuthorization(SCHOOL, gerant, "i-karim", { number: "", validUntil: "" }, NOW).ok);
  const engine = await tablet();
  await engine.enqueueClosing(closing(engine, id));
  await engine.syncNow();
  assert.equal(lessonOf(id).status, "confirme", "rien n'est clôturé");
  assert.equal(state.proofs.has(id), false);
  // Completed at the office: the same lesson closes.
  assert.ok(writeTeachingAuthorization(SCHOOL, gerant, "i-karim", { number: "DEMO-AUT-02", validUntil: "2027-06-30" }, NOW).ok);
  await engine.syncNow();
  await engine.enqueueClosing(closing(engine, id));
  await engine.syncNow();
  assert.equal(lessonOf(id).status, "effectue");
  assert.equal(readSeal(state.proofs.get(id)!.sealed)!.authorization.number, "DEMO-AUT-02");
});

test("E03 : une leçon modifiée par le bureau ne se clôture pas sur l'ancien accord", async () => {
  const id = book();
  const engine = await tablet();
  const signed = closing(engine, id);
  await assert.rejects(engine.enqueueClosing({ ...signed, content: { ...signed.content, lessonVersion: "ancienne" } }), /relisez-la/);
  assert.equal(engine.getState().queue.length, 0);
});

test("E05 : l'heure de Paris s'affiche en hiver et en été, l'instant UTC ne change pas", () => {
  assert.equal(formatTime("2026-01-15T10:15:00Z"), "11:15");
  assert.equal(formatTime("2026-07-15T10:15:00Z"), "12:15");
});

test("E06 : la vérification recalcule sur le texte exact et signale un écart sans le corriger", async () => {
  const id = book();
  const engine = await tablet();
  await engine.enqueueClosing(closing(engine, id));
  // Changed on the way to the office: refused.
  const altered = structuredClone(engine.getState().queue[0].operation) as Extract<FieldOperation, { type: "LESSON_COMPLETE_AND_SIGN" }>;
  altered.operationId = "modifiee-en-route";
  altered.payload.durationHours = 1.5;
  const answer = writeFieldOperations(SCHOOL, "i-karim", [altered], {}, NOW);
  assert.equal(answer.ok && answer.data.results[0].status, "rejected");
  await engine.syncNow();
  const proof = state.proofs.get(id)!;
  assert.equal(await sha256Hex(proof.sealed!), proof.fingerprint);
  const shown = { lessonId: id, studentId: "u-jules", start: lessonOf(id).start, durationHours: 1 };
  assert.equal(await checkSeal(proof, shown), "concordante");
  assert.equal(await checkSeal({ ...proof, sealed: proof.sealed!.replace('"durationMinutes":60', '"durationMinutes":90') }, shown), "modifiee");
  assert.equal(await checkSeal(proof, { ...shown, durationHours: 1.5 }), "modifiee", "le contenu affiché compte aussi");
  assert.equal(await checkSeal({ fingerprint: "" }, shown), "indisponible");
  lessonOf(id).durationHours = 1.5;
  const kept = proof.fingerprint;
  assert.equal(readClosingVerdict(SCHOOL, id, NOW), "modifiee");
  assert.equal(state.proofs.get(id)!.fingerprint, kept);
});

test("E07 : calcul indisponible puis stockage en panne, une seule clôture après la reprise", async () => {
  const id = book();
  const engine = await tablet();
  const digest = mock.method(crypto.subtle, "digest", () => Promise.reject(new Error("indisponible")));
  await assert.rejects(engine.enqueueClosing(closing(engine, id)), /Rien n'est clôturé/);
  digest.mock.restore();
  const db = await (engine as unknown as { db: Promise<{ batch: () => Promise<void> }> }).db;
  const batch = mock.method(db, "batch", () => Promise.reject(new Error("quota")));
  await assert.rejects(engine.enqueueClosing(closing(engine, id)));
  assert.equal(engine.getState().queue.length, 0);
  assert.equal(engine.getState().proofs.size, 0);
  batch.mock.restore();
  await engine.enqueueClosing(closing(engine, id));
  await engine.syncNow();
  assert.equal(lessonOf(id).history!.filter((h) => h.action === "presence").length, 1);
});

test("E08 : une correction ajoute une version liée et ne compte que la différence", async () => {
  const id = book();
  const engine = await tablet();
  await engine.enqueueClosing(closing(engine, id));
  await engine.syncNow();
  const original = structuredClone(state.proofs.get(id)!);
  const before = hours();
  const correct = (durationHours: number, reason: string, seen: string) => writeCorrectClosing(SCHOOL, gerant, id, { durationHours, reason, seen }, NOW);
  assert.equal(correct(1.5, " ", original.fingerprint).ok, false, "un motif est demandé");
  assert.ok(correct(1.5, "Retour tardif", original.fingerprint).ok);
  assert.equal(hours(), before - 0.5);
  const stale = correct(2, "Autre onglet", original.fingerprint);
  assert.equal(!stale.ok && stale.code, "modifie");
  const { corrections, ...signed } = state.proofs.get(id)!;
  assert.deepEqual(signed, original, "la version signée ne change pas");
  assert.equal(corrections![0].previous, original.fingerprint);
  assert.equal(corrections![0].version, 2);
  assert.equal(readClosingVerdict(SCHOOL, id, NOW), "concordante");
  corrections![0].durationHours = 2;
  assert.equal(readClosingVerdict(SCHOOL, id, NOW), "modifiee");
});

test("E08 : une ancienne séance garde son format, sans preuve inventée", async () => {
  const id = book();
  const lesson = lessonOf(id);
  assert.equal(readClosingVerdict(SCHOOL, id, NOW), "indisponible");
  const old = { lessonId: id, studentId: "u-jules", durationHours: 1, signer: "eleve" as const, signerName: "Jules", signedAtLocal: "2026-12-23T10:20:00.000Z", studentSignature: STROKES, instructorSignature: STROKES };
  const fingerprint = await sha256Hex(closingFingerprintText(old));
  // Still queued on a tablet when the new format arrived.
  await tablet();
  const payload = { ...old, studentId: undefined };
  const answer = writeFieldOperations(SCHOOL, "i-karim", [{ operationId: "ancienne-cloture", clientTimestamp: old.signedAtLocal, type: "LESSON_COMPLETE_AND_SIGN", payload: { ...payload, lessonVersion: fieldLessonView(t, state, lesson, NOW).version, fingerprint } }], {}, NOW);
  assert.equal(answer.ok && answer.data.results[0].status, "applied", JSON.stringify(answer.ok && answer.data.results[0]));
  assert.equal(state.proofs.get(id)!.sealed, undefined);
  assert.equal(readClosingVerdict(SCHOOL, id, NOW), "concordante");
  state.proofs.get(id)!.durationHours = 2;
  assert.equal(readClosingVerdict(SCHOOL, id, NOW), "modifiee");
});
