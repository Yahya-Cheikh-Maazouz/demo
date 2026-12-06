// Practical exam results (« Résultat de l'examen », staff dashboard D16) in the mock of the backend:
// one record per exam attempt of a student, per school. Entered from the planning's lesson sheet on
// an « Examen » RDV whose start is past; read by the dashboard (Réussite au premier passage,
// Permis obtenus sur 12 mois, students ready without an exam) and by the planning board.
//
// Kept apart from dashboard.ts so the planning board and the seed can use it without importing the
// dashboard's computations. Import cycle: store.ts imports dashboard-seed.ts, which imports this
// file; this file only uses store.ts inside functions.

import { motifsOf } from "@/lib/planning-motifs";
import type { ActionResult, ExamResult, ExamResultValue, Lesson } from "@/lib/types";
import { fullName, tenantState, type TenantState } from "./store";

type ExamResultsState = { results: ExamResult[]; seq: number };

const g = globalThis as unknown as { __aeExamResultsV1?: WeakMap<TenantState, ExamResultsState> };
// Keyed by the school's state: a school seeded again (reset) starts with its seed's results.
const states = (g.__aeExamResultsV1 ??= new WeakMap<TenantState, ExamResultsState>());

function stateOf(t: TenantState): ExamResultsState {
  let state = states.get(t);
  if (!state) {
    state = { results: [], seq: 0 };
    states.set(t, state);
  }
  return state;
}

export const EXAM_RESULT_LABELS: Record<ExamResultValue, string> = { admis: "Admis", ajourne: "Ajourné" };

/** Every result of the school (copies), oldest exam first. */
export function examResultsOf(t: TenantState): ExamResult[] {
  return stateOf(t)
    .results.map((r) => structuredClone(r))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** The result recorded on an « Examen » RDV (copy), or null. */
export function examResultOfLesson(t: TenantState, lessonId: string): ExamResult | null {
  const found = stateOf(t).results.find((r) => r.lessonId === lessonId);
  return found ? structuredClone(found) : null;
}

/** Attempt number of an exam of the student on `date`: 1 + the student's results of earlier exams (1 = premier passage). */
function attemptOf(state: ExamResultsState, studentId: string, date: string, ignoreId?: string): number {
  return 1 + state.results.filter((r) => r.studentId === studentId && r.id !== ignoreId && r.date < date).length;
}

/** Seed only (dashboard-seed.ts): a result, with or without its RDV; `attempt` computed from the earlier ones when absent. */
export function seedExamResult(
  t: TenantState,
  input: { studentId: string; lessonId: string | null; date: string; result: ExamResultValue; recordedAt: string; recordedBy: string; attempt?: number },
): ExamResult {
  const state = stateOf(t);
  const record: ExamResult = {
    id: `examen-${t.slug}-${++state.seq}`,
    studentId: input.studentId,
    lessonId: input.lessonId,
    kind: "pratique",
    date: input.date,
    result: input.result,
    attempt: input.attempt ?? attemptOf(state, input.studentId, input.date),
    recordedAt: input.recordedAt,
    recordedBy: input.recordedBy,
  };
  state.results.push(record);
  return structuredClone(record);
}

const RECORDABLE: ReadonlyArray<Lesson["status"]> = ["confirme", "attente_paiement", "effectue"];

/**
 * « Admis » / « Ajourné » on an « Examen » RDV of the planning (D16), or « Corriger » an existing
 * one (same record: its attempt does not change). Only once the RDV has started, and never on a
 * cancelled, to-replan or unconfirmed one. Adds a line to the RDV's history. The caller checks the
 * right ("planning.presence"). Codes: "introuvable", "invalide" (not an exam, unknown value),
 * "a_venir" (not started yet), "indisponible" (cancelled, to replan, request).
 */
export function writeExamResult(
  tenantSlug: string,
  actorName: string,
  lessonId: string,
  result: ExamResultValue,
  now: Date,
): ActionResult<{ result: ExamResult }> {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  const student = lesson ? t.students.get(lesson.studentId) : undefined;
  if (!lesson || !student) return { ok: false, code: "introuvable", error: "Ce rendez-vous n'existe plus. Actualisez le planning." };
  if (result !== "admis" && result !== "ajourne") return { ok: false, code: "invalide", error: "Choisissez « Admis » ou « Ajourné »." };
  if (!motifsOf(lesson).includes("examen")) return { ok: false, code: "invalide", error: "Ce rendez-vous n'est pas un examen." };
  if (Date.parse(lesson.start) > now.getTime()) {
    return { ok: false, code: "a_venir", error: "Le résultat se saisit une fois l'examen commencé." };
  }
  if (!RECORDABLE.includes(lesson.status)) {
    return { ok: false, code: "indisponible", error: "Cet examen est annulé, à replanifier ou pas encore confirmé : aucun résultat à saisir." };
  }

  const state = stateOf(t);
  const at = now.toISOString();
  const existing = state.results.find((r) => r.lessonId === lesson.id);
  if (existing) {
    if (existing.result !== result) {
      lesson.history = [
        ...(lesson.history ?? []),
        {
          at,
          by: actorName,
          action: "resultat_examen",
          detail: `Résultat de l'examen corrigé : ${EXAM_RESULT_LABELS[existing.result]} → ${EXAM_RESULT_LABELS[result]}.`,
        },
      ];
      Object.assign(existing, { result, recordedAt: at, recordedBy: actorName });
    }
    return { ok: true, data: { result: structuredClone(existing) } };
  }

  const record = seedExamResult(t, { studentId: student.profile.id, lessonId: lesson.id, date: lesson.start, result, recordedAt: at, recordedBy: actorName });
  const attempt = record.attempt === 1 ? "premier passage" : `${record.attempt}ᵉ passage`;
  lesson.history = [
    ...(lesson.history ?? []),
    { at, by: actorName, action: "resultat_examen", detail: `Résultat de l'examen : ${EXAM_RESULT_LABELS[result]} (${attempt}) pour ${fullName(student.profile)}.` },
  ];
  return { ok: true, data: { result: record } };
}
