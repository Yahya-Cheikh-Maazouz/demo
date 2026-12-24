// « Transférer des élèves »: the coming lessons of an absent instructor, given to a replacement.
//
// - Each lesson goes through writeUpdateLesson, the same edit as on the planning: same checks, no
//   lesson created, no hours booked or debited twice, no presence declared.
// - A lesson started, done or signed never moves. The referent stays, unless the change is definitive.
// - The reason of the absence is never received here: nothing can leak it.
//
// Rights are checked by src/lib/api/transfers.ts.

import { dayKey, formatDateLong, formatTime } from "@/lib/format";
import type { AccessLesson, OpenedAccess, TransferInput, TransferLesson, TransferMode, TransferPlan, TransferView } from "@/lib/lesson-transfer";
import { addDays } from "@/lib/paris-time";
import { motifNeeds, motifsLabel, motifsOf } from "@/lib/planning-motifs";
import type { ActionResult, Lesson, User } from "@/lib/types";
import { officeContext } from "./instructor-office";
import { accessesOfTransfer, accessPath, accessState, findAccess, grantAccess, lessonsOfAccess, withdrawAccess } from "./lesson-access";
import { hasSignature } from "./lesson-file";
import { checkLessonDraft, draftOf, writeUpdateLesson } from "./planning-staff";
import { fullName, isActive, logAudit, nextId, tenantState, type TenantState } from "./store";
import { notifyStudent } from "./student-space";

export type TransferRecord = { id: string; requestId: string; at: string; by: string; fromId: string; toIds: string[]; mode: TransferMode; start: string; end: string; lessonIds: string[] };

const MAX_SPAN_DAYS = 366;
/** Shown under the form, latest first. */
const RECENT = 5;

type Failure = { ok: false; code: string; error: string };
const refused = (code: string, error: string): Failure => ({ ok: false, code, error });

const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;
const nameOf = (t: TenantState, instructorId: string) => {
  const instructor = t.staff.instructors.find((i) => i.id === instructorId);
  return instructor ? fullName(instructor) : "Ancien moniteur";
};
const studentName = (t: TenantState, id: string) => {
  const profile = t.students.get(id)?.profile;
  return profile ? fullName(profile) : "Élève";
};

/** The lesson as it would be with this instructor: with its vehicle if it can, else another compatible one. */
function tryWith(slug: string, t: TenantState, lesson: Lesson, instructorId: string, now: Date) {
  const base = { ...draftOf(t, lesson), instructorId };
  const needsVehicle = motifNeeds(motifsOf(lesson)).vehicle;
  let issues: string[] = [];
  for (const vehicle of needsVehicle ? [...new Set([lesson.vehicle?.id ?? "auto", "auto"])] : [null]) {
    const draft = { ...base, vehicle };
    const checked = checkLessonDraft(slug, draft, { lessonId: lesson.id, allowException: false }, now);
    if (!checked.ok) issues = [checked.error];
    else if (!checked.data.blocking) return { ok: true as const, draft: { ...draft, vehicle: checked.data.occurrences[0].vehicleId } };
    else issues = [...new Set(checked.data.issues.filter((i) => i.blocking).map((i) => i.message))];
  }
  return { ok: false as const, issues };
}

/**
 * The lessons concerned and what stands in the way, lesson by lesson. Each one is checked with the
 * previous ones already moved (daily hours, vehicles), then everything is put back.
 */
