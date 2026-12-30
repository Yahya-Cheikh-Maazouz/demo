// Demo of the staff dashboard (« Tableau de bord gérant & secrétaire », 6 Dec 2026, D14 / D22),
// seeded with each demo school's state (store.ts seedTenant), relative to `now`:
// - seedDashboardStudents (before the invoice numbering): Romain Lemoine (data.ts
//   DASHBOARD_STUDENTS), no lesson for five weeks, a payment plan whose last instalment is overdue,
//   payments since July;
// - seedDashboardDemo (last): the vehicles' next contrôle technique (one due in 12 days at Dupont),
//   « Examen » RDV of this month with their results (a first attempt admis, a first attempt
//   ajourné, one still to record), the exam results of the former students (data.ts
//   FORMER_STUDENTS, archived).
//
// Every lesson here has its own id (never the school's sequence) and nothing touches the students
// the other suites rely on (logins, parent accounts, the instructor space's and the planning
// seed's named students), so the rest of the demo stays the same. Fictional people.

import { dayKey } from "@/lib/format";
import { addDays, parisDateTime, weekdayOf } from "@/lib/paris-time";
import type { ExamResultValue, Lesson, Payment, PaymentMethod } from "@/lib/types";
import { DASHBOARD_STUDENTS } from "./data";
import { EXAM_RESULT_LABELS, seedExamResult } from "./exam-results";
import { ensureTrack } from "./parcours-seed";
import {
  freeVehicle,
  fullName,
  gearboxOf,
  licenceCategoryOf,
  newLesson,
  packageNameOf,
  resourceIssues,
  type StudentRecord,
  type TenantState,
} from "./store";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type Pay = (s: StudentRecord, date: Date, label: string, amount: number, hours: number, method: PaymentMethod) => Payment;

/** Next contrôle technique of each vehicle, in days from today (D17): one Dupont vehicle due within 30 days. */
const INSPECTIONS: Record<string, Record<string, number>> = {
  dupont: { "v-clio": 190, "v-208-paris": 12, "v-yaris": 310 },
  "conduite-plus": { "v-208": 160, "v-polo": 95, "v-zoe": 245 },
};

/** Start hours of the seeded RDV: never 12:00–14:00 (the instructor space's fixtures). */
const EXAM_HOURS = [9, 9.5, 10, 10.5, 11, 14, 14.5, 15, 15.5];
const LESSON_HOURS = [10, 14, 16, 8, 18];

/**
 * First free slot (every rule of the engine checked) among `days` (offsets from today) and
 * `hours`, before now; null when none. Archived students are allowed (a former student's exam).
 */
export function placePast(
  t: TenantState,
  now: Date,
  spec: { id: string; studentId: string; instructorId: string; type: "conduite" | "examen"; hours: number; days: number[]; starts: number[] },
): Lesson | null {
  const s = t.students.get(spec.studentId);
  const instructor = t.staff.instructors.find((i) => i.id === spec.instructorId);
  if (!s || !instructor) return null;
  const today = dayKey(now.toISOString());
  for (const offset of spec.days) {
    const day = addDays(today, offset);
    const weekday = weekdayOf(day);
    if (weekday === 0) continue;
    for (const hour of spec.starts) {
      if (hour + spec.hours > (weekday === 6 ? 13 : 20)) continue;
      if (hour < 14 && hour + spec.hours > 12) continue;
      const start = parisDateTime(day, Math.floor(hour), Math.round((hour % 1) * 60)).getTime();
      const end = start + spec.hours * HOUR_MS;
      if (end > now.getTime() - HOUR_MS) continue;
      const vehicle = freeVehicle(t, gearboxOf(s.profile), start, end);
      if (!vehicle) continue;
      const issues = resourceIssues(t, {
        start,
        end,
        instructorId: instructor.id,
        vehicleId: vehicle.id,
        studentId: s.profile.id,
        office: s.profile.office,
        licence: licenceCategoryOf(s.profile),
        driving: spec.type === "conduite",
      });
      if (issues.some((i) => i.blocking)) continue;
      const lesson = newLesson(t, { id: spec.id, studentId: s.profile.id, type: spec.type, status: "effectue", start: new Date(start), hours: spec.hours, instructor, vehicle });
      lesson.motifs = [spec.type];
      lesson.office = s.profile.office;
      lesson.licence = licenceCategoryOf(s.profile);
      if (spec.type === "examen") lesson.meetingPoint = "Centre d'examen du permis de conduire";
      t.lessons.push(lesson);
      return lesson;
    }
  }
  return null;
}

