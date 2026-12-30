// Optimistic overlays: the stored snapshot with the effect of the operations not applied yet, so the
// Terrain screens show a result at once (« Clôturée », hours réalisées + 1 h 30, the new REMC
// levels, the schema just saved…). Pure functions, recomputed whenever the snapshot or the queue
// changes: the queue is the only source of the local state, nothing can drift.

import { dayKey } from "@/lib/format";
import { MOCK_EXAM_MAX, competenceStatusOf, mockExamFavorable, mockExamTotal, remcPercent } from "@/lib/pedagogy";
import { countsHours } from "@/lib/planning-motifs";
import type { FieldLesson, FieldObservation, FieldSchema, FieldSnapshot, FieldStudent, FieldSyncResult, MockExam, RemcGrid, RemcLevel } from "@/lib/types";
import type { FieldView, LessonOverlay, QueuedOperation, StudentOverlay } from "./types";

const HOUR_MS = 3_600_000;

/** Operations whose effect is shown before the server answers. */
const isUnapplied = (item: QueuedOperation) => item.state === "pending" || item.state === "needs_confirmation";

function emptyLessonOverlay(lessonId: string): LessonOverlay {
  return { lessonId, closing: null, cancellation: null, checkedInAt: null, pending: 0, needsConfirmation: false, officeReview: null };
}

function emptyStudentOverlay(studentId: string): StudentOverlay {
  return { studentId, hoursDoneDelta: 0, remcLevels: {}, schemas: [], observations: [], mockExams: [], pending: 0 };
}

/** The grid with local levels, competence and global % derived again (pedagogy.ts rules). */
function withLevels(grid: RemcGrid, levels: Readonly<Record<string, RemcLevel>>, at: string | null, by: string): RemcGrid {
  if (Object.keys(levels).length === 0) return grid;
  const competences = grid.competences.map((c) => {
    if (!c.skills.some((s) => s.id in levels)) return c;
    const skills = c.skills.map((s) => (s.id in levels && levels[s.id] !== s.level ? { ...s, level: levels[s.id], updatedAt: at, updatedBy: by } : s));
    const percent = remcPercent(skills.map((s) => s.level));
    return { ...c, skills, percent, status: competenceStatusOf(percent) };
  });
  return {
    ...grid,
    competences,
    percent: remcPercent(competences.flatMap((c) => c.skills.map((s) => s.level))),
    updatedAt: at ?? grid.updatedAt,
    updatedBy: by,
  };
}

/** Newest first, the local items before the server's (an id already known by the server is not repeated). */
function prepend<T extends { id: string }>(local: T[], server: T[]): T[] {
  if (local.length === 0) return server;
  const ids = new Set(server.map((x) => x.id));
  return [...local.filter((x) => !ids.has(x.id)).reverse(), ...server];
}

