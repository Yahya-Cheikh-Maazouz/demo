// Mock of the backend for the teaching file of a driving lesson: skills assessed, report, schemas,
// two separate signatures, publication in the student's space once both exist.
//
// - The report stays the lesson's `report` and the instruction its `objective` (every other screen
//   reads them); what they cannot hold is in OfficeState.lessonFiles.
// - A report signed once no longer changes: additions are dated and kept apart. With both
//   signatures the signed version is copied (`sealed`) and published, once.
// - A signature is only ever one that somebody drew: nothing here fills one in.
//
// Rights and the subscription state are checked by src/lib/api/lecons.ts.

import { formatDate, formatDuration, formatTime } from "@/lib/format";
import { LESSON_LIMITS, type LessonPlanInput, type LessonReportInput, type LessonSheet, type LessonSignature, type LessonSkill } from "@/lib/lesson-file";
import { REMC_COMPETENCES, SCHEMA_LIMITS, isSchemaTemplateId } from "@/lib/pedagogy";
import { STAFF_STATUS_LABELS, instructorLabel, isDriving } from "@/lib/planning-motifs";
import type { ActionResult, FieldSchema, FieldSignature, Lesson, RemcLevel } from "@/lib/types";
import { checkDrawing } from "./contracts";
import { instructorOf, officeContext, proofOf, syncStatusOf, type OfficeState } from "./instructor-office";
import { remcCodeOf, remcSkillLabel } from "./remc";
import { fullName, logAudit, nextId, type TenantState } from "./store";
import { notifyStudent } from "./student-space";
import { cleanText } from "./validators";

type DrawnSignature = { name: string; at: string; signature: FieldSignature };

export type LessonFileRecord = {
  skills: LessonSkill[];
  nextGoal: string;
  signatures: { instructor?: DrawnSignature; student?: DrawnSignature };
  /** Written from the student file: hidden from the student until both signatures. */
  hold?: true;
  requested?: { at: string; by: string };
  sealed?: { at: string; skills: LessonSkill[]; comment: string; nextGoal: string; author: string | null; schemas: FieldSchema[] };
  additions: LessonSheet["additions"];
};

type Failure = { ok: false; code: string; error: string; fieldErrors?: Record<string, string> };
const NOT_FOUND: Failure = { ok: false, code: "introuvable", error: "Cette leçon est introuvable." };
const NOT_DONE: Failure = { ok: false, code: "non_effectuee", error: "Cette leçon n'est pas encore effectuée." };
const invalid = (field: string, error: string): Failure => ({ ok: false, code: "invalide", error, fieldErrors: { [field]: error } });

const isDone = (l: Lesson) => l.status === "effectue" && !l.noShow;
const label = (l: Lesson) => `leçon du ${formatDate(l.start)} à ${formatTime(l.start)}`;

function fileOf(state: OfficeState, lessonId: string): LessonFileRecord {
  const files = (state.lessonFiles ??= new Map());
  let file = files.get(lessonId);
  if (!file) files.set(lessonId, (file = { skills: [], nextGoal: "", signatures: {}, additions: [] }));
  return file;
}

const schemasOf = (state: OfficeState, lessonId: string) => state.schemas.filter((x) => x.lessonId === lessonId);
/** A template of the library, not a drawing. */
const fromLibrary = (schema: FieldSchema) => schema.source === "bureau" && schema.strokes.length === 0;

/** Someone already signed for this lesson, on the tablet or in their space. */
export const hasSignature = (state: OfficeState, lessonId: string) => isLocked(state, lessonId);

function signaturesOf(t: TenantState, state: OfficeState, lesson: Lesson): LessonSheet["signatures"] {
  const drawn = state.lessonFiles?.get(lesson.id)?.signatures;
  const tablet = state.proofs.get(lesson.id);
  const proof = proofOf(t, state, lesson);
  const student: LessonSignature | null = drawn?.student
    ? { name: drawn.student.name, role: "Élève", at: drawn.student.at, source: "espace" }
    : proof && { name: proof.signerName, role: proof.signer === "representant_legal" ? "Représentant légal" : "Élève", at: proof.signedAtLocal, source: proof.source };
  const instructor: LessonSignature | null = drawn?.instructor
    ? { name: drawn.instructor.name, role: "Moniteur", at: drawn.instructor.at, source: "espace" }
    : tablet
      ? { name: fullName(instructorOf(t, tablet.instructorId)), role: "Moniteur", at: tablet.signedAtLocal, source: "tablette" }
      : null;
  return { instructor, student };
}

