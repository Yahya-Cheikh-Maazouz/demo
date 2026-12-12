import type { StudentDirectoryRow } from "@/lib/types";
import { PIPELINE_LABELS, lessonsByStudent, pipelineStatusOf, readDashboardPendingCollections, readyWithoutExamOf } from "./dashboard";
import { doneDrivingHours } from "./student-space";
import { bookingControlOf, computeBalance, studentRowOf, remainingPackageAmount, tenantState } from "./store";

export function readStudentDirectory(tenant: string, now: Date, showFinances: boolean) {
  const t = tenantState(tenant, now);
  const pending = new Map(readDashboardPendingCollections(tenant, now).map((item) => [item.studentId, item]));
  const ready = new Set(readyWithoutExamOf(t, now).map((s) => s.profile.id));
  const lessons = lessonsByStudent(t);
  const rows = [...t.students.values()].map((student): StudentDirectoryRow => {
    const balance = computeBalance(t, student.profile.id, now);
    const row = studentRowOf(t, student, now, balance);
    const control = bookingControlOf(t, student, now, balance);
    const collection = pending.get(row.id);
    // Without a schedule the package itself carries the outstanding amount.
    const unscheduled = student.installments.length ? 0 : remainingPackageAmount(student, balance);
    const pipeline = pipelineStatusOf(t, student, lessons.get(row.id) ?? [], now);
    return {
      ...row,
      pipeline,
      pipelineLabel: PIPELINE_LABELS[pipeline],
      readyForExam: ready.has(row.id),
      completedHours: doneDrivingHours(t, row.id),
      lowCredit: control.alert,
      blocked: control.blocked,
      overdue: (collection?.overdue ?? 0) > 0,
      amountDue: showFinances ? (collection?.left ?? 0) + unscheduled : null,
      financer: student.profile.financer,
      nephStatus: student.profile.nephStatus,
    };
  });
  rows.sort((a, b) => a.lastName.localeCompare(b.lastName, "fr"));
  return { rows, instructors: t.staff.instructors, showFinances };
}