export function readTransferPlan(slug: string, input: TransferInput, now: Date): ActionResult<TransferPlan> {
  const { t, state } = officeContext(slug, now);
  const known = (id: string) => t.staff.instructors.some((i) => i.id === id);
  if (!known(input.fromId)) return refused("invalide", "Choisissez le moniteur absent.");
  if (!known(input.toId)) return refused("invalide", "Choisissez le remplaçant.");
  if (input.fromId === input.toId) return refused("invalide", "Le remplaçant doit être un autre moniteur.");
  if (!isDay(input.start) || !isDay(input.end) || input.end < input.start) return refused("invalide", "Indiquez une période : la fin suit le début.");
  if (input.end > addDays(input.start, MAX_SPAN_DAYS)) return refused("invalide", "La période fait un an au plus.");

  const inPeriod = t.lessons
    .filter((l) => l.instructor?.id === input.fromId && l.status !== "annule" && dayKey(l.start) >= input.start && dayKey(l.start) <= input.end)
    .sort((a, b) => a.start.localeCompare(b.start));
  const movable = inPeriod.filter((l) => (isActive(l) || l.status === "a_replanifier") && l.start > now.toISOString() && !hasSignature(state, l.id));
  const students = new Map<string, number>();
  for (const l of movable) students.set(l.studentId, (students.get(l.studentId) ?? 0) + 1);

  const undo: Array<() => void> = [];
  const lessons: TransferLesson[] = [];
  try {
    for (const lesson of movable.filter((l) => !input.studentIds || input.studentIds.includes(l.studentId))) {
      const excluded = input.excluded.includes(lesson.id);
      const choice = input.choices[lesson.id];
      const instructorId = choice && known(choice) && choice !== input.fromId ? choice : input.toId;
      const row: TransferLesson = {
        id: lesson.id,
        studentId: lesson.studentId,
        studentName: studentName(t, lesson.studentId),
        start: lesson.start,
        end: lesson.end,
        motifs: motifsLabel(lesson),
        place: lesson.meetingPoint,
        excluded,
        instructorId,
        instructor: nameOf(t, instructorId),
        vehicle: lesson.vehicle?.label ?? null,
        issues: [],
        others: [],
      };
      lessons.push(row);
      if (excluded) continue;
      const tried = tryWith(slug, t, lesson, instructorId, now);
      if (!tried.ok || choice) {
        row.others = t.staff.instructors
          .filter((i) => i.id !== input.fromId && i.id !== input.toId && tryWith(slug, t, lesson, i.id, now).ok)
          .map((i) => ({ id: i.id, name: fullName(i) }));
      }
      if (!tried.ok) {
        row.issues = tried.issues;
        continue;
      }
      const before = { instructor: lesson.instructor, vehicle: lesson.vehicle };
      undo.push(() => Object.assign(lesson, before));
      lesson.instructor = t.staff.instructors.find((i) => i.id === instructorId)!;
      lesson.vehicle = t.staff.vehicles.find((v) => v.id === tried.draft.vehicle) ?? null;
      row.vehicle = lesson.vehicle?.label ?? null;
    }
  } finally {
    for (const back of undo.reverse()) back();
  }
  return {
    ok: true,
    data: {
      students: [...students].map(([id, count]) => ({ id, name: studentName(t, id), lessons: count })).sort((a, b) => a.name.localeCompare(b.name, "fr")),
      lessons,
      kept: inPeriod.length - movable.length,
    },
  };
}

function viewOf(t: TenantState, record: TransferRecord, now: Date): TransferView {
  return {
    id: record.id,
    at: record.at,
    by: record.by,
    from: nameOf(t, record.fromId),
    to: record.toIds.map((id) => nameOf(t, id)).join(", "),
    mode: record.mode,
    start: record.start,
    end: record.end,
    lessons: record.lessonIds.length,
    links: accessesOfTransfer(t, record.id).map((a) => ({
      path: accessPath(a),
      role: a.role,
      name: a.role === "moniteur" ? nameOf(t, a.personId) : studentName(t, a.personId),
      lessons: lessonsOfAccess(t, a).length,
      expiresAt: a.expiresAt,
      state: accessState(t, a, now),
    })),
  };
}

export function readTransfers(slug: string, now: Date): TransferView[] {
  const t = tenantState(slug, now);
  return (t.transfers ?? []).slice(-RECENT).reverse().map((record) => viewOf(t, record, now));
}

/**
 * Applies the list the person confirmed (`confirmed`: its lessons), or nothing. The plan is computed
 * again: a lesson booked, moved or blocked meanwhile refuses the transfer with a reason. The same
 * `requestId` sent twice answers with the first result.
 */