/** The émargement alone attests the presence, not the report: the report can still be written. */
function isLocked(state: OfficeState, lessonId: string): boolean {
  const file = state.lessonFiles?.get(lessonId);
  return Boolean(file?.sealed || file?.signatures.instructor || file?.signatures.student || state.proofs.has(lessonId));
}

/** Skills of the file, then the competences only named in the lesson's report. */
function skillsOf(state: OfficeState, lesson: Lesson): LessonSkill[] {
  const skills = state.lessonFiles?.get(lesson.id)?.skills ?? [];
  const named = isDone(lesson) ? (lesson.report?.competences ?? []) : [];
  return [...skills, ...named.filter((c) => !skills.some((x) => x.code === c.code)).map((c) => ({ ...c, percent: null }))].sort((a, b) => a.code.localeCompare(b.code));
}

/** Both signatures: keeps the signed version and publishes it, once. */
export function sealLesson(t: TenantState, state: OfficeState, lesson: Lesson, now: Date, announce = true): void {
  if (!isDone(lesson) || state.lessonFiles?.get(lesson.id)?.sealed) return;
  const { instructor, student } = signaturesOf(t, state, lesson);
  if (!instructor || !student) return;
  const file = fileOf(state, lesson.id);
  file.sealed = structuredClone({
    at: instructor.at > student.at ? instructor.at : student.at,
    skills: skillsOf(state, lesson),
    comment: lesson.report?.observations ?? "",
    nextGoal: file.nextGoal,
    author: lesson.report?.author ?? null,
    schemas: schemasOf(state, lesson.id),
  });
  // Signed from both spaces rather than on the tablet: « Effectué · signé » on the planning too.
  lesson.presence ??= { kind: "signee", declaredBy: instructor.name, declaredAt: file.sealed.at };
  if (announce && (file.sealed.comment || file.sealed.skills.length > 0)) {
    notifyStudent(t, lesson.studentId, "Votre bilan de leçon est disponible", `Bonjour, le bilan de votre ${label(lesson)} est signé. Retrouvez-le avec ses schémas dans « Suivi pédagogique ».`, now);
  }
}

function sheetOf(t: TenantState, state: OfficeState, lesson: Lesson, number: number | null, now: Date): LessonSheet {
  const done = isDone(lesson);
  // Lessons signed on the tablet before the signed versions were kept.
  if (done) sealLesson(t, state, lesson, now, false);
  const file = state.lessonFiles?.get(lesson.id);
  const sealed = file?.sealed;
  const report = done ? lesson.report : undefined;
  const signatures = done ? signaturesOf(t, state, lesson) : { instructor: null, student: null };
  const profile = t.students.get(lesson.studentId)?.profile;
  // A note the tablet sent after the signatures.
  const late = sealed && report && report.at > sealed.at && report.observations !== sealed.comment ? [{ at: report.at, by: report.author, text: report.observations }] : [];
  return structuredClone({
    id: lesson.id,
    studentId: lesson.studentId,
    studentName: profile ? fullName(profile) : "Élève",
    start: lesson.start,
    end: lesson.end,
    durationHours: lesson.durationHours,
    title: `Leçon de conduite${number ? ` n°${number}` : ""} · ${formatDuration(lesson.durationHours)}`,
    instructor: instructorLabel(lesson),
    vehicle: lesson.vehicle?.label ?? null,
    done,
    statusLabel: done ? "Effectuée" : lesson.status === "confirme" ? (lesson.start <= now.toISOString() ? "À clôturer" : "Planifiée") : STAFF_STATUS_LABELS[lesson.status],
    skills: sealed?.skills ?? skillsOf(state, lesson),
    instruction: lesson.objective ?? "",
    comment: sealed ? sealed.comment : (report?.observations ?? ""),
    author: sealed ? sealed.author : (report?.author ?? null),
    nextGoal: sealed ? sealed.nextGoal : (file?.nextGoal ?? ""),
    schemas: schemasOf(state, lesson.id)
      .map((x) => ({ ...x, afterSignature: Boolean(sealed && !sealed.schemas.some((y) => y.id === x.id)) }))
      .reverse(),
    signatures,
    requestedAt: file?.requested?.at ?? null,
    publishedAt: sealed?.at ?? null,
    locked: isLocked(state, lesson.id),
    additions: [...(file?.additions ?? []), ...late].sort((a, b) => a.at.localeCompare(b.at)),
    underReview: state.conflicts.some((c) => c.lessonId === lesson.id && c.status === "ouvert"),
    tabletPending: lesson.instructor !== null && syncStatusOf(state, lesson.instructor.id).reportedPending > 0,
  });
}

