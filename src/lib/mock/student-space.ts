// Mock of the backend for the student's messaging, availabilities and skills record (livret).
// Pages go through src/lib/api/eleve.ts, never this file. The starting evaluation lives in
// evaluation.ts (src/lib/api/evaluation.ts).

import { formatDateLong, formatTime } from "@/lib/format";
import { parisTime } from "@/lib/paris-time";
import { reminderLabels, reminderReasons, type JournalEntry, type ReminderChannel, type ReminderReason } from "@/lib/student-reminders";
import type {
  ActionResult,
  Availability,
  Competence,
  CompetenceStatus,
  FieldObservation,
  Livret,
  Mailbox,
  Message,
  MessageParty,
  RemcGrid,
  RemcLevel,
  StudentInternalNote,
} from "@/lib/types";
import {
  computeBalance,
  countsHours,
  findTenantBySlug,
  fullName,
  logAudit,
  nextId,
  studentContext,
  tenantState,
  type StudentRecord,
  type TenantState,
} from "./store";
import { seedReminderHistoryDemo } from "./student-reminder-seed";
import {
  applyPercentEdit,
  derivedGlobalPercent,
  derivedProgress,
  remcGridView,
  remcLevelOf,
  remcSkillIds,
  seedRemcSkills,
  type RemcSkillsRecord,
} from "./remc";
import { cleanText, isValidTime } from "./validators";

// ---------------------------------------------------------------------------
// Messaging

function recipients(t: TenantState, s: StudentRecord): Mailbox["recipients"] {
  return [
    { kind: "moniteur", name: fullName(s.profile.referentInstructor) },
    { kind: "ecole", name: findTenantBySlug(t.slug)?.name ?? "Votre auto-école" },
  ];
}

/** A message from the school in the student's mailbox: the bell shows it until it is read (planning changes). */
export function notifyStudent(t: TenantState, studentId: string, subject: string, body: string, now: Date): void {
  const s = t.students.get(studentId);
  if (!s) return;
  ensureMailbox(t, s, now).push({
    id: nextId(t, "msg"),
    direction: "recu",
    correspondent: recipients(t, s)[1],
    subject,
    body,
    sentAt: now.toISOString(),
    readAt: null,
  });
}

/** Internal staff-to-student inbox message. It stays in Autozen and never sends e-mail or SMS. */
export function writeStaffMessageToStudent(
  tenantSlug: string,
  studentId: string,
  input: { subject: string; body: string },
  now: Date,
): ActionResult<{ message: Message }> {
  const t = tenantState(tenantSlug, now);
  const student = t.students.get(studentId);
  if (!student || student.profile.archived) return { ok: false, code: "introuvable", error: "Cet élève n'est pas disponible." };
  const subject = cleanText(input.subject, 120) ?? "";
  const body = input.body.trim();
  const fieldErrors: Record<string, string> = {};
  if (!subject) fieldErrors.subject = "Indiquez l'objet du message.";
  if (subject.length > 120) fieldErrors.subject = "120 caractères au maximum.";
  if (!body) fieldErrors.body = "Écrivez votre message.";
  if (body.length > 2000) fieldErrors.body = "2 000 caractères au maximum.";
  if (Object.keys(fieldErrors).length) return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };

  const school = findTenantBySlug(tenantSlug);
  const message: Message = {
    id: nextId(t, "msg"),
    direction: "recu",
    correspondent: { kind: "ecole", name: school?.name ?? "Votre auto-école" },
    subject,
    body,
    sentAt: now.toISOString(),
    readAt: null,
  };
  ensureMailbox(t, student, now).push(message);
  return { ok: true, data: { message } };
}

/** Private staff note on the student file. It is deliberately kept out of the student mailbox. */
export function writeInternalStudentNote(
  tenantSlug: string,
  studentId: string,
  author: string,
  input: { body: string },
  now: Date,
): ActionResult<{ note: StudentInternalNote }> {
  const t = tenantState(tenantSlug, now);
  const student = t.students.get(studentId);
  if (!student || student.profile.archived) return { ok: false, code: "introuvable", error: "Cet élève n'est pas disponible." };
  const body = input.body.trim().replace(/\r\n?/g, "\n");
  if (!body || body.length > 2000) {
    return { ok: false, code: "invalide", error: "La note doit contenir de 1 à 2 000 caractères.", fieldErrors: { body: "Écrivez une note de 2 000 caractères maximum." } };
  }
  const note: StudentInternalNote = { id: nextId(t, "note"), body, author, createdAt: now.toISOString() };
  student.internalNotes ??= [];
  student.internalNotes.unshift(note);
  logAudit(t, author, "eleves", `Note interne ajoutée au dossier de ${fullName(student.profile)}`, now);
  return { ok: true, data: { note } };
}