export function writeTransfer(
  slug: string,
  actor: User,
  input: TransferInput,
  confirmation: { requestId: string; confirmed: string[]; mode: TransferMode },
  now: Date,
): ActionResult<TransferView> {
  const t = tenantState(slug, now);
  const already = t.transfers?.find((x) => x.requestId === confirmation.requestId);
  if (already) return { ok: true, data: viewOf(t, already, now) };
  const plan = readTransferPlan(slug, input, now);
  if (!plan.ok) return plan;
  const rows = plan.data.lessons.filter((l) => !l.excluded);
  if (rows.length === 0) return refused("vide", "Aucune leçon à transférer sur cette période.");
  if (rows.length !== confirmation.confirmed.length || rows.some((l) => !confirmation.confirmed.includes(l.id))) {
    return refused("perimetre", "Le planning a changé depuis l'affichage de la liste. Relisez les leçons, puis confirmez.");
  }
  if (rows.some((l) => l.issues.length > 0)) return refused("conflit", "Une séance est en conflit : corrigez-la ou excluez-la.");

  const by = fullName(actor);
  const moved: Lesson[] = [];
  for (const row of rows) {
    const lesson = t.lessons.find((l) => l.id === row.id)!;
    const tried = tryWith(slug, t, lesson, row.instructorId, now);
    const saved = tried.ok ? writeUpdateLesson(slug, actor, lesson.id, tried.draft, { allowException: false }, now) : null;
    // The plan has just checked them in this order. One refused all the same stays where it was: the
    // count of the result says so.
    if (!saved?.ok) continue;
    withdrawAccess(t, lesson.id, "eleve", now);
    moved.push(lesson);
  }

  if (moved.length === 0) return refused("conflit", "Aucune séance n'a pu être transférée. Relisez la liste.");

  const record: TransferRecord = {
    id: nextId(t, "transfert"),
    requestId: confirmation.requestId,
    at: now.toISOString(),
    by,
    fromId: input.fromId,
    toIds: [...new Set(moved.map((l) => l.instructor!.id))],
    mode: confirmation.mode,
    start: input.start,
    end: input.end,
    lessonIds: moved.map((l) => l.id),
  };
  (t.transfers ??= []).push(record);
  const from = nameOf(t, input.fromId);
  for (const personId of record.toIds) {
    grantAccess(t, { transferId: record.id, role: "moniteur", personId, from }, moved.filter((l) => l.instructor?.id === personId));
  }
  for (const studentId of new Set(moved.map((l) => l.studentId))) {
    const own = moved.filter((l) => l.studentId === studentId);
    const access = grantAccess(t, { transferId: record.id, role: "eleve", personId: studentId, from }, own);
    const profile = t.students.get(studentId)?.profile;
    if (profile && record.mode === "definitif" && profile.referentInstructor.id === input.fromId) {
      profile.referentInstructor = t.staff.instructors.find((i) => i.id === input.toId)!;
    }
    notifyStudent(
      t,
      studentId,
      own.length > 1 ? "Changement de moniteur pour vos leçons" : "Changement de moniteur pour votre leçon",
      `Bonjour, un autre moniteur que ${from} assure :\n${own.map((l) => `• ${formatDateLong(l.start).toLowerCase()} à ${formatTime(l.start)}, avec ${fullName(l.instructor!)}`).join("\n")}\nLe jour, l'heure et le lieu ne changent pas.`,
      now,
      { href: accessPath(access), label: own.length > 1 ? "Voir mes leçons" : "Voir ma leçon" },
    );
  }
  const count = `${moved.length} séance${moved.length > 1 ? "s" : ""}`;
  logAudit(t, by, "planning", `Transfert de ${count} : ${from} → ${record.toIds.map((id) => nameOf(t, id)).join(", ")} · du ${formatDateLong(`${input.start}T12:00:00Z`).toLowerCase()} au ${formatDateLong(`${input.end}T12:00:00Z`).toLowerCase()} · ${record.mode === "definitif" ? "changement de référent" : "remplacement temporaire"}`, now);
  return { ok: true, data: viewOf(t, record, now) };
}

/** Opens a personal link for the person signed in. */
export function readAccess(slug: string, token: string, role: "moniteur" | "eleve", personId: string, now: Date): OpenedAccess {
  const t = tenantState(slug, now);
  const access = findAccess(t, token, role, personId);
  if (!access) return { state: "refuse" };
  const state = accessState(t, access, now);
  if (state !== "valide") return { state };
  const lessons = lessonsOfAccess(t, access).map(
    (l): AccessLesson => ({
      id: l.id,
      start: l.start,
      end: l.end,
      motifs: motifsLabel(l),
      place: l.meetingPoint,
      vehicle: l.vehicle?.label ?? null,
      who: role === "moniteur" ? studentName(t, l.studentId) : l.instructor ? fullName(l.instructor) : "En salle",
      started: l.start <= now.toISOString(),
      done: l.status === "effectue",
    }),
  );
  return { state, expiresAt: access.expiresAt, from: access.from, lessons };
}