/** Name of the school's gérant (who records the results of the demo). */
function gerantNameOf(t: TenantState): string {
  const gerant = [...t.team.values()].find((m) => m.role === "gerant");
  return gerant ? fullName(gerant) : "L'auto-école";
}

/**
 * Called by seedTenant after the contracts and before the invoice numbering (the students of
 * DASHBOARD_STUDENTS are already in the school): their code, past lessons, payments and payment
 * plan. Romain Lemoine (Dupont): enrolled about five months ago, code obtained, seven driving
 * lessons until five weeks ago, then nothing; 1ᵉʳ and 2ᵉ versements paid, the 3ᵉ overdue for 20 days.
 */
export function seedDashboardStudents(t: TenantState, now: Date, pay: Pay): void {
  for (const f of DASHBOARD_STUDENTS[t.slug] ?? []) {
    const s = t.students.get(f.id);
    const instructor = s?.profile.referentInstructor;
    if (!s || !instructor) continue;
    const enrolled = new Date(s.profile.enrolledAt);
    ensureTrack(s).codeObtainedAt = new Date(enrolled.getTime() + 40 * DAY_MS).toISOString();
    [-75, -68, -61, -54, -47, -40, -35].forEach((day, i) => {
      placePast(t, now, {
        id: `${s.profile.id}-c${String(i + 1).padStart(2, "0")}`,
        studentId: s.profile.id,
        instructorId: instructor.id,
        type: "conduite",
        hours: 2,
        days: [day, day - 1, day + 1, day - 2],
        starts: LESSON_HOURS,
      });
    });

    const at = (date: Date, hours: number) => new Date(date.getTime() + hours * HOUR_MS);
    pay(s, enrolled, "Frais de dossier", t.settings.pricing.registrationFee, 0, "carte");
    const first = pay(s, at(enrolled, 1), `${packageNameOf(s)} · 1ᵉʳ versement`, 600, 10, "carte");
    const secondDate = new Date(now.getTime() - 90 * DAY_MS);
    const second = pay(s, secondDate, `${packageNameOf(s)} · 2ᵉ versement`, 300, 5, "virement");
    const third = new Date(now.getTime() - 20 * DAY_MS);
    s.installments = [
      { id: `ech-${s.profile.id}-1`, label: "1ᵉʳ versement", amount: 600, hours: 10, dueAt: enrolled.toISOString(), status: "payee", paidAt: first.date, paidMethod: "carte", invoiceNumber: first.invoiceNumber },
      { id: `ech-${s.profile.id}-2`, label: "2ᵉ versement", amount: 300, hours: 5, dueAt: secondDate.toISOString(), status: "payee", paidAt: second.date, paidMethod: "virement", invoiceNumber: second.invoiceNumber },
      { id: `ech-${s.profile.id}-3`, label: "3ᵉ versement", amount: 300, hours: 5, dueAt: parisDateTime(dayKey(third.toISOString()), 10).toISOString(), status: "en_retard" },
    ];
  }
}

/** « Examen » RDV of this month with a result, or still to record (D16). */
type ExamPlan = { studentId: string; result: ExamResultValue | null; days: number[] };

/** Results of former students, without an RDV (the exams of the seed's past). */
type PastResult = { studentId: string; result: ExamResultValue; daysAgo: number };