/** A few messages so the mailbox of a demo student is not empty. */
function ensureMailbox(t: TenantState, s: StudentRecord, now: Date): Message[] {
  if (s.messages) return s.messages;
  const [instructor, school] = recipients(t, s);
  const next = t.lessons
    .filter((l) => l.studentId === s.profile.id && l.status === "confirme" && Date.parse(l.start) > now.getTime())
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const at = (days: number, hour: number, minute = 0) =>
    new Date(Math.min(parisTime(now, days, hour, minute).getTime(), now.getTime() - 60_000)).toISOString();
  const message = (m: Omit<Message, "id" | "direction">): Message => ({ id: nextId(t, "msg"), direction: "recu", ...m });

  s.messages = [
    message({
      correspondent: instructor,
      subject: "Rappel de votre prochaine leçon",
      body: next
        ? `Bonjour ${s.profile.firstName}, votre leçon est prévue le ${formatDateLong(next.start).toLowerCase()} à ${formatTime(next.start)}. Pensez à prendre votre livret. À bientôt !`
        : `Bonjour ${s.profile.firstName}, pensez à demander vos prochaines leçons dans votre planning. À bientôt !`,
      sentAt: at(0, 9, 15),
      readAt: null,
    }),
    message({
      correspondent: school,
      subject: "Document validé",
      body: "Votre pièce d'identité a été validée par notre équipe. Merci !",
      sentAt: at(-2, 11, 40),
      readAt: at(-2, 12),
    }),
    message({
      correspondent: school,
      subject: "Votre progression",
      body: "Votre livret a été mis à jour après votre dernière leçon. Retrouvez-le dans « Suivi pédagogique ».",
      sentAt: at(-4, 18, 5),
      readAt: null,
    }),
  ];
  return s.messages;
}

export function readMailbox(userId: string, now: Date): Mailbox {
  const { t, s } = studentContext(userId, now);
  const messages = [...ensureMailbox(t, s, now)].sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  return {
    now: now.toISOString(),
    received: messages.filter((m) => m.direction === "recu"),
    sent: messages.filter((m) => m.direction === "envoye"),
    recipients: recipients(t, s),
  };
}

/** Staff view of the same internal inbox, scoped to this school and student. */
export function readStudentMessages(tenantSlug: string, studentId: string, now: Date): Message[] {
  const t = tenantState(tenantSlug, now);
  const student = t.students.get(studentId);
  if (!student) return [];
  return [...ensureMailbox(t, student, now)].sort((a, b) => b.sentAt.localeCompare(a.sentAt));
}