/** Driving lessons of a student: done ones latest first, then the coming ones soonest first. Cancelled ones are in the history only. */
export function readLessonSheets(slug: string, studentId: string, now: Date): LessonSheet[] {
  const { t, state } = officeContext(slug, now);
  const lessons = t.lessons
    .filter((l) => l.studentId === studentId && isDriving(l) && l.status !== "annule" && !l.noShow)
    .sort((a, b) => a.start.localeCompare(b.start));
  const done = lessons.filter(isDone);
  return [...done.map((l, i) => sheetOf(t, state, l, i + 1, now)).reverse(), ...lessons.filter((l) => !isDone(l)).map((l) => sheetOf(t, state, l, null, now))];
}

/** Student's space: reports waiting for their signature, then the published ones that say something. */
export function readStudentReports(slug: string, studentId: string, now: Date): { toSign: LessonSheet[]; published: LessonSheet[] } {
  const done = readLessonSheets(slug, studentId, now).filter((s) => s.done);
  return {
    toSign: done.filter((s) => !s.signatures.student && (s.requestedAt || s.signatures.instructor)),
    published: done.filter((s) => s.publishedAt && (s.comment || s.skills.length > 0 || s.schemas.length > 0)),
  };
}

/** Among these lessons, those whose report was published after both signatures. */
export function publishedAmong(slug: string, lessonIds: string[], now: Date): string[] {
  const { state } = officeContext(slug, now);
  return lessonIds.filter((id) => state.lessonFiles?.get(id)?.sealed);
}

/** Days during which a lesson nobody wrote about stays in the instructor's list. */
const RECENT_DAYS = 7;

/** Instructor's office: their done lessons that still miss their signature. */
export function readInstructorReports(slug: string, instructorId: string, now: Date): LessonSheet[] {
  const { t, state } = officeContext(slug, now);
  const since = new Date(now.getTime() - RECENT_DAYS * 86_400_000).toISOString();
  return t.lessons
    .filter((l) => l.instructor?.id === instructorId && isDriving(l) && isDone(l) && (l.start >= since || state.lessonFiles?.has(l.id)))
    .map((l) => sheetOf(t, state, l, null, now))
    .filter((s) => !s.signatures.instructor)
    .sort((a, b) => b.start.localeCompare(a.start));
}

/** What the student must not see yet: a report not signed twice, a schema prepared for them. */
export function heldFromStudent(state: OfficeState, lesson: Lesson | undefined, schema?: FieldSchema): boolean {
  const file = lesson && state.lessonFiles?.get(lesson.id);
  if (!lesson || file?.sealed) return false;
  return Boolean((isDone(lesson) && file?.hold) || (schema && fromLibrary(schema)));
}

/** The student's lessons, without the reports they must not see yet. */
export function hideHeldReports(slug: string, lessons: Lesson[], now: Date): Lesson[] {
  const { state } = officeContext(slug, now);
  return lessons.map((l) => (l.report && heldFromStudent(state, l) ? { ...l, report: undefined } : l));
}