const DEMO: Record<string, { examiner: string; exams: ExamPlan[]; past: PastResult[] }> = {
  dupont: {
    examiner: "i-karim",
    exams: [
      // A first attempt « Admis » this month: Léonie Caron, archived since (her licence).
      { studentId: "s-leonie", result: "admis", days: [-3, -2, -4, -1, -5, -6] },
      // A first attempt « Ajourné » this month: Hugo Lefèvre.
      { studentId: "s-hugo", result: "ajourne", days: [-3, -2, -4, -1, -5, -6] },
      // An exam that took place, result still to record from the planning's sheet: Rayan Morel.
      { studentId: "s-dupont-5", result: null, days: [-1, -2, -3, -4, -5] },
    ],
    past: [
      // « Admis » 3 months ago (Permis obtenus sur 12 mois), and the other former students.
      { studentId: "s-mael", result: "admis", daysAgo: 90 },
      { studentId: "s-anais", result: "ajourne", daysAgo: 185 },
      { studentId: "s-anais", result: "admis", daysAgo: 150 },
      { studentId: "s-yasmine", result: "admis", daysAgo: 60 },
    ],
  },
  "conduite-plus": {
    examiner: "i-amina",
    exams: [],
    // « Admis » last month.
    past: [{ studentId: "s-baptiste", result: "admis", daysAgo: 35 }],
  },
};

/** Called last by seedTenant for a demo school (not for a school created at runtime). */
export function seedDashboardDemo(t: TenantState, now: Date): void {
  const today = dayKey(now.toISOString());
  for (const v of t.staff.vehicles) {
    const days = INSPECTIONS[t.slug]?.[v.id];
    if (days !== undefined) v.technicalInspectionDue = addDays(today, days);
  }

  const demo = DEMO[t.slug];
  if (!demo) return;
  const by = gerantNameOf(t);
  const examiner = t.staff.instructors.some((i) => i.id === demo.examiner) ? demo.examiner : t.staff.instructors[0]?.id;
  // This month's exams only (a month that starts today has none: the indicator then shows « — »).
  const month = today.slice(0, 7);
  for (const plan of demo.exams) {
    const s = t.students.get(plan.studentId);
    if (!s || !examiner) continue;
    const days = plan.days.filter((d) => addDays(today, d).slice(0, 7) === month);
    const lesson = placePast(t, now, { id: `${plan.studentId}-examen`, studentId: plan.studentId, instructorId: examiner, type: "examen", hours: 0.5, days, starts: EXAM_HOURS });
    if (!lesson) continue;
    const created = new Date(Date.parse(lesson.start) - 30 * DAY_MS).toISOString();
    lesson.createdBy = by;
    lesson.history = [{ at: created, by, action: "creation", detail: "Rendez-vous créé." }];
    if (!plan.result) continue;
    const recordedAt = new Date(Math.min(Date.parse(lesson.end) + 3 * HOUR_MS, now.getTime() - HOUR_MS)).toISOString();
    const result = seedExamResult(t, { studentId: s.profile.id, lessonId: lesson.id, date: lesson.start, result: plan.result, recordedAt, recordedBy: by });
    lesson.history.push({
      at: recordedAt,
      by,
      action: "resultat_examen",
      detail: `Résultat de l'examen : ${EXAM_RESULT_LABELS[plan.result]} (${result.attempt === 1 ? "premier passage" : `${result.attempt}ᵉ passage`}) pour ${fullName(s.profile)}.`,
    });
  }
  for (const r of [...demo.past].sort((a, b) => b.daysAgo - a.daysAgo)) {
    if (!t.students.has(r.studentId)) continue;
    const date = parisDateTime(addDays(today, -r.daysAgo), 10).toISOString();
    seedExamResult(t, { studentId: r.studentId, lessonId: null, date, result: r.result, recordedAt: new Date(Date.parse(date) + 6 * HOUR_MS).toISOString(), recordedBy: by });
  }
}