/** Reminder history belongs to the student file; local demo entries are visibly marked as simulations. */
export function readStudentReminderHistory(tenantSlug: string, studentId: string, now: Date): JournalEntry[] {
  const tenant = tenantState(tenantSlug, now);
  seedReminderHistoryDemo(tenant, now);
  const student = tenant.students.get(studentId);
  if (!student) return [];
  return [...(student.journal ?? [])]
    .filter((entry) => entry.category === "Relance")
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Records a manually prepared reminder; it does not claim that the selected channel delivered it. */
export function writeManualReminder(
  tenantSlug: string,
  studentId: string,
  author: string,
  input: { reason: ReminderReason; channel: ReminderChannel; message: string; comment?: string },
  now: Date,
): ActionResult<{ entry: JournalEntry }> {
  const t = tenantState(tenantSlug, now);
  const student = t.students.get(studentId);
  if (!student || student.profile.archived) return { ok: false, code: "introuvable", error: "Cet élève n'est pas disponible." };

  const fieldErrors: Record<string, string> = {};
  if (!reminderReasons.includes(input.reason)) fieldErrors.reason = "Choisissez un motif de relance.";
  if (input.channel !== "E-mail" && input.channel !== "SMS") fieldErrors.channel = "Choisissez un canal disponible.";
  if (input.channel === "E-mail" && !student.profile.email) fieldErrors.channel = "Aucune adresse e-mail n'est enregistrée pour cet élève.";
  if (input.channel === "SMS" && !student.profile.phone) fieldErrors.channel = "Aucun numéro de téléphone n'est enregistré pour cet élève.";
  const message = input.message.trim();
  const comment = input.comment?.trim() ?? "";
  if (!message) fieldErrors.message = "Le message de relance est obligatoire.";
  if (message.length > 2000) fieldErrors.message = "Le message est limité à 2 000 caractères.";
  if (comment.length > 500) fieldErrors.comment = "Le commentaire est limité à 500 caractères.";
  if (Object.keys(fieldErrors).length) return { ok: false, code: "invalide", error: "Vérifiez les champs de la relance.", fieldErrors };

  const entry: JournalEntry = {
    id: nextId(t, "relance"),
    date: now.toISOString(),
    category: "Relance",
    reason: input.reason,
    origin: "manuelle",
    label: reminderLabels[input.reason],
    channel: input.channel,
    author,
    result: "Préparée · transmission manuelle non confirmée",
    message,
    ...(comment ? { comment } : {}),
  };
  student.journal ??= [];
  student.journal.unshift(entry);
  logAudit(t, author, "eleves", `Relance préparée pour ${fullName(student.profile)} · ${entry.label} · ${entry.channel}`, now);
  return { ok: true, data: { entry } };
}

export function readUnreadCount(userId: string, now: Date): number {
  const { t, s } = studentContext(userId, now);
  return ensureMailbox(t, s, now).filter((m) => m.direction === "recu" && !m.readAt).length;
}

/** Subject 1–120 characters, message 1–2000 (code "invalide" with fieldErrors). */
export function writeSendMessage(
  userId: string,
  input: { to: MessageParty; subject: string; body: string },
  now: Date,
): ActionResult<{ message: Message }> {
  const { t, s } = studentContext(userId, now);
  const correspondent = recipients(t, s).find((r) => r.kind === input.to);
  const subject = cleanText(input.subject, 120);
  const body = input.body.trim();
  const fieldErrors: Record<string, string> = {};
  if (!correspondent) fieldErrors.to = "Choisissez le destinataire.";
  if (!subject) fieldErrors.subject = input.subject.trim() ? "120 caractères au maximum." : "Indiquez l'objet du message.";
  if (!body) fieldErrors.body = "Écrivez votre message.";
  else if (body.length > 2000) fieldErrors.body = "2 000 caractères au maximum.";
  if (!correspondent || !subject || Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  }
  const message: Message = {
    id: nextId(t, "msg"),
    direction: "envoye",
    correspondent,
    subject,
    body,
    sentAt: now.toISOString(),
    readAt: null,
  };
  ensureMailbox(t, s, now).push(message);
  return { ok: true, data: { message } };
}

export function writeMarkMessageRead(userId: string, messageId: string, now: Date): ActionResult {
  const { t, s } = studentContext(userId, now);
  const message = ensureMailbox(t, s, now).find((m) => m.id === messageId && m.direction === "recu");
  if (!message) return { ok: false, code: "introuvable", error: "Ce message est introuvable." };
  message.readAt ??= now.toISOString();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Availabilities

const DAYS: Availability["day"][] = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

/** Replaces the student's weekly availabilities (indicative: the agency plans with them). */
export function writeAvailabilities(userId: string, availabilities: Availability[], now: Date): ActionResult<{ availabilities: Availability[] }> {
  const { s } = studentContext(userId, now);
  const valid =
    availabilities.length <= 18 &&
    availabilities.every((a) => DAYS.includes(a.day) && isValidTime(a.from) && isValidTime(a.to) && a.from < a.to) &&
    new Set(availabilities.map((a) => `${a.day}-${a.from}`)).size === availabilities.length;
  if (!valid) return { ok: false, code: "invalide", error: "Ces disponibilités ne sont pas valides." };
  const sorted = [...availabilities].sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.from.localeCompare(b.from));
  s.profile = { ...s.profile, availabilities: sorted };
  return { ok: true, data: { availabilities: sorted } };
}

// ---------------------------------------------------------------------------
// Skills record (livret REMC), filled in by the instructors

const COMPETENCES: Array<Pick<Competence, "code" | "label" | "description" | "nextGoal">> = [
  {
    code: "C1",
    label: "Maîtriser le véhicule",
    description: "Installation, commandes, trajectoire et précision.",
    nextGoal: "Fluidifier les contrôles avant de démarrer.",
  },
  {
    code: "C2",
    label: "Appréhender la route",
    description: "Signalisation, allure et adaptation aux situations.",
    nextGoal: "Anticiper plus tôt les changements d'allure.",
  },
  {
    code: "C3",
    label: "Partager la route",
    description: "Communication et comportement avec tous les usagers.",
    nextGoal: "Renforcer les contrôles dans les intersections.",
  },
  {
    code: "C4",
    label: "Pratiquer en autonomie",
    description: "Analyse des risques et décisions sans assistance.",
    nextGoal: "Gagner en autonomie sur un parcours complet.",
  },
];

/** Progress of the scripted students; the others get a level that follows their driving hours. */
const PROGRESS: Record<string, [number, number, number, number]> = {
  "u-jules": [78, 64, 58, 46],
  "u-ines": [70, 55, 40, 30],
};

function statusOf(progress: number): CompetenceStatus {
  if (progress >= 75) return "acquis";
  if (progress >= 50) return "en_progression";
  return progress > 0 ? "a_renforcer" : "non_aborde";
}

function headlineOf(progress: number): string {
  if (progress >= 75) return "Vous approchez du niveau de l'examen";
  if (progress >= 50) return "Votre conduite devient plus autonome";
  if (progress > 0) return "Les bases se mettent en place";
  return "Votre formation commence";
}

/** The livret record with its REMC grid and observations always present. */
export type LivretRecord = NonNullable<StudentRecord["livret"]> & { skills: RemcSkillsRecord; observations: FieldObservation[] };

function ensureLivret(t: TenantState, s: StudentRecord, now: Date): LivretRecord {
  if (!s.livret) {
    const drivingHours = computeBalance(t, s.profile.id, now).consumedHours;
    const ramp = (start: number) => Math.max(0, Math.min(90, Math.round(start + drivingHours * 3.5)));
    const lastDone = t.lessons
      .filter((l) => l.studentId === s.profile.id && l.status === "effectue")
      .sort((a, b) => b.start.localeCompare(a.start))[0];
    s.livret = {
      progress: PROGRESS[s.profile.id] ?? [ramp(10), ramp(0), ramp(-10), ramp(-20)],
      feedback: lastDone
        ? [
            {
              text: "Bonne progression sur l'observation et l'anticipation. Continuez à verbaliser vos contrôles.",
              author: lastDone.instructor ? fullName(lastDone.instructor) : "",
              at: lastDone.end,
            },
          ]
        : [],
    };
  }
  const livret = s.livret;
  // The REMC sub-competency grid is the source of truth (remc.ts): seeded once from the C1–C4 %
  // (or the demo's hand-written grid), then the % follow it.
  livret.skills ??= seedRemcSkills(s.profile.id, s.profile.gearbox, livret.progress, livret.feedback[0]);
  livret.observations ??= [];
  livret.progress = derivedProgress(livret.skills, s.profile.gearbox);
  return livret as LivretRecord;
}

/**
 * « Heures de conduite réalisées » (M3): the completed driving lessons and mock exams, the figure
 * of the tablet, the Bureau and the staff « Suivi terrain ». Never the balance's consumed hours,
 * which also count the charged absences and late cancellations.
 */
export function doneDrivingHours(t: TenantState, studentId: string): number {
  return t.lessons
    .filter((l) => l.studentId === studentId && l.status === "effectue" && countsHours(l))
    .reduce((sum, l) => sum + l.durationHours, 0);
}

function livretView(t: TenantState, s: StudentRecord, now: Date): Livret {
  const { progress, feedback, skills, observations } = ensureLivret(t, s, now);
  const competences = COMPETENCES.map((c, i) => ({ ...c, progress: progress[i], status: statusOf(progress[i]) }));
  // « Progression globale REMC (cumulée) », the same figure as the instructor's tablet.
  const overallProgress = derivedGlobalPercent(skills, s.profile.gearbox);
  // The retours after lessons: the comments, and the field observations marked visible to the student.
  const visible = observations.filter((o) => o.visibleToStudent && o.text).map((o) => ({ text: o.text, author: o.author, at: o.date }));
  const retours = [...feedback, ...visible].sort((a, b) => b.at.localeCompare(a.at));
  const latest = retours[0];
  return {
    overallProgress,
    headline: headlineOf(overallProgress),
    drivingHours: doneDrivingHours(t, s.profile.id),
    competences,
    instructorNote: latest ? { text: latest.text, author: latest.author, updatedAt: latest.at } : null,
    feedback: retours,
  };
}

export function readLivret(userId: string, now: Date): Livret {
  const { t, s } = studentContext(userId, now);
  return livretView(t, s, now);
}

/** Livret of any student of the school (instructor and parent spaces check the link first). */
export function readLivretFor(tenantSlug: string, studentId: string, now: Date): Livret | null {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  return s ? livretView(t, s, now) : null;
}

/**
 * An instructor updates the 4 competences (0–100, whole numbers) and may add a comment after a
 * lesson. Code "invalide" for out-of-range values or a comment over 1000 characters.
 */
export function writeLivretUpdate(
  tenantSlug: string,
  studentId: string,
  author: string,
  input: { progress: number[]; note: string | null },
  now: Date,
): ActionResult<{ livret: Livret }> {
  const t = tenantState(tenantSlug, now);
  const s = t.students.get(studentId);
  if (!s) return { ok: false, code: "introuvable", error: "Élève introuvable." };
  const valid = input.progress.length === 4 && input.progress.every((p) => Number.isInteger(p) && p >= 0 && p <= 100);
  const note = input.note?.trim() || null;
  if (!valid || (note && note.length > 1000)) {
    return { ok: false, code: "invalide", error: "Les niveaux vont de 0 à 100 % et le commentaire fait 1 000 caractères au plus." };
  }
  const livret = ensureLivret(t, s, now);
  // The former % editor: a changed % is spread over the competence's sub-competencies (remc.ts).
  applyPercentEdit(livret.skills, s.profile.gearbox, input.progress, author, now.toISOString());
  livret.progress = derivedProgress(livret.skills, s.profile.gearbox);
  if (note) livret.feedback.unshift({ text: note, author, at: now.toISOString() });
  return { ok: true, data: { livret: livretView(t, s, now) } };
}

// ---------------------------------------------------------------------------
// REMC sub-competency grid and field observations (instructor « Bureau » / « Terrain »,
// instructor-office.ts and instructor-sync.ts). The livret above is derived from them.

/** The student's livret record (seeded on first access): REMC levels, observations, comments. */
export function livretRecordOf(t: TenantState, s: StudentRecord, now: Date): LivretRecord {
  return ensureLivret(t, s, now);
}

/** The student's REMC grid (C1 to C4 with their sub-competencies, derived %). */
export function readRemcGrid(t: TenantState, s: StudentRecord, now: Date): RemcGrid {
  return remcGridView(ensureLivret(t, s, now).skills, s.profile.gearbox);
}

/**
 * Applies REMC level changes. A change whose `baseline` differs from the stored level (changed
 * meanwhile by someone else) is not applied unless `force` (the office accepted the tablet's
 * version): it is returned in `skipped`. Unknown sub-competencies (not in the student's grid) are
 * returned in `unknown`. The livret's % follow at once.
 */
export function writeRemcChanges(
  t: TenantState,
  s: StudentRecord,
  author: string,
  changes: ReadonlyArray<{ skillId: string; level: RemcLevel; baseline: RemcLevel }>,
  at: string,
  now: Date,
  options: { force?: boolean } = {},
): {
  applied: Array<{ skillId: string; from: RemcLevel; to: RemcLevel }>;
  skipped: Array<{ skillId: string; current: RemcLevel; wanted: RemcLevel }>;
  unknown: string[];
} {
  const livret = ensureLivret(t, s, now);
  const ids = remcSkillIds(s.profile.gearbox);
  const applied: Array<{ skillId: string; from: RemcLevel; to: RemcLevel }> = [];
  const skipped: Array<{ skillId: string; current: RemcLevel; wanted: RemcLevel }> = [];
  const unknown: string[] = [];
  for (const change of changes) {
    if (!ids.has(change.skillId)) {
      unknown.push(change.skillId);
      continue;
    }
    const current = remcLevelOf(livret.skills, change.skillId);
    if (current === change.level) continue;
    if (current !== change.baseline && !options.force) {
      skipped.push({ skillId: change.skillId, current, wanted: change.level });
      continue;
    }
    livret.skills[change.skillId] = { level: change.level, updatedAt: at, updatedBy: author };
    applied.push({ skillId: change.skillId, from: current, to: change.level });
  }
  livret.progress = derivedProgress(livret.skills, s.profile.gearbox);
  return { applied, skipped, unknown };
}

/** Adds a field observation (newest first). */
export function writeObservation(t: TenantState, s: StudentRecord, observation: FieldObservation, now: Date): FieldObservation {
  const livret = ensureLivret(t, s, now);
  livret.observations.push(observation);
  livret.observations.sort((a, b) => b.date.localeCompare(a.date));
  return observation;
}