/** The snapshot with the effect of every operation not applied yet, in queue order. */
export function buildFieldView(snapshot: FieldSnapshot, queue: readonly QueuedOperation[]): FieldView {
  const author = `${snapshot.profile.instructor.firstName} ${snapshot.profile.instructor.lastName}`;
  const lessonById = new Map(snapshot.lessons.map((l) => [l.id, l]));
  const lessonOverlays = new Map<string, LessonOverlay>();
  const studentOverlays = new Map<string, StudentOverlay>();
  const lessonOverlay = (id: string) => lessonOverlays.get(id) ?? lessonOverlays.set(id, emptyLessonOverlay(id)).get(id)!;
  const studentOverlay = (id: string) => studentOverlays.get(id) ?? studentOverlays.set(id, emptyStudentOverlay(id)).get(id)!;
  let lastRemcAt: Record<string, string> = {};

  for (const item of queue) {
    const op = item.operation;
    const at = op.clientTimestamp;
    if (!isUnapplied(item)) {
      // Sent: the office decides (CONFLICT_REVIEW) or the server refused it. Shown, never applied.
      const lessonId = op.payload.lessonId;
      if (item.state === "office_review" && lessonId) lessonOverlay(lessonId).officeReview = item.result?.message ?? null;
      continue;
    }
    switch (op.type) {
      case "LESSON_CHECKIN": {
        const o = lessonOverlay(op.payload.lessonId);
        o.checkedInAt ??= at;
        o.pending++;
        o.needsConfirmation ||= item.state === "needs_confirmation";
        break;
      }
      case "LESSON_COMPLETE_AND_SIGN": {
        const p = op.payload;
        const o = lessonOverlay(p.lessonId);
        o.closing = {
          operationId: op.operationId,
          durationHours: p.durationHours,
          signer: p.signer,
          signerName: p.signerName,
          signedAtLocal: p.signedAtLocal,
          fingerprint: p.fingerprint,
          state: item.state,
        };
        o.pending++;
        o.needsConfirmation ||= item.state === "needs_confirmation";
        const lesson = lessonById.get(p.lessonId);
        // Hours réalisées: the lessons that consume the driving package, the API's rule (planning-motifs
        // countsHours); never one the office took out of the planning (« À replanifier »: refused at sync).
        if (lesson && lesson.status !== "effectue" && lesson.status !== "a_replanifier" && countsHours(lesson)) {
          const s = studentOverlay(lesson.studentId);
          s.hoursDoneDelta += p.durationHours;
          s.pending++;
        }
        break;
      }
      case "LESSON_CANCEL_FIELD": {
        const p = op.payload;
        const o = lessonOverlay(p.lessonId);
        o.cancellation = { operationId: op.operationId, reason: p.reason, comment: p.comment, at, state: item.state };
        o.pending++;
        o.needsConfirmation ||= item.state === "needs_confirmation";
        break;
      }
      case "REMC_SKILL_UPDATE": {
        const s = studentOverlay(op.payload.studentId);
        const levels = { ...s.remcLevels };
        for (const change of op.payload.changes) levels[change.skillId] = change.level;
        s.remcLevels = levels;
        lastRemcAt = { ...lastRemcAt, [op.payload.studentId]: at };
        s.pending++;
        break;
      }
      case "SCHEMA_SAVE": {
        const p = op.payload;
        const s = studentOverlay(p.studentId);
        const schema: FieldSchema = {
          id: p.schemaId ?? op.operationId,
          studentId: p.studentId,
          lessonId: p.lessonId,
          templateId: p.templateId,
          title: p.title,
          caption: p.caption ?? "",
          strokes: p.strokes,
          createdAt: at,
          author,
          source: "tablette",
        };
        s.schemas = [schema, ...s.schemas];
        s.pending++;
        break;
      }
      case "OBSERVATION_SAVE": {
        const p = op.payload;
        const s = studentOverlay(p.studentId);
        const observation: FieldObservation = {
          id: p.observationId ?? op.operationId,
          studentId: p.studentId,
          lessonId: p.lessonId,
          date: at,
          tags: p.tags,
          text: p.text,
          source: "tablette",
          visibleToStudent: p.visibleToStudent,
          author,
        };
        s.observations = [observation, ...s.observations];
        s.pending++;
        break;
      }
      case "MOCK_EXAM_SAVE": {
        const p = op.payload;
        const s = studentOverlay(p.studentId);
        const total = mockExamTotal(p.scores);
        const exam: MockExam = {
          id: p.mockExamId ?? op.operationId,
          studentId: p.studentId,
          instructor: snapshot.profile.instructor,
          date: at,
          lessonId: p.lessonId,
          scores: p.scores,
          eliminatingError: p.eliminatingError,
          report: p.report,
          total,
          max: MOCK_EXAM_MAX,
          favorable: mockExamFavorable(total, p.eliminatingError),
          source: "tablette",
        };
        s.mockExams = [exam, ...s.mockExams];
        s.pending++;
        break;
      }
    }
  }

  const lessons = snapshot.lessons.map((lesson) => {
    const o = lessonOverlays.get(lesson.id);
    // Taken out of the planning by the office (« À replanifier »): the server's state wins, the
    // operations queued on it come back as « Le secrétariat a modifié une leçon » (to remove).
    if (!o || lesson.status === "a_replanifier") return lesson;
    let next: FieldLesson = lesson;
    if (o.checkedInAt && !lesson.checkedInAt) {
      next = { ...next, checkedInAt: o.checkedInAt, fieldStatus: next.fieldStatus === "a_venir" ? "en_cours" : next.fieldStatus };
    }
    if (o.closing && lesson.status !== "effectue") {
      next = {
        ...next,
        status: "effectue",
        fieldStatus: "cloturee",
        durationHours: o.closing.durationHours,
        end: new Date(Date.parse(lesson.start) + o.closing.durationHours * HOUR_MS).toISOString(),
        signedAt: o.closing.signedAtLocal,
        light: null,
      };
    } else if (o.cancellation && lesson.status !== "annule" && lesson.status !== "effectue") {
      const c = o.cancellation;
      next = {
        ...next,
        status: "annule",
        fieldStatus: "annulee",
        light: null,
        noShow: c.reason === "absence_retard" || undefined,
        excused: c.reason === "absence_excusee" ? { at: c.at, by: author } : undefined,
        cancellation: {
          at: c.at,
          by: "ecole",
          late: c.reason === "absence_retard" || c.reason === "annulation_moins_48h",
          field: { reason: c.reason, comment: c.comment, reportedBy: author, reportedAt: c.at },
        },
      };
    }
    return next;
  });

  const students = snapshot.students.map((student) => {
    const o = studentOverlays.get(student.id);
    if (!o) return student;
    const next: FieldStudent = {
      ...student,
      hours: o.hoursDoneDelta ? { ...student.hours, done: student.hours.done + o.hoursDoneDelta } : student.hours,
      remc: withLevels(student.remc, o.remcLevels, lastRemcAt[student.id] ?? null, author),
      schemas: prepend(o.schemas, student.schemas),
      observations: prepend(o.observations, student.observations),
      mockExams: prepend(o.mockExams, student.mockExams),
    };
    return next;
  });

  const patched: FieldSnapshot = { ...snapshot, lessons, students };
  return {
    snapshot: patched,
    lessonById: new Map(lessons.map((l) => [l.id, l])),
    studentById: new Map(students.map((s) => [s.id, s])),
    lessonOverlays,
    studentOverlays,
  };
}

/**
 * Merges the consolidated lessons and students of a sync answer into the stored snapshot (by id,
 * in time order). The snapshot keeps its version: a different `result.version` means the window
 * changed elsewhere too, and the engine downloads a fresh snapshot.
 */
export function mergeSyncResult(snapshot: FieldSnapshot, result: FieldSyncResult): FieldSnapshot {
  const lessons = new Map(snapshot.lessons.map((l) => [l.id, l]));
  for (const lesson of result.lessons) {
    const day = dayKey(lesson.start);
    if (lessons.has(lesson.id) || (day >= snapshot.from && day <= snapshot.to)) lessons.set(lesson.id, lesson);
  }
  const students = new Map(snapshot.students.map((s) => [s.id, s]));
  for (const student of result.students) students.set(student.id, student);
  return {
    ...snapshot,
    lessons: [...lessons.values()].sort((a, b) => a.start.localeCompare(b.start)),
    students: [...students.values()],
    sync: result.sync,
  };
}