// ---------------------------------------------------------------------------
// Changes. `actor.instructorId`: an instructor only acts on their own lessons.

export type LessonActor = { name: string; instructorId?: string };

function find(slug: string, lessonId: string, actor: LessonActor, now: Date) {
  const { t, state } = officeContext(slug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId && isDriving(l) && l.status !== "annule" && (!actor.instructorId || l.instructor?.id === actor.instructorId));
  return lesson ? { t, state, lesson } : null;
}

const trace = (t: TenantState, lesson: Lesson, actor: LessonActor, what: string, now: Date) => {
  const profile = t.students.get(lesson.studentId)?.profile;
  logAudit(t, actor.name, "eleves", `${what} · ${label(lesson)}${profile ? ` · ${fullName(profile)}` : ""}`, now);
};

function checkSkills(input: unknown, assessed: boolean): LessonSkill[] | Failure {
  if (!Array.isArray(input) || input.length > LESSON_LIMITS.skills) return invalid("skills", `${LESSON_LIMITS.skills} compétences au plus par leçon.`);
  const skills: LessonSkill[] = [];
  for (const raw of input as Array<Partial<LessonSkill> | null>) {
    const text = typeof raw?.label === "string" ? cleanText(raw.label, LESSON_LIMITS.label) : null;
    if (!raw || !REMC_COMPETENCES.some((c) => c.code === raw.code)) return invalid("skills", "Choisissez C1, C2, C3 ou C4 pour chaque compétence.");
    if (!text) return invalid("skills", `Nommez chaque compétence (${LESSON_LIMITS.label} caractères au plus).`);
    if (assessed && !(Number.isInteger(raw.percent) && raw.percent! >= 0 && raw.percent! <= 100)) return invalid("skills", `Indiquez un pourcentage de 0 à 100 pour « ${text} ».`);
    if (skills.some((s) => s.code === raw.code && s.label.toLowerCase() === text.toLowerCase())) return invalid("skills", `« ${text} » est notée deux fois.`);
    skills.push({ code: raw.code!, label: text, percent: assessed ? raw.percent! : null });
  }
  return skills;
}

/** « Bilan du moniteur » of a done lesson, until its first signature. */
export function writeLessonReport(slug: string, lessonId: string, input: LessonReportInput, actor: LessonActor, now: Date): ActionResult {
  const found = find(slug, lessonId, actor, now);
  if (!found) return NOT_FOUND;
  const { t, state, lesson } = found;
  if (!isDone(lesson)) return NOT_DONE;
  if (isLocked(state, lessonId)) return { ok: false, code: "signe", error: "Ce bilan est déjà signé : ajoutez un complément daté." };
  const skills = checkSkills(input?.skills, true);
  if (!Array.isArray(skills)) return skills;
  const comment = String(input.comment ?? "").trim();
  const nextGoal = String(input.nextGoal ?? "").trim();
  if (!comment) return invalid("comment", "Rédigez le commentaire pédagogique.");
  if (comment.length > LESSON_LIMITS.comment) return invalid("comment", `${LESSON_LIMITS.comment} caractères au plus.`);
  if (nextGoal.length > LESSON_LIMITS.nextGoal) return invalid("nextGoal", `${LESSON_LIMITS.nextGoal} caractères au plus.`);
  const file = fileOf(state, lessonId);
  Object.assign(file, { skills, nextGoal, hold: true });
  lesson.report = {
    competences: REMC_COMPETENCES.filter((c) => skills.some((s) => s.code === c.code)).map(({ code, label }) => ({ code, label })),
    observations: comment,
    author: actor.name,
    at: now.toISOString(),
  };
  trace(t, lesson, actor, "Bilan de leçon enregistré", now);
  return { ok: true };
}

