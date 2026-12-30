import { CalendarSync, CircleCheck, CircleX, FileCheck, FileX, Hourglass, TimerOff, Undo2, UserX, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import type { CancellationJustification, LateCancellationReason, Lesson } from "@/lib/types";
import { isRescheduledPending, LESSON_STATUS_META } from "../lesson-meta";

type StatusMeta = { label: string; tone: Tone; icon: LucideIcon };

export const LATE_CANCELLATION_REASON_LABELS: Record<LateCancellationReason, string> = {
  medical: "Raison médicale",
  convocation: "Convocation",
  autre: "Autre motif",
};

/** The gérant's decision on a late-cancellation proof, as the staff reads it. */
export const JUSTIFICATION_DECISION_META: Record<CancellationJustification["decision"], StatusMeta> = {
  en_attente: { label: "Justificatif à examiner", tone: "warning", icon: Hourglass },
  acceptee: { label: "Annulation acceptée", tone: "neutral", icon: FileCheck },
  refusee: { label: "Justificatif refusé", tone: "danger", icon: FileX },
};

type OutcomeLesson = Pick<Lesson, "status" | "noShow" | "excused" | "chargedHours" | "cancellation" | "rescheduled">;

/**
 * Status of a lesson as the staff reads it (student file, planning panel): a cancelled lesson says
 * how it was cancelled (in time, late, with a proof and its decision, no-show, refused request),
 * a moved lesson that the student has not seen yet says « Déplacé ». See Lesson.cancellation.
 */
export function staffLessonStatus(lesson: OutcomeLesson): StatusMeta {
  const meta = LESSON_STATUS_META[lesson.status];
  switch (lesson.status) {
    case "confirme":
    case "attente_paiement":
      return isRescheduledPending(lesson) ? { label: "Déplacé · non vu par l'élève", tone: "info", icon: CalendarSync } : meta;
    case "a_confirmer":
    case "effectue":
    case "a_replanifier":
      return meta;
    case "annule": {
      if (lesson.excused) return { label: "Absence excusée", tone: "neutral", icon: UserX };
      if (lesson.noShow) return { label: "Absence non justifiée", tone: "danger", icon: UserX };
      const cancellation = lesson.cancellation;
      // By contract, a cancelled lesson with neither noShow nor cancellation is a refused request.
      if (!cancellation) return { label: "Demande refusée", tone: "neutral", icon: CircleX };
      if (cancellation.justification) return JUSTIFICATION_DECISION_META[cancellation.justification.decision];
      if (!cancellation.late) return { label: "Annulée dans les temps", tone: "neutral", icon: Undo2 };
      return (lesson.chargedHours ?? 0) > 0
        ? { label: "Annulée tardivement", tone: "warning", icon: TimerOff }
        : { label: "Annulée tardivement · non décomptée", tone: "neutral", icon: CircleCheck };
    }
  }
}

/** Whole hours (or one decimal) between two instants, for « annulée 20 h avant la leçon ». */
export function hoursBetween(fromIso: string, toIso: string): number {
  return Math.max(0, Math.round(((Date.parse(toIso) - Date.parse(fromIso)) / 3_600_000) * 10) / 10);
}

/** "1 h recréditée" / "1,5 h recréditées" */
export const hoursWord = (hours: number, singular: string, plural: string) => (hours > 1 ? plural : singular);
