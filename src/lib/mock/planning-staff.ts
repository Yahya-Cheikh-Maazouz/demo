// Staff planning mutations (gérant / assistante, spec of 2 Dec 2026) in the mock of the backend:
// the « Nouveau RDV / Modifier le rendez-vous » form (check, create a single appointment or a
// weekly series, edit, replace the instructor, replan), drag-and-drop, cancellation with a motif,
// deletion of a mistake, presence (« Effectué · signé », « Absent », « Corriger : présent »), the
// SMS reminder text and the .ics export. Rights are checked by src/lib/api/gestion.ts.
//
// Every write goes through the same rules engine as the student requests (store.resourceIssues):
// overlaps, unavailability rules, the daily driving cap; plus, for the staff, the instructor's
// qualification and the financial alert (blocking for a driving motif unless the exception is
// granted). The real API runs the checks and the inserts in one transaction.

import { buildIcs } from "@/features/planning/reservations/ics";
import { lessonPreference } from "@/lib/availability";
import { dayKey, formatCurrency, formatDate, formatDateLong, formatDuration, formatTime } from "@/lib/format";
import { addDays, mondayOf, parisDateTime } from "@/lib/paris-time";
import { EXAM_BLOCKED, examBlockersOf } from "@/lib/student-dossier";
import {
  DRAFT_DURATIONS,
  IN_ROOM_LABEL,
  ABSENCE_REASON_MAX,
  absenceOf,
  instructorLabel,
  MOTIF_LABELS,
  motifNeeds,
  motifsLabel,
  motifsOf,
  orderMotifs,
  PLANNING_MOTIFS,
  STAFF_CANCEL_REASON_LABELS,
  STAFF_CANCEL_REASONS,
  STAFF_STATUS_LABELS,
} from "@/lib/planning-motifs";
import type {
  AdminTopic,
  BalancePill,
  DraftOccurrence,
  Instructor,
  Lesson,
  LessonDraft,
  LessonDraftCheck,
  LessonHistoryEntry,
  LessonIcsFile,
  LessonSmsReminder,
  LessonType,
  PlanningIssue,
  PlanningResult,
  SavedLessons,
  StaffCancelReason,
  User,
  Vehicle,
} from "@/lib/types";
import { trainingSuspension } from "./guardian";
import {
  amountDueOf,
  applyMove,
  balancePillOf,
  computeBalance,
  creditLimits,
  countsHours,
  findTenantBySlug,
  fullName,
  isActive,
  licenceCategoryOf,
  logAudit,
  newLesson,
  agencyReservation,
  nextId,
  occupies,
  officeMeetingPoint,
  overlaps,
  resourceIssues,
  tenantState,
  vehicleCategoryOf,
  withHourBalanceChange,
  type StudentRecord,
  type TenantState,
} from "./store";
import { planningPlaces } from "./planning-board";
import { cleanText } from "./validators";
import { vehicleUnavailable } from "./unavailability";
import { notifyStudent } from "./student-space";

const HOUR_MS = 3_600_000;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const START_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const SERIES_MAX_WEEKS = 12;
const CANCEL_COMMENT_MAX = 300;

type Failure = { ok: false; code: string; error: string; fieldErrors?: Record<string, string>; issues?: PlanningIssue[] };

const isRealDay = (value: unknown): value is string => typeof value === "string" && DAY_KEY.test(value) && addDays(value, 0) === value;
const longDay = (iso: string) => formatDateLong(iso).toLowerCase();
/** « mardi 1 décembre à 08:00 ». */
const when = (iso: string) => `${longDay(iso)} à ${formatTime(iso)}`;

function history(lesson: Lesson, entry: LessonHistoryEntry) {
  (lesson.history ??= []).push(entry);
}

// ---------------------------------------------------------------------------
// Draft validation and resolution

type Resolved = {
  student: StudentRecord | null;
  motifs: LessonType[];
  adminTopic: AdminTopic | null;
  needs: ReturnType<typeof motifNeeds>;
  durationMinutes: number;
  instructor: Instructor | null;
  office: string;
  licence: string;
  gearbox: Vehicle["gearbox"];
  meetingPoint: string;
  vehicle: LessonDraft["vehicle"];
  occurrences: Array<{ date: string; start: number; end: number }>;
};

/**
 * Checks the form's fields (code "invalide" with fieldErrors keyed by LessonDraft's names) and
 * resolves the defaults: the referent instructor, the student's office, agency and category.
 */