/** A dated note under a report already signed: the signed version does not change. */
export function writeLessonAddition(slug: string, lessonId: string, input: string, actor: LessonActor, now: Date): ActionResult {
  const found = find(slug, lessonId, actor, now);
  if (!found) return NOT_FOUND;
  const text = String(input ?? "").trim();
  if (!text || text.length > LESSON_LIMITS.addition) return invalid("text", text ? `${LESSON_LIMITS.addition} caractères au plus.` : "Écrivez le complément.");
  if (!isLocked(found.state, lessonId)) return { ok: false, code: "non_signe", error: "Ce bilan n'est pas encore signé : modifiez-le directement." };
  fileOf(found.state, lessonId).additions.push({ at: now.toISOString(), by: actor.name, text });
  trace(found.t, found.lesson, actor, "Complément ajouté au bilan", now);
  return { ok: true };
}

/** « Objectif REMC » and « Consigne pédagogique » of a coming lesson: nothing is assessed. */
export function writeLessonPlan(slug: string, lessonId: string, input: LessonPlanInput, actor: LessonActor, now: Date): ActionResult {
  const found = find(slug, lessonId, actor, now);
  if (!found) return NOT_FOUND;
  const { t, state, lesson } = found;
  if (isDone(lesson)) return { ok: false, code: "effectuee", error: "Cette leçon est effectuée : remplissez son bilan." };
  const skills = checkSkills(input?.skills, false);
  if (!Array.isArray(skills)) return skills;
  const instruction = String(input.instruction ?? "").trim();
  if (instruction.length > LESSON_LIMITS.instruction) return invalid("instruction", `${LESSON_LIMITS.instruction} caractères au plus.`);
  fileOf(state, lessonId).skills = skills;
  if (instruction) lesson.objective = instruction;
  else delete lesson.objective;
  trace(t, lesson, actor, "Leçon préparée", now);
  return { ok: true };
}

/** Links a template of the library, or a drawing of the student that is on no lesson. */
export function writeLinkSchema(slug: string, lessonId: string, input: { templateId?: string; schemaId?: string; title: string }, actor: LessonActor, now: Date): ActionResult {
  const found = find(slug, lessonId, actor, now);
  if (!found) return NOT_FOUND;
  const { t, state, lesson } = found;
  const title = cleanText(String(input?.title ?? ""), SCHEMA_LIMITS.titleMax);
  if (!title) return invalid("title", `Donnez un titre au schéma (${SCHEMA_LIMITS.titleMax} caractères au plus).`);
  if (input.schemaId) {
    const drawing = state.schemas.find((x) => x.id === input.schemaId && x.studentId === lesson.studentId);
    if (!drawing) return { ok: false, code: "introuvable", error: "Ce schéma est introuvable dans le dossier de l'élève." };
    if (drawing.lessonId) return { ok: false, code: "doublon", error: "Ce schéma est déjà associé à une leçon." };
    Object.assign(drawing, { lessonId, title });
  } else {
    if (!isSchemaTemplateId(input.templateId)) return invalid("templateId", "Choisissez un schéma.");
    if (schemasOf(state, lessonId).some((x) => x.templateId === input.templateId && fromLibrary(x))) {
      return { ok: false, code: "doublon", error: "Ce schéma est déjà associé à cette leçon." };
    }
    state.schemas.unshift({ id: nextId(t, "schema"), studentId: lesson.studentId, lessonId, templateId: input.templateId, title, caption: "", strokes: [], createdAt: now.toISOString(), author: actor.name, source: "bureau" });
  }
  trace(t, lesson, actor, `Schéma « ${title} » associé`, now);
  return { ok: true };
}

/** Takes the schema off the lesson. The library keeps its template and the student file its drawings. */
export function writeUnlinkSchema(slug: string, lessonId: string, schemaId: string, actor: LessonActor, now: Date): ActionResult {
  const found = find(slug, lessonId, actor, now);
  const schema = found && schemasOf(found.state, lessonId).find((x) => x.id === schemaId);
  if (!schema) return { ok: false, code: "introuvable", error: "Ce schéma n'est plus associé à cette leçon." };
  const { t, state, lesson } = found;
  if (state.lessonFiles?.get(lessonId)?.sealed?.schemas.some((x) => x.id === schemaId)) {
    return { ok: false, code: "signe", error: "Ce schéma fait partie du bilan signé : il ne peut plus être retiré." };
  }
  if (fromLibrary(schema)) state.schemas = state.schemas.filter((x) => x !== schema);
  else schema.lessonId = null;
  trace(t, lesson, actor, `Schéma « ${schema.title} » retiré`, now);
  return { ok: true };
}

