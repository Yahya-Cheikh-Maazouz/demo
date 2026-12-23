import type { StudentDirectoryRow } from "@/lib/types";
import { readProspects } from "./administratif";
import { fileReferenceOf } from "./contracts";
import { FINANCERS } from "./data";
import { lessonsByStudent, pipelineStatusOf, readDashboardPendingCollections, readyWithoutExamOf } from "./dashboard";
import { readFollowUps, readReminderRules } from "./relances";
import { doneDrivingHours } from "./student-space";
import { ageAt, bookingControlOf, computeBalance, remainingPackageAmount, studentRowOf, tenantState } from "./store";
import { seedReminderHistoryDemo } from "./student-reminder-seed";

/** A person met before the enrolment: contact details only, everything else is still to do. */
function prospectRow(p: ReturnType<typeof readProspects>[number], showFinances: boolean, now: Date): StudentDirectoryRow {
  const [firstName, ...lastName] = p.name.split(" ");
  return {
    id: p.id, firstName, lastName: lastName.join(" "), neph: null, phone: p.phone ?? "", email: p.email ?? "", office: "",
    isMinor: p.birthDate ? ageAt(p.birthDate, now) < 18 : false,
    training: p.licence === "aac" ? "AAC" : p.licence === "cs" ? "CS" : "B", gearbox: p.licence === "b_auto" ? "automatique" : "manuelle",
    phase: "formation_initiale", referent: null, nextInstructor: null,
    balance: { paidHours: 0, state: "ok", afterReservationsHours: 0, toCoverHours: 0 },
    documents: { total: 0, validated: 0, toReview: 0, missing: 0, refused: 0 },
    nextLesson: null, archived: false, isNew: false,
    contract: { state: "a_creer", contractId: null, reference: p.quote, completeness: null, submittedAt: null, pendingAmendment: null },
    prospect: true, inactive: false, fileReference: null, pipeline: "prospect", lastLessonAt: null, readyForExam: false,
    completedHours: 0, packageHours: null, amountDue: showFinances ? 0 : null, overdue: false, financer: "Personnel",
    blockers: ["NEPH manquant"],
    followUp: { motives: [], paused: false, last: null, next: null }, actionCount: 0,
  };
}

/** Full NEPH inside: filter on the server, send only masked values to the browser. */
export function readStudentDirectory(tenant: string, now: Date, showFinances: boolean) {
  const t = tenantState(tenant, now);
  seedReminderHistoryDemo(t, now);
  const pending = new Map(readDashboardPendingCollections(tenant, now).map((item) => [item.studentId, item]));
  const ready = new Set(readyWithoutExamOf(t, now).map((s) => s.profile.id));
  const lessons = lessonsByStudent(t);
  const followUps = readFollowUps(tenant, now);
  const rows = [...t.students.values()].map((student): StudentDirectoryRow => {
    const { profile } = student;
    const balance = computeBalance(t, profile.id, now);
    const row = studentRowOf(t, student, now, balance);
    const collection = pending.get(row.id);
    const studentLessons = lessons.get(row.id) ?? [];
    const lastLesson = studentLessons
      .filter((lesson) => lesson.status === "effectue")
      .sort((a, b) => Date.parse(b.start) - Date.parse(a.start))[0];
    // Without a schedule the package itself carries the outstanding amount.
    const unscheduled = student.installments.length ? 0 : remainingPackageAmount(student, balance);
    const followUp = followUps.get(row.id)!;
    return {
      ...row,
      prospect: false,
      inactive: Boolean(student.inactive),
      fileReference: fileReferenceOf(t, row.id),
      gearbox: profile.gearbox,
      pipeline: pipelineStatusOf(t, student, studentLessons, now),
      lastLessonAt: lastLesson?.start ?? null,
      readyForExam: ready.has(row.id),
      completedHours: doneDrivingHours(t, row.id),
      packageHours: Math.max(balance.packageHours, balance.paidHours) || null,
      overdue: (collection?.overdue ?? 0) > 0,
      amountDue: showFinances ? (collection?.left ?? 0) + unscheduled : null,
      financer: profile.financer || "Personnel",
      blockers: [
        ...(row.neph ? [] : ["NEPH manquant"]),
        ...student.requiredDocuments.filter((d) => d.status === "en_verification").map((d) => `${d.label} à contrôler`),
        ...(bookingControlOf(t, student, now, balance).blocked ? ["Réservation bloquée · crédit épuisé"] : []),
      ],
      // Amounts need the right to see them: the reason stays, the figure goes.
      followUp: showFinances ? followUp : { ...followUp, motives: followUp.motives.map((m) => (m.reason === "impaye" || m.reason === "echeance" ? { ...m, label: m.label.split(" · ")[0] } : m)) },
      actionCount: student.journal?.length ?? 0,
    };
  });
  return {
    rows: [...rows, ...readProspects(tenant, now).map((p) => prospectRow(p, showFinances, now))],
    instructors: t.staff.instructors,
    financers: [...new Set([...FINANCERS, ...rows.map((row) => row.financer)])],
    showFinances,
    auto: readReminderRules(t).enabled,
    now: now.toISOString(),
  };
}