function resolveDraft(
  t: TenantState,
  draft: LessonDraft,
  options: { requireStudent: boolean; lesson?: Lesson },
): { ok: true; r: Resolved } | Failure {
  const fieldErrors: Record<string, string> = {};
  const lesson = options.lesson;
  const studentId = lesson ? lesson.studentId : draft?.studentId || null;
  const student = studentId ? (t.students.get(studentId) ?? null) : null;
  if (studentId && (!student || (!lesson && student.profile.archived))) fieldErrors.studentId = "Choisissez un élève actif de la liste.";
  if (!studentId && options.requireStudent) fieldErrors.studentId = "Choisissez un élève.";

  // Principal first whatever the click order (Code then Conduite is a driving lesson): `type`
  // is what the student, parent and instructor spaces read.
  const motifs = orderMotifs([...new Set(Array.isArray(draft?.motifs) ? draft.motifs : [])].filter((m): m is LessonType => PLANNING_MOTIFS.includes(m)));
  if (motifs.length === 0) fieldErrors.motifs = "Choisissez au moins un motif.";
  const needs = motifNeeds(motifs);
  const adminTopic = motifs.includes("administration") ? (draft.adminTopic === "accueil" ? "accueil" : "reglement") : null;

  if (!isRealDay(draft?.date)) fieldErrors.date = "Indiquez la date.";
  const time = typeof draft?.startTime === "string" ? START_TIME.exec(draft.startTime) : null;
  if (!time || Number(time[2]) % 15 !== 0) fieldErrors.startTime = "Choisissez une heure de début (par quart d'heure).";
  const durationMinutes = Number(draft?.durationMinutes);
  if (!DRAFT_DURATIONS.includes(durationMinutes)) fieldErrors.durationMinutes = "Choisissez une durée de la liste.";

  // Instructor: the one chosen, else the student's referent; none for code alone (« En Salle »).
  let instructor: Instructor | null = null;
  if (needs.instructor) {
    const wanted = draft?.instructorId || null;
    if (wanted) {
      instructor = t.staff.instructors.find((i) => i.id === wanted) ?? null;
      if (!instructor) fieldErrors.instructorId = "Choisissez un moniteur de la liste.";
    } else {
      const referent = student?.profile.referentInstructor;
      instructor = referent ? (t.staff.instructors.find((i) => i.id === referent.id) ?? null) : null;
      if (!instructor && options.requireStudent && student) fieldErrors.instructorId = "Cet élève n'a pas de moniteur attitré : choisissez un moniteur.";
    }
  }

  const offices = t.settings.offices;
  const office = draft?.office || lesson?.office || student?.profile.office || offices[0] || "";
  if (draft?.office && !offices.includes(draft.office)) fieldErrors.office = "Choisissez une agence de la liste.";
  const licence = draft?.licence || lesson?.licence || (student ? licenceCategoryOf(student.profile) : "B");
  if (!/^[A-Z][A-Z0-9]{0,3}$/.test(licence)) fieldErrors.licence = "Choisissez une catégorie de permis de la liste.";
  // A gearbox chosen in the form wins; otherwise the category decides first (B78 = automatic
  // gearbox, whatever the student's usual one), then the student's gearbox.
  const gearbox: Vehicle["gearbox"] =
    draft?.gearbox === "manuelle" || draft?.gearbox === "automatique"
      ? draft.gearbox
      : licence === "B78"
        ? "automatique"
        : (student?.profile.gearbox ?? "manuelle");

  const places = planningPlaces(t);
  const defaultPlace = offices.includes(office) ? officeMeetingPoint(t, office) : (places[0]?.label ?? t.staff.agency);
  const meetingPoint = draft?.meetingPoint?.trim() || defaultPlace;
  if (draft?.meetingPoint && !places.some((p) => p.label === meetingPoint) && meetingPoint !== lesson?.meetingPoint) {
    fieldErrors.meetingPoint = "Choisissez un lieu de rendez-vous de la liste.";
  }

  const vehicle = needs.vehicle ? (draft?.vehicle ?? "auto") : null;
  if (typeof vehicle === "string" && vehicle !== "attitre" && vehicle !== "auto" && !t.staff.vehicles.some((v) => v.id === vehicle)) {
    fieldErrors.vehicle = "Choisissez un véhicule de la liste.";
  }

  // Occurrences: the date, or the weekly series (weeks of `date`, days before it skipped).
  const days: string[] = [];
  if (isRealDay(draft?.date)) {
    const series = !lesson && draft.series ? draft.series : null;
    if (series) {
      const weekdays = [...new Set(Array.isArray(series.weekdays) ? series.weekdays : [])].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort();
      const weeks = Number(series.weeks);
      if (weekdays.length === 0) fieldErrors.series = "Choisissez au moins un jour de la semaine.";
      else if (!Number.isInteger(weeks) || weeks < 1 || weeks > SERIES_MAX_WEEKS) fieldErrors.series = `Choisissez une durée de 1 à ${SERIES_MAX_WEEKS} semaines.`;
      else {
        const monday = mondayOf(draft.date);
        for (let w = 0; w < weeks; w++) for (const d of weekdays) {
          const day = addDays(monday, 7 * w + d - 1);
          if (day >= draft.date) days.push(day);
        }
        if (days.length === 0) fieldErrors.series = "Aucune séance ne tombe après la date choisie.";
      }
    } else days.push(draft.date);
  }

  if (Object.keys(fieldErrors).length > 0 || !time) return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };
  const hour = Number(time[1]);
  const minute = Number(time[2]);
  const occurrences = days.map((date) => {
    const start = parisDateTime(date, hour, minute).getTime();
    return { date, start, end: start + durationMinutes * 60_000 };
  });
  return {
    ok: true,
    r: { student, motifs, adminTopic, needs, durationMinutes, instructor, office, licence, gearbox, meetingPoint, vehicle, occurrences },
  };
}

/** The vehicle a lesson takes, and the qualification finding when it does not suit the category. */
function pickVehicle(
  t: TenantState,
  r: Resolved,
  occurrence: { start: number; end: number },
  taken: Set<string>,
  ignoreLessonId?: string,
): { vehicle: Vehicle | null; issue: PlanningIssue | null } {
  if (!r.needs.vehicle) return { vehicle: null, issue: null };
  const compatible = (v: Vehicle) => v.gearbox === r.gearbox && (vehicleCategoryOf(v) === r.licence || r.licence === "B");
  const free = (v: Vehicle) =>
    !taken.has(v.id) &&
    !t.lessons.some((l) => l.id !== ignoreLessonId && occupies(l) && l.vehicle?.id === v.id && overlaps(l, occurrence.start, occurrence.end)) &&
    !vehicleUnavailable(t, v.id, occurrence.start, occurrence.end);
  const unsuitable = (v: Vehicle): PlanningIssue => ({
    kind: "qualification",
    blocking: true,
    message: `Le véhicule ${v.label} (${vehicleCategoryOf(v)}, boîte ${v.gearbox}) ne convient pas à la catégorie ${r.licence} en boîte ${r.gearbox}.`,
    resource: { kind: "vehicule", id: v.id },
    resolution: "vehicule",
  });
  const assigned = r.instructor?.vehicleId ? (t.staff.vehicles.find((v) => v.id === r.instructor?.vehicleId) ?? null) : null;

  if (r.vehicle === "attitre") {
    if (!assigned) {
      return {
        vehicle: null,
        issue: {
          kind: "qualification",
          blocking: true,
          message: r.instructor ? `${fullName(r.instructor)} n'a pas de véhicule attitré.` : "Choisissez d'abord un moniteur.",
          resource: r.instructor ? { kind: "moniteur", id: r.instructor.id } : undefined,
          resolution: "vehicule",
        },
      };
    }
    return { vehicle: assigned, issue: compatible(assigned) ? null : unsuitable(assigned) };
  }
  if (r.vehicle && r.vehicle !== "auto") {
    const chosen = t.staff.vehicles.find((v) => v.id === r.vehicle) ?? null;
    return { vehicle: chosen, issue: chosen && !compatible(chosen) ? unsuitable(chosen) : null };
  }
  const candidates = t.staff.vehicles.filter(compatible);
  const vehicle =
    (assigned && compatible(assigned) && free(assigned) ? assigned : null) ?? candidates.find(free) ?? candidates[0] ?? null;
  if (vehicle) return { vehicle, issue: null };
  return {
    vehicle: null,
    issue: {
      kind: "qualification",
      blocking: true,
      message: `Aucun véhicule de l'auto-école ne convient à la catégorie ${r.licence} (boîte ${r.gearbox}).`,
      resolution: "vehicule",
    },
  };
}