/** Asks the student, once, to sign from their space. */
export function writeRequestSignature(slug: string, lessonId: string, actor: LessonActor, now: Date): ActionResult {
  const found = find(slug, lessonId, actor, now);
  if (!found) return NOT_FOUND;
  const { t, state, lesson } = found;
  if (!isDone(lesson)) return NOT_DONE;
  if (!lesson.report?.observations) return { ok: false, code: "bilan_vide", error: "Rédigez d'abord le bilan : l'élève signe ce qu'il lit." };
  if (signaturesOf(t, state, lesson).student) return { ok: false, code: "deja_signe", error: "L'élève a déjà signé cette leçon." };
  const file = fileOf(state, lessonId);
  if (file.requested) return { ok: false, code: "deja_demande", error: "La demande a déjà été envoyée à l'élève." };
  file.requested = { at: now.toISOString(), by: actor.name };
  notifyStudent(t, lesson.studentId, "Votre signature est attendue", `Bonjour, le bilan de votre ${label(lesson)} est prêt. Relisez-le et signez-le dans « Suivi pédagogique ».`, now);
  trace(t, lesson, actor, "Signature demandée à l'élève", now);
  return { ok: true };
}

/** One of the two signatures, drawn by the person signed in. The second one publishes. */
export function writeSignLesson(slug: string, lessonId: string, signer: { role: "instructor" | "student"; id: string; name: string }, drawing: unknown, now: Date): ActionResult<{ published: boolean }> {
  const found = find(slug, lessonId, { name: signer.name, ...(signer.role === "instructor" && { instructorId: signer.id }) }, now);
  if (!found || (signer.role === "student" && found.lesson.studentId !== signer.id)) return NOT_FOUND;
  const { t, state, lesson } = found;
  if (!isDone(lesson)) return NOT_DONE;
  if (!lesson.report?.observations) return { ok: false, code: "bilan_vide", error: "Le bilan n'est pas encore rédigé." };
  if (signaturesOf(t, state, lesson)[signer.role]) return { ok: false, code: "deja_signe", error: "Cette leçon est déjà signée." };
  const signature = checkDrawing(drawing);
  if (!signature) return invalid("signature", "Signez dans le cadre avant de valider.");
  const file = fileOf(state, lessonId);
  file.signatures[signer.role] = { name: signer.name, at: now.toISOString(), signature };
  trace(t, lesson, { name: signer.name }, `Bilan signé (${signer.role === "instructor" ? "moniteur" : "élève"})`, now);
  sealLesson(t, state, lesson, now);
  return { ok: true, data: { published: Boolean(file.sealed) } };
}

/** The drawn signatures, for the PDF only. */
export function readDrawnSignatures(slug: string, lessonId: string, now: Date): Record<"instructor" | "student", FieldSignature | null> {
  const { state } = officeContext(slug, now);
  const drawn = state.lessonFiles?.get(lessonId)?.signatures;
  const tablet = state.proofs.get(lessonId);
  return { instructor: drawn?.instructor?.signature ?? tablet?.instructorSignature ?? null, student: drawn?.student?.signature ?? tablet?.studentSignature ?? null };
}

/** Levels given on the tablet during the lesson: 0 to 3, kept as a percentage. */
export function recordTabletSkills(state: OfficeState, lesson: Lesson, levels: ReadonlyArray<{ skillId: string; to: RemcLevel }>): void {
  if (levels.length === 0 || isLocked(state, lesson.id)) return;
  const file = fileOf(state, lesson.id);
  for (const { skillId, to } of levels) {
    const code = remcCodeOf(skillId);
    if (!code) continue;
    const skill = { code, label: remcSkillLabel(skillId), percent: Math.round((to / 3) * 100) };
    file.skills = [...file.skills.filter((s) => s.label !== skill.label), skill];
  }
}
