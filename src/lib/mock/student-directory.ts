import type { StudentDirectoryRow } from "@/lib/types";
import { PIPELINE_LABELS, lessonsByStudent, pipelineStatusOf, readDashboardPendingCollections, readyWithoutExamOf } from "./dashboard";
import { doneDrivingHours } from "./student-space";
import { bookingControlOf, computeBalance, remainingPackageAmount, studentRowOf, tenantState } from "./store";
import { seedReminderHistoryDemo } from "./student-reminder-seed";

export function readStudentDirectory(tenant: string, now: Date, showFinances: boolean) {
  const t = tenantState(tenant, now);
  seedReminderHistoryDemo(t, now);
  const pending = new Map(readDashboardPendingCollections(tenant, now).map((item) => [item.studentId, item]));
  const ready = new Set(readyWithoutExamOf(t, now).map((s) => s.profile.id));
  const lessons = lessonsByStudent(t);
  const rows = [...t.students.values()].map((student): StudentDirectoryRow => {
    const balance = computeBalance(t, student.profile.id, now);
    const row = studentRowOf(t, student, now, balance);
    const control = bookingControlOf(t, student, now, balance);
    const collection = pending.get(row.id);
    const studentLessons = lessons.get(row.id) ?? [];
    const lastLesson = studentLessons
      .filter((lesson) => lesson.status === "effectue")
      .sort((a, b) => Date.parse(b.start) - Date.parse(a.start))[0];
    // Without a schedule the package itself carries the outstanding amount.
    const unscheduled = student.installments.length ? 0 : remainingPackageAmount(student, balance);
    const nextInstallment = student.installments
      .filter((installment) => installment.status === "a_venir" && Date.parse(installment.dueAt) > now.getTime())
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
    const pipeline = pipelineStatusOf(t, student, studentLessons, now);
    return {
      ...row,
      pipeline,
      pipelineLabel: PIPELINE_LABELS[pipeline],
      lastLessonAt: lastLesson?.start ?? null,
      readyForExam: ready.has(row.id),
      completedHours: doneDrivingHours(t, row.id),
      lowCredit: control.alert,
      blocked: control.blocked,
      overdue: (collection?.overdue ?? 0) > 0,
      amountDue: showFinances ? (collection?.left ?? 0) + unscheduled : null,
      nextPaymentDueAt: nextInstallment?.dueAt ?? null,
      financer: student.profile.financer,
      nephStatus: student.profile.nephStatus,
      lastReminder: (student.journal ?? [])
        .filter((entry) => entry.category === "Relance")
        .sort((a, b) => b.date.localeCompare(a.date))[0] ?? null,
    };
  });
  rows.sort((a, b) => a.lastName.localeCompare(b.lastName, "fr"));
  return { rows, instructors: t.staff.instructors, showFinances, now: now.toISOString() };
}