/**
 * Hours a lesson holds in the student's reservations, by the rule of computeBalance: an active
 * lesson that counts hours and has not started yet.
 */
function reservedHoursOf(lesson: Lesson, now: Date): number {
  return isActive(lesson) && countsHours(lesson) && Date.parse(lesson.start) > now.getTime() ? lesson.durationHours : 0;
}

/**
 * Financial findings of the draft (student known), P9 / V-1. What the draft changes is measured
 * against the balance (afterReservationsHours, from the API): `delta` = hours it would reserve
 * minus the hours the edited lesson already reserves, same rule as computeBalance. Only a draft
 * that books more driving hours (`delta` > 0) can be blocked, by hours not covered while the school's
 * rules limit the student to their credit (creditLimits, as online), unless the exception applies.
 * Everything else is a warning: an overdue instalment while the credit covers the draft, a school
 * « sans blocage », an edit or a move that adds no hours. `alert`: something would block without the
 * exception (the form then offers « Autoriser la réservation malgré une alerte financière »).
 */
function financialIssues(
  t: TenantState,
  r: Resolved,
  now: Date,
  options: { exception: boolean; lesson?: Lesson },
): { issues: PlanningIssue[]; alert: boolean } {
  if (!r.student) return { issues: [], alert: false };
  const s = r.student;
  const issues: PlanningIssue[] = [];
  let alert = false;
  const balance = computeBalance(t, s.profile.id, now);
  const own = options.lesson ? reservedHoursOf(options.lesson, now) : 0;
  const added = r.needs.countsHours
    ? r.occurrences.filter((o) => o.start > now.getTime()).length * (r.durationMinutes / 60)
    : 0;
  const delta = added - own;
  const booksMore = r.needs.driving && delta > 0;

  const due = amountDueOf(s, now);
  if (due.amount > 0) {
    issues.push({
      kind: "financiere",
      blocking: false,
      message: `Échéance en retard : ${formatCurrency(due.amount, { round: true })} à payer${due.oldestDueAt ? ` (échéance du ${formatDate(due.oldestDueAt)})` : ""}.`,
      resource: { kind: "eleve", id: s.profile.id },
      resolution: "encaisser",
    });
  }
  const after = balance.afterReservationsHours - delta;
  if (booksMore && after < 0) {
    // The draft makes the uncovered hours worse.
    alert = creditLimits(t, s, balance);
    issues.push({
      kind: "financiere",
      blocking: alert && !options.exception,
      message: `Heures non couvertes : le solde de l'élève passerait à ${formatDuration(after)}.`,
      resource: { kind: "eleve", id: s.profile.id },
      resolution: "exception",
    });
  } else if (after < 0) {
    // Already uncovered, and the draft adds nothing to it (code, an edit, a move): a warning.
    issues.push({
      kind: "financiere",
      blocking: false,
      message: `Heures non couvertes : ${formatDuration(-after)} à couvrir sur le solde de l'élève.`,
      resource: { kind: "eleve", id: s.profile.id },
      resolution: "exception",
    });
  }
  return { issues, alert };
}

/** The box ticked by someone who may, in a school that allows it (« Autoriser le déblocage manuel par le gérant »). */
const exceptionGranted = (t: TenantState, draft: LessonDraft, options: { allowException: boolean }): boolean =>
  Boolean(draft.financialException) && options.allowException && t.settings.rules.paymentControl.allowManualUnblock;

type Checked = {
  r: Resolved;
  occurrences: Array<DraftOccurrence & { startMs: number; endMs: number; vehicle: Vehicle | null }>;
  issues: PlanningIssue[];
  blocking: boolean;
  financialAlert: boolean;
  balance: BalancePill | null;
};

