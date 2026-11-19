"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import type { CodeSessionAttendance } from "@/lib/types";
import { INITIAL_CODE_ATTENDANCE_STATE } from "./action-state";
import { setCodeAttendanceAction } from "./staff-actions";

/**
 * « Présent » / « Absent » for one registered student of the attendance sheet, saved at once.
 * Two toggle buttons (aria-pressed) in a group named after the student; the choice is also said
 * in words, never by the colour alone.
 */
export function AttendanceToggle({
  sessionId,
  studentId,
  studentName,
  attendance,
}: {
  sessionId: string;
  studentId: string;
  studentName: string;
  attendance: CodeSessionAttendance | null;
}) {
  const [state, formAction] = useActionState(setCodeAttendanceAction, INITIAL_CODE_ATTENDANCE_STATE);
  return (
    <form action={formAction} className="flex flex-col items-stretch gap-1 sm:items-end">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="studentId" value={studentId} />
      <div role="group" aria-label={`Présence de ${studentName}`} className="grid grid-cols-2 gap-1 rounded-xl border border-line-strong bg-surface p-1">
        <Option value="present" current={attendance} label="Présent" icon={Check} />
        <Option value="absent" current={attendance} label="Absent" icon={X} />
      </div>
      {state.status === "error" && (
        <p key={state.attempt} role="alert" className="max-w-xs text-sm font-medium text-danger">
          {state.message}
        </p>
      )}
    </form>
  );
}

function Option({
  value,
  current,
  label,
  icon: Icon,
}: {
  value: CodeSessionAttendance;
  current: CodeSessionAttendance | null;
  label: string;
  icon: LucideIcon;
}) {
  const { pending, data } = useFormStatus();
  const selected = current === value;
  const loading = pending && data?.get("attendance") === value;
  return (
    <button
      type="submit"
      name="attendance"
      value={value}
      aria-pressed={selected}
      disabled={pending}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex h-11 min-w-28 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors disabled:cursor-wait",
        selected
          ? value === "present"
            ? "bg-success text-white"
            : "bg-danger text-white"
          : "text-ink-muted hover:bg-subtle hover:text-ink",
      )}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Icon className="size-4" aria-hidden strokeWidth={2.4} />}
      {label}
    </button>
  );
}