/** Runs every check on a resolved draft (nothing is written). */
function runChecks(
  t: TenantState,
  r: Resolved,
  now: Date,
  options: { exception: boolean; lesson?: Lesson },
): Checked {
  const lesson = options.lesson;
  const series = r.occurrences.length > 1;
  const pending: NonNullable<Parameters<typeof resourceIssues>[1]["pending"]> = [];
  const occurrences: Checked["occurrences"] = [];
  const all: PlanningIssue[] = [];

  for (const o of r.occurrences) {
    const issues: PlanningIssue[] = [];
    const startIso = new Date(o.start).toISOString();
    const unchangedStart = lesson && lesson.start === startIso;
    if (o.start <= now.getTime() && !unchangedStart) {
      issues.push({ kind: "conflit", blocking: true, message: `Le créneau du ${when(startIso)} est déjà passé.`, resolution: "horaire" });
    }
    const taken = new Set(pending.filter((p) => p.start < o.end && p.end > o.start && p.vehicleId).map((p) => p.vehicleId as string));
    const { vehicle, issue } = pickVehicle(t, r, o, taken, lesson?.id);
    if (issue) issues.push(issue);
    if (r.instructor && r.needs.vehicle && !(r.instructor.categories ?? ["B", "B78"]).includes(r.licence)) {
      issues.push({
        kind: "qualification",
        blocking: true,
        message: `${fullName(r.instructor)} n'est pas habilité pour la catégorie ${r.licence}.`,
        resource: { kind: "moniteur", id: r.instructor.id },
        resolution: "moniteur",
      });
    }
    issues.push(
      ...resourceIssues(t, {
        start: o.start,
        end: o.end,
        instructorId: r.instructor?.id ?? null,
        vehicleId: vehicle?.id ?? null,
        studentId: r.student?.profile.id ?? null,
        ignoreLessonId: lesson?.id,
        office: r.office,
        meetingPoint: r.meetingPoint,
        licence: r.licence,
        driving: r.needs.driving,
        pending,
      }),
    );
    if (r.student) {
      const suspended = trainingSuspension(r.student);
      if (suspended) issues.push({ kind: "conflit", blocking: true, message: suspended.error, resource: { kind: "eleve", id: r.student.profile.id } });
    }
    const tagged = series ? issues.map((i) => ({ ...i, occurrence: o.date })) : issues;
    occurrences.push({
      date: o.date,
      start: startIso,
      end: new Date(o.end).toISOString(),
      instructorId: r.instructor?.id ?? null,
      vehicleId: vehicle?.id ?? null,
      issues: tagged,
      preference: r.student && r.needs.driving ? lessonPreference(r.student.profile.availabilities, o.date, startIso, r.durationMinutes) : null,
      startMs: o.start,
      endMs: o.end,
      vehicle,
    });
    all.push(...tagged);
    pending.push({ start: o.start, end: o.end, instructorId: r.instructor?.id ?? null, vehicleId: vehicle?.id ?? null, driving: r.needs.driving });
  }

  const financial = financialIssues(t, r, now, options);
  // Series: one line per distinct finding.
  const seen = new Set<string>();
  const issues = [...all, ...financial.issues]
    .filter((i) => {
      const key = `${i.occurrence ?? ""}|${i.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Number(b.blocking) - Number(a.blocking));
  return {
    r,
    occurrences,
    issues,
    blocking: issues.some((i) => i.blocking),
    financialAlert: financial.alert,
    balance: r.student ? balancePillOf(t, r.student, now) : null,
  };
}

function checkView(t: TenantState, c: Checked): LessonDraftCheck {
  return {
    occurrences: c.occurrences.map(({ date, start, end, instructorId, vehicleId, issues, preference }) => ({ date, start, end, instructorId, vehicleId, issues, preference })),
    issues: c.issues,
    blocking: c.blocking,
    financialAlert: c.financialAlert,
    exceptionAllowed: t.settings.rules.paymentControl.allowManualUnblock,
    balance: c.balance,
    resolved: {
      motifs: c.r.motifs,
      instructorId: c.r.instructor?.id ?? null,
      vehicleId: c.occurrences[0]?.vehicleId ?? null,
      meetingPoint: c.r.meetingPoint,
      office: c.r.office,
      licence: c.r.licence,
      durationMinutes: c.r.durationMinutes,
    },
  };
}

/** The refusal of a blocked draft: code of the first blocking finding, its message (and how many more). */
function blockedFailure(c: Checked): Failure {
  const blocking = c.issues.filter((i) => i.blocking);
  const first = blocking[0];
  const more = blocking.length > 1 ? ` (${blocking.length - 1} autre${blocking.length > 2 ? "s" : ""} point${blocking.length > 2 ? "s" : ""} bloquant${blocking.length > 2 ? "s" : ""})` : "";
  const prefix = first.occurrence ? `${formatDateLong(parisDateTime(first.occurrence, 12).toISOString())} : ` : "";
  return { ok: false, code: first.kind, error: `${prefix}${first.message}${more}`, issues: c.issues };
}

/**
 * « Vérifier la disponibilité » (read, nothing written): the findings of the draft, the planned
 * occurrences of a series, the balance pill. Works before a student is chosen (instructor, vehicle
 * and unavailability findings only). `lessonId`: the lesson being edited (it does not conflict with
 * itself). `allowException`: the caller has "planning.exception" (the ticked box then counts).
 */
export function checkLessonDraft(
  tenantSlug: string,
  draft: LessonDraft,
  options: { lessonId?: string; allowException: boolean },
  now: Date,
): PlanningResult<LessonDraftCheck> {
  const t = tenantState(tenantSlug, now);
  const lesson = options.lessonId ? t.lessons.find((l) => l.id === options.lessonId) : undefined;
  if (options.lessonId && !lesson) return { ok: false, code: "introuvable", error: "Ce rendez-vous n'existe plus." };
  const resolved = resolveDraft(t, draft, { requireStudent: false, lesson });
  if (!resolved.ok) return resolved;
  // An exception granted earlier covered the hours booked then, not new ones: a draft that books
  // more hours needs the box ticked again by someone with "planning.exception".
  const exception = exceptionGranted(t, draft, options);
  return { ok: true, data: checkView(t, runChecks(t, resolved.r, now, { exception, lesson })) };
}

function savedView(lessons: Lesson[], message: string): SavedLessons {
  const first = lessons[0];
  return {
    message,
    lessonId: first.id,
    lessonIds: lessons.map((l) => l.id),
    start: first.start,
    instructorId: first.instructor?.id ?? null,
    motifs: motifsOf(first),
    status: first.status,
  };
}

/** Status of a confirmed driving lesson booked while the hours are not covered: « En attente de paiement ». */
function statusFor(t: TenantState, studentId: string, wanted: "confirme" | "a_confirmer", countsHoursFlag: boolean, now: Date) {
  if (wanted === "a_confirmer") return "a_confirmer" as const;
  return countsHoursFlag && computeBalance(t, studentId, now).afterReservationsHours < 0 ? ("attente_paiement" as const) : ("confirme" as const);
}

/**
 * « Enregistrer le RDV »: one appointment or a weekly series, atomically (one blocked occurrence
 * refuses the whole series, named by date and reason). Status « Confirmé » (default; « En attente de
 * paiement » when booked with the exception and the hours are not covered) or « À confirmer ».
 * Codes: "invalide", "introuvable", "formation_suspendue", and the first blocking finding's kind.
 */
export function writeCreateLessons(
  tenantSlug: string,
  actor: User,
  draft: LessonDraft,
  options: { allowException: boolean },
  now: Date,
): PlanningResult<SavedLessons> {
  return createLessonsIn(tenantState(tenantSlug, now), fullName(actor), draft, options, now);
}

/**
 * writeCreateLessons on a school's state, for the other modules that book through the planning's
 * rules (RdvPermis « Valider les places ») and for the demo seeds, which run while the state is
 * being built. `seededAt`: a seed's booking, dated then in the lesson's history and not journaled.
 */
export function createLessonsIn(
  t: TenantState,
  actorName: string,
  draft: LessonDraft,
  options: { allowException: boolean; seededAt?: Date },
  now: Date,
): PlanningResult<SavedLessons> {
  const resolved = resolveDraft(t, draft, { requireStudent: true });
  if (!resolved.ok) return resolved;
  const r = resolved.r;
  const student = r.student!;
  const suspended = trainingSuspension(student);
  if (suspended) return suspended;
  const blockers = r.motifs.includes("examen") && !options.seededAt ? examBlockersOf(student) : [];
  if (blockers.length > 0) return EXAM_BLOCKED(blockers);
  if (r.needs.instructor && !r.instructor) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors: { instructorId: "Choisissez un moniteur." } };
  }
  const exception = exceptionGranted(t, draft, options);
  const checked = runChecks(t, r, now, { exception });
  if (checked.blocking) return blockedFailure(checked);

  const nowIso = (options.seededAt ?? now).toISOString();
  const seriesId = checked.occurrences.length > 1 ? nextId(t, "serie") : undefined;
  const created: Lesson[] = [];
  for (const o of checked.occurrences) {
    const lesson = newLesson(t, {
      studentId: student.profile.id,
      type: r.motifs[0],
      status: "confirme",
      start: new Date(o.startMs),
      hours: r.durationMinutes / 60,
      instructor: r.instructor,
      vehicle: o.vehicle,
      meetingPoint: r.meetingPoint,
    });
    lesson.motifs = [...r.motifs];
    if (r.adminTopic) lesson.adminTopic = r.adminTopic;
    lesson.office = r.office;
    lesson.licence = r.licence;
    lesson.createdBy = actorName;
    lesson.reservedBy = agencyReservation(t, actorName);
    if (seriesId) lesson.seriesId = seriesId;
    history(lesson, {
      at: nowIso,
      by: actorName,
      action: "creation",
      detail: seriesId ? `Rendez-vous créé (série de ${checked.occurrences.length} séances).` : "Rendez-vous créé.",
    });
    if (exception && checked.financialAlert) {
      lesson.exception = { kind: "financiere", by: actorName, at: nowIso };
      history(lesson, { at: nowIso, by: actorName, action: "exception", detail: "Réservé malgré une alerte financière." });
    }
    t.lessons.push(lesson);
    // In order, so the balance of each occurrence counts the previous ones.
    lesson.status = statusFor(t, student.profile.id, draft.status === "a_confirmer" ? "a_confirmer" : "confirme", r.needs.countsHours, now);
    created.push(lesson);
  }
  const first = created[0];
  if (!options.seededAt) {
    logAudit(
      t,
      actorName,
      "planning",
      `${seriesId ? `Série de ${created.length} séances` : "RDV"} créé${seriesId ? "e" : ""} : ${motifsLabel(first)} · ${fullName(student.profile)} · ${when(first.start)} · ${instructorLabel(first)}${first.exception ? " (exception financière)" : ""}`,
      now,
    );
  }
  const message = seriesId ? `${created.length} séances planifiées.` : "RDV enregistré.";
  return { ok: true, data: savedView(created, message) };
}

/**
 * « Enregistrer les modifications » (edit, replace the instructor) and « Replanifier » (a lesson « À
 * replanifier » goes back to « Confirmé »). The student and the series cannot change; `status` is
 * ignored. Same checks as a creation, the lesson excluded. A changed time shows « Déplacé » to the
 * student. Codes: "invalide", "introuvable", "non_modifiable", and the first blocking finding's kind.
 */
export function writeUpdateLesson(
  tenantSlug: string,
  actor: User,
  lessonId: string,
  draft: LessonDraft,
  options: { allowException: boolean },
  now: Date,
): PlanningResult<SavedLessons> {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  if (!lesson) return { ok: false, code: "introuvable", error: "Ce rendez-vous n'existe plus." };
  const replanning = lesson.status === "a_replanifier";
  if (!isActive(lesson) && !replanning) {
    return { ok: false, code: "non_modifiable", error: "Ce rendez-vous est terminé ou annulé : il ne peut plus être modifié." };
  }
  const resolved = resolveDraft(t, { ...draft, series: null }, { requireStudent: true, lesson });
  if (!resolved.ok) return resolved;
  const r = resolved.r;
  // An exam already booked can still be moved; turning another lesson into an exam is a booking.
  const blockers = r.motifs.includes("examen") && !motifsOf(lesson).includes("examen") ? examBlockersOf(r.student!) : [];
  if (blockers.length > 0) return EXAM_BLOCKED(blockers);
  if (r.needs.instructor && !r.instructor) {
    return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors: { instructorId: "Choisissez un moniteur." } };
  }
  // The exception granted at the booking does not carry over: an edit that books more hours than
  // the lesson held needs it again (financialIssues: an edit that adds none is never blocked).
  const exception = exceptionGranted(t, draft, options);
  const checked = runChecks(t, r, now, { exception, lesson });
  if (checked.blocking) return blockedFailure(checked);

  const actorName = fullName(actor);
  const nowIso = now.toISOString();
  const o = checked.occurrences[0];
  const before = {
    start: lesson.start,
    end: lesson.end,
    instructor: instructorLabel(lesson),
    motifs: motifsLabel(lesson),
    place: lesson.meetingPoint,
    status: lesson.status,
    reserved: reservedHoursOf(lesson, now),
  };
  applyMove(t, lesson, { start: o.startMs, end: o.endMs, instructor: r.instructor, vehicle: o.vehicle }, now);
  lesson.type = r.motifs[0];
  lesson.motifs = [...r.motifs];
  if (r.adminTopic) lesson.adminTopic = r.adminTopic;
  else delete lesson.adminTopic;
  lesson.meetingPoint = r.meetingPoint;
  lesson.office = r.office;
  lesson.licence = r.licence;
  if (exception && checked.financialAlert) {
    // A new exception for this change (the previous one, if any, is replaced and stays in the history).
    lesson.exception = { kind: "financiere", by: actorName, at: nowIso };
    history(lesson, { at: nowIso, by: actorName, action: "exception", detail: "Modifié malgré une alerte financière." });
  }

  // « Confirmé » / « En attente de paiement » follow the coverage, with the rule of a creation
  // (statusFor): a lesson that no longer consumes the package (Conduite → Code…) is « Confirmé »; one
  // waiting for a payment is checked again (shortened, the hours may be covered now); a confirmed one
  // only when the change books more hours. A student's request stays « À confirmer ».
  if (replanning) {
    lesson.status = "confirme";
    lesson.status = statusFor(t, lesson.studentId, "confirme", r.needs.countsHours, now);
  } else if (lesson.status !== "a_confirmer") {
    const added = reservedHoursOf(lesson, now) - before.reserved;
    if (!r.needs.countsHours) lesson.status = "confirme";
    else if (lesson.status === "attente_paiement" || added > 0) lesson.status = statusFor(t, lesson.studentId, "confirme", true, now);
  }

  const changes: string[] = [];
  if (before.start !== lesson.start || before.end !== lesson.end) changes.push(`horaire : ${when(before.start)} → ${when(lesson.start)} (${formatDuration(lesson.durationHours)})`);
  if (before.instructor !== instructorLabel(lesson)) changes.push(`moniteur : ${before.instructor} → ${instructorLabel(lesson)}`);
  if (before.motifs !== motifsLabel(lesson)) changes.push(`motif : ${before.motifs} → ${motifsLabel(lesson)}`);
  if (before.place !== lesson.meetingPoint) changes.push(`lieu : ${lesson.meetingPoint}`);
  if (!replanning && before.status !== lesson.status) changes.push(`statut : ${STAFF_STATUS_LABELS[before.status]} → ${STAFF_STATUS_LABELS[lesson.status]}`);
  if (replanning) {
    const replan = lesson.replan;
    if (replan) {
      // The student is told only about a real change, from the time they last knew: the one the
      // rule took away, or the one before a move they had not acknowledged yet.
      const unseen = lesson.rescheduled && lesson.rescheduled.acknowledgedAt === null ? lesson.rescheduled : null;
      const previousStart = unseen?.previousStart ?? replan.previousStart;
      const previousEnd = unseen?.previousEnd ?? replan.previousEnd;
      lesson.rescheduled =
        previousStart === lesson.start && previousEnd === lesson.end ? undefined : { previousStart, previousEnd, at: nowIso, acknowledgedAt: null };
      // Settled: the initial time and the rule stay in the history entry.
      delete lesson.replan;
    }
    const initial = replan ? ` (horaire initial : ${when(replan.previousStart)}, indisponibilité « ${replan.reason} »)` : "";
    history(lesson, { at: nowIso, by: actorName, action: "replanification", detail: `Replanifié le ${when(lesson.start)} avec ${instructorLabel(lesson)}${initial}.` });
    notifyStudent(t, lesson.studentId, "Nouvelle date pour votre leçon",
      `Bonjour, votre leçon est replanifiée le ${when(lesson.start)} avec ${instructorLabel(lesson)}.`, now);
  } else if (before.instructor !== instructorLabel(lesson) && changes.length === 1) {
    history(lesson, { at: nowIso, by: actorName, action: "remplacement", detail: `Moniteur remplacé : ${before.instructor} → ${instructorLabel(lesson)}.` });
  } else if (changes.length > 0) {
    history(lesson, { at: nowIso, by: actorName, action: "modification", detail: `Modifié (${changes.join(" ; ")}).` });
  }
  const student = t.students.get(lesson.studentId)?.profile;
  logAudit(
    t,
    actorName,
    "planning",
    `RDV ${replanning ? "replanifié" : "modifié"} : ${motifsLabel(lesson)} · ${student ? fullName(student) : ""} · ${when(lesson.start)} · ${instructorLabel(lesson)}`,
    now,
  );
  return { ok: true, data: savedView([lesson], replanning ? "Rendez-vous replanifié." : changes.length > 0 ? "Rendez-vous modifié." : "Aucune modification.") };
}

/** The draft that reproduces a saved lesson (base of a move). */
export function draftOf(t: TenantState, lesson: Lesson): LessonDraft {
  const startIso = lesson.start;
  return {
    studentId: lesson.studentId,
    motifs: motifsOf(lesson),
    adminTopic: lesson.adminTopic ?? null,
    date: dayKey(startIso),
    startTime: formatTime(startIso),
    durationMinutes: Math.round(lesson.durationHours * 60),
    status: "confirme",
    instructorId: lesson.instructor?.id ?? null,
    vehicle: lesson.vehicle?.id ?? (motifNeeds(motifsOf(lesson)).vehicle ? "auto" : null),
    meetingPoint: lesson.meetingPoint,
    office: lesson.office ?? t.students.get(lesson.studentId)?.profile.office ?? "",
    licence: lesson.licence ?? "",
    gearbox: lesson.vehicle?.gearbox ?? null,
    series: null,
    financialException: false,
  };
}

/**
 * Drag-and-drop: the dropped day / quarter of an hour and, in the day view, the instructor column
 * (`instructorId` undefined keeps the instructor). The vehicle is kept when it is still free, else
 * another compatible one. Same checks as an edit; a lesson « À replanifier » dropped on a slot is
 * re-planned. Codes: those of writeUpdateLesson.
 */
export function writeMoveLessonByStaff(
  tenantSlug: string,
  actor: User,
  lessonId: string,
  move: { start: string; instructorId?: string | null },
  now: Date,
): PlanningResult<SavedLessons> {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  if (!lesson) return { ok: false, code: "introuvable", error: "Ce rendez-vous n'existe plus." };
  const start = Date.parse(move.start);
  if (Number.isNaN(start)) return { ok: false, code: "invalide", error: "Date ou heure invalide." };
  const base = draftOf(t, lesson);
  const startIso = new Date(start).toISOString();
  const instructorId = move.instructorId === undefined ? base.instructorId : move.instructorId;
  const instructorChanged = instructorId !== base.instructorId;
  // A vehicle still free stays; an instructor change takes the new instructor's (or a free) one.
  const keepVehicle =
    lesson.vehicle && !instructorChanged && !vehicleBusy(t, lesson.vehicle.id, start, start + lesson.durationHours * HOUR_MS, lesson.id);
  const result = writeUpdateLesson(
    tenantSlug,
    actor,
    lessonId,
    {
      ...base,
      date: dayKey(startIso),
      startTime: formatTime(startIso),
      instructorId,
      vehicle: motifNeeds(motifsOf(lesson)).vehicle ? (keepVehicle ? lesson.vehicle!.id : "auto") : null,
      gearbox: lesson.vehicle?.gearbox ?? null,
    },
    { allowException: false },
    now,
  );
  if (!result.ok || result.data.message === "Aucune modification.") return result;
  // « RDV déplacé le jeudi 3 décembre à 12:00. » (+ what the student sees for a confirmed lesson).
  const unseen = lesson.rescheduled && lesson.rescheduled.acknowledgedAt === null;
  const verb = result.data.message === "Rendez-vous replanifié." ? "RDV replanifié" : "RDV déplacé";
  const message = `${verb} le ${when(lesson.start)}.${unseen ? " L'élève voit « Déplacé » jusqu'à ce qu'il confirme le nouvel horaire." : ""}`;
  return { ok: true, data: { ...result.data, message } };
}

function vehicleBusy(t: TenantState, vehicleId: string, start: number, end: number, ignoreLessonId: string): boolean {
  return (
    t.lessons.some((l) => l.id !== ignoreLessonId && occupies(l) && l.vehicle?.id === vehicleId && overlaps(l, start, end)) ||
    vehicleUnavailable(t, vehicleId, start, end)
  );
}

/**
 * « Annuler la séance » (staff): at any time, never charged nor warned as late; the lesson stays on
 * the planning (greyed) with its motif. A comment is required for « Autre ». Codes: "introuvable",
 * "deja_annulee", "non_modifiable" (done), "invalide".
 */
export function writeCancelLessonByStaff(
  tenantSlug: string,
  actor: User,
  lessonId: string,
  reason: { kind: StaffCancelReason; comment: string },
  now: Date,
): PlanningResult<{ message: string }> {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  if (!lesson) return { ok: false, code: "introuvable", error: "Ce rendez-vous n'existe plus." };
  if (lesson.status === "annule") return { ok: false, code: "deja_annulee", error: "Ce rendez-vous est déjà annulé." };
  if (lesson.status === "effectue") return { ok: false, code: "non_modifiable", error: "Une séance effectuée ne peut pas être annulée." };
  const comment = typeof reason?.comment === "string" ? reason.comment.replace(/\s+/g, " ").trim() : "";
  const fieldErrors: Record<string, string> = {};
  if (!STAFF_CANCEL_REASONS.includes(reason?.kind)) fieldErrors.reason = "Choisissez un motif d'annulation.";
  if (reason?.kind === "autre" && !comment) fieldErrors.comment = "Précisez le motif.";
  if (comment.length > CANCEL_COMMENT_MAX) fieldErrors.comment = `Le commentaire fait ${CANCEL_COMMENT_MAX} caractères au plus.`;
  if (Object.keys(fieldErrors).length > 0) return { ok: false, code: "invalide", error: "Vérifiez les champs signalés.", fieldErrors };

  const actorName = fullName(actor);
  const nowIso = now.toISOString();
  const label = STAFF_CANCEL_REASON_LABELS[reason.kind];
  lesson.status = "annule";
  lesson.chargedHours = undefined;
  lesson.noShow = undefined;
  lesson.studentReadyAt = undefined;
  lesson.cancellation = { at: nowIso, by: "ecole", late: false, staffReason: { kind: reason.kind, comment, by: actorName } };
  history(lesson, { at: nowIso, by: actorName, action: "annulation", detail: `Annulé : ${label}${comment ? ` (${comment})` : ""}.` });
  const student = t.students.get(lesson.studentId)?.profile;
  logAudit(t, actorName, "planning", `RDV annulé (${label}) : ${motifsLabel(lesson)} · ${student ? fullName(student) : ""} · ${when(lesson.start)} · ${instructorLabel(lesson)}`, now);
  return { ok: true, data: { message: "Séance annulée. Elle reste visible dans l'historique." } };
}

/**
 * « Supprimer » (erreur de saisie): removes the lesson from every view; charged hours are
 * re-credited first (traced in the audit entry). Not on a done lesson. Codes: "introuvable", "non_modifiable".
 */
export function writeDeleteLesson(tenantSlug: string, actor: User, lessonId: string, now: Date): PlanningResult<{ message: string }> {
  const t = tenantState(tenantSlug, now);
  const index = t.lessons.findIndex((l) => l.id === lessonId);
  if (index < 0) return { ok: false, code: "introuvable", error: "Ce rendez-vous n'existe plus." };
  const lesson = t.lessons[index];
  if (lesson.status === "effectue") {
    return { ok: false, code: "non_modifiable", error: "Une séance effectuée ne peut pas être supprimée : annulez-la ou corrigez-la." };
  }
  const recredited = lesson.chargedHours ?? 0;
  withHourBalanceChange(t, lesson.studentId, now, () => {
    t.lessons.splice(index, 1);
  });
  const student = t.students.get(lesson.studentId)?.profile;
  logAudit(
    t,
    fullName(actor),
    "planning",
    `RDV supprimé (erreur de saisie) : ${motifsLabel(lesson)} · ${student ? fullName(student) : ""} · ${when(lesson.start)} · ${instructorLabel(lesson)}${recredited > 0 ? ` · ${formatDuration(recredited)} recréditée${recredited > 1 ? "s" : ""}` : ""}`,
    now,
  );
  return { ok: true, data: { message: "Rendez-vous supprimé." } };
}

/**
 * « Confirmer la séance signée » ("signee"), « Absence non excusée » ("absent"), « Absence excusée »
 * ("excusee"), « Corriger : présent » ("corriger"), once the lesson has started. Idempotent: an
 * absence is debited once, whatever was reserved before; correcting it moves the difference only
 * (traced regularisation). `seen`: the status the screen showed, refused when it changed since.
 * Codes: "introuvable", "pas_commence", "a_confirmer", "non_modifiable", "modifie", "invalide".
 */
export function writeDeclarePresence(
  tenantSlug: string,
  actor: User,
  lessonId: string,
  presence: "signee" | "absent" | "corriger" | "excusee",
  now: Date,
  { reason = "", seen }: { reason?: string; seen?: string } = {},
): PlanningResult<{ message: string; chargedHours: number }> {
  const t = tenantState(tenantSlug, now);
  const lesson = t.lessons.find((l) => l.id === lessonId);
  if (!lesson) return { ok: false, code: "introuvable", error: "Ce rendez-vous n'existe plus." };
  if (presence !== "signee" && presence !== "absent" && presence !== "corriger" && presence !== "excusee") return { ok: false, code: "invalide", error: "Action inconnue." };
  const actorName = fullName(actor);
  const nowIso = now.toISOString();
  if (lesson.start > nowIso) return { ok: false, code: "pas_commence", error: "La présence se déclare une fois la séance commencée." };

  if (presence === "signee") {
    if (lesson.status === "effectue" && lesson.presence) return { ok: true, data: { message: "Séance déjà confirmée.", chargedHours: 0 } };
    if (lesson.status === "a_confirmer") return { ok: false, code: "a_confirmer", error: "Confirmez d'abord la demande de l'élève." };
    if (lesson.status !== "effectue" && lesson.status !== "confirme" && lesson.status !== "attente_paiement") {
      return { ok: false, code: "non_modifiable", error: "Cette séance n'est plus active." };
    }
    withHourBalanceChange(t, lesson.studentId, now, () => {
      lesson.status = "effectue";
    });
    lesson.presence = { kind: "signee", declaredBy: actorName, declaredAt: nowIso };
    history(lesson, { at: nowIso, by: actorName, action: "presence", detail: "Séance effectuée et signée." });
    return { ok: true, data: { message: "Séance confirmée : effectuée et signée.", chargedHours: 0 } };
  }

  // An absence, excused or not. The excused one leaves the planning (client's review §10) and stays
  // in the student file, where the decision can still change.
  if (presence === "excusee" || presence === "absent") {
    const excused = presence === "excusee";
    const current = absenceOf(lesson);
    if (current === presence) return { ok: true, data: { message: excused ? "Absence déjà excusée." : "Absence déjà enregistrée.", chargedHours: 0 } };
    if (lesson.status === "a_confirmer") return { ok: false, code: "a_confirmer", error: "Confirmez d'abord la demande de l'élève." };
    if (!current && lesson.status !== "confirme" && lesson.status !== "attente_paiement") {
      return { ok: false, code: "non_modifiable", error: "Seule une séance confirmée ou une absence peut recevoir cette décision." };
    }
    if (seen !== undefined && seen !== (current ?? lesson.status)) {
      return { ok: false, code: "modifie", error: "Cette séance a changé depuis l'affichage : actualisez la page avant de décider." };
    }
    const why = cleanText(reason, ABSENCE_REASON_MAX) ?? "";
    if (reason.trim() && !why) return { ok: false, code: "invalide", error: `Le motif fait ${ABSENCE_REASON_MAX} caractères au plus.` };
    if (current && !why) return { ok: false, code: "invalide", error: "Indiquez le motif de la correction." };
    const before = lesson.chargedHours ?? 0;
    const charged = !excused && countsHours(lesson) ? lesson.durationHours : 0;
    withHourBalanceChange(t, lesson.studentId, now, () => {
      lesson.status = "annule";
      lesson.noShow = excused ? undefined : true;
      lesson.excused = excused ? { at: nowIso, by: actorName, ...(why && { reason: why }) } : undefined;
      lesson.chargedHours = charged || undefined;
    });
    if (!current) lesson.cancellation = undefined;
    const label = excused ? "Absence excusée" : "Absence non excusée";
    const moved = charged - before;
    const hours = moved > 0 ? `${formatDuration(moved)} débitée${moved > 1 ? "s" : ""}` : moved < 0 ? `${formatDuration(-moved)} recréditée${moved < -1 ? "s" : ""}` : "aucune heure décomptée";
    if (current && moved !== 0) (lesson.regularizations ??= []).push({ at: nowIso, by: actorName, hours: -moved, reason: `${label} : ${why}` });
    history(lesson, { at: nowIso, by: actorName, action: current ? "correction" : "absence", detail: `${current ? "Décision corrigée : " : ""}${label}, ${hours}.${why ? ` Motif : ${why}` : ""}` });
    const student = t.students.get(lesson.studentId)?.profile;
    logAudit(t, actorName, "planning", `${label} · ${motifsLabel(lesson)} · ${student ? fullName(student) : ""} · ${when(lesson.start)} · ${instructorLabel(lesson)} · ${hours}`, now);
    return { ok: true, data: { message: excused ? "Absence excusée : elle reste dans le dossier de l'élève." : "Absence non excusée enregistrée.", chargedHours: moved } };
  }

  // « Corriger : présent »
  if (lesson.status === "effectue") return { ok: true, data: { message: "Séance déjà effectuée.", chargedHours: 0 } };
  if (!absenceOf(lesson)) return { ok: false, code: "non_modifiable", error: "Seule une absence peut être corrigée." };
  const recredited = lesson.chargedHours ?? 0;
  if (recredited > 0) {
    (lesson.regularizations ??= []).push({ at: nowIso, by: actorName, hours: recredited, reason: "Correction : élève présent (absence annulée)." });
  }
  withHourBalanceChange(t, lesson.studentId, now, () => {
    lesson.noShow = undefined;
    lesson.excused = undefined;
    lesson.chargedHours = undefined;
    lesson.status = "effectue";
  });
  lesson.presence = { kind: "signee", declaredBy: actorName, declaredAt: nowIso };
  history(lesson, { at: nowIso, by: actorName, action: "correction", detail: "Absence corrigée : élève présent, séance effectuée et signée." });
  const student = t.students.get(lesson.studentId)?.profile;
  logAudit(t, actorName, "planning", `Absence corrigée (présent) : ${student ? fullName(student) : ""} · ${when(lesson.start)}`, now);
  return { ok: true, data: { message: "Absence corrigée : séance effectuée et signée.", chargedHours: -recredited } };
}

// ---------------------------------------------------------------------------
// SMS reminder and .ics export

function lessonOf(t: TenantState, lessonId: string): Lesson | null {
  return t.lessons.find((l) => l.id === lessonId) ?? null;
}

/** « Préparer un rappel SMS »: nothing is sent; the text and an `sms:` link with it. Null when unknown. */
export function readLessonSmsReminder(tenantSlug: string, lessonId: string, now: Date): LessonSmsReminder | null {
  const t = tenantState(tenantSlug, now);
  const lesson = lessonOf(t, lessonId);
  const s = lesson ? t.students.get(lesson.studentId) : undefined;
  if (!lesson || !s) return null;
  const school = findTenantBySlug(t.slug);
  const motif = motifsOf(lesson).map((m) => MOTIF_LABELS[m].toLowerCase()).join(" et ");
  const who = lesson.instructor ? ` avec ${fullName(lesson.instructor)}` : ` (${IN_ROOM_LABEL.toLowerCase()})`;
  const text =
    `Bonjour ${s.profile.firstName}, rappel de votre rendez-vous (${motif})${who} le ${when(lesson.start)}, ` +
    `durée ${formatDuration(lesson.durationHours)}. Lieu : ${lesson.meetingPoint}.` +
    `${school ? ` ${school.name}${school.phone ? ` · ${school.phone}` : ""}` : ""}`;
  const phone = s.profile.phone || null;
  const digits = phone ? phone.replace(/[^\d+]/g, "") : null;
  return { recipient: fullName(s.profile), phone, text, smsHref: digits ? `sms:${digits}?body=${encodeURIComponent(text)}` : null };
}

/** « Exporter vers l'agenda »: the .ics file of one lesson (time and place). Null when unknown. */
export function readLessonIcs(tenantSlug: string, lessonId: string, now: Date): LessonIcsFile | null {
  const t = tenantState(tenantSlug, now);
  const lesson = lessonOf(t, lessonId);
  const s = lesson ? t.students.get(lesson.studentId) : undefined;
  if (!lesson || !s) return null;
  const school = findTenantBySlug(t.slug);
  const summary = `${motifsLabel(lesson)} · ${fullName(s.profile)}`;
  const content = buildIcs({
    uid: `${lesson.id}@${t.slug}.planning`,
    start: lesson.start,
    end: lesson.end,
    stamp: now.toISOString(),
    summary,
    location: lesson.meetingPoint,
    description: [
      `Élève : ${fullName(s.profile)}`,
      `Moniteur : ${instructorLabel(lesson)}`,
      lesson.vehicle ? `Véhicule : ${lesson.vehicle.label} (${lesson.vehicle.plate})` : null,
      `Durée : ${formatDuration(lesson.durationHours)}`,
    ]
      .filter(Boolean)
      .join("\n"),
    status: lesson.status === "annule" ? "CANCELLED" : lesson.status === "a_confirmer" ? "TENTATIVE" : "CONFIRMED",
    organizer: school?.name ?? "Auto-école",
  });
  return { fileName: `rdv-${dayKey(lesson.start)}-${lesson.id}.ics`, content };
}
