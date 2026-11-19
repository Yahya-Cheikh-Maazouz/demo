import {
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  Car,
  CircleCheck,
  CircleX,
  ClipboardCheck,
  Clock,
  FileCheck,
  FileClock,
  FileX,
  GraduationCap,
  Hourglass,
  TimerOff,
  UserCheck,
  UserX,
  type LucideIcon,
} from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import type { Lesson, LessonStatus, LessonType, StudentCodeSession } from "@/lib/types";

export const LESSON_TYPE_META: Record<LessonType, { label: string; icon: LucideIcon }> = {
  conduite: { label: "Leçon de conduite", icon: Car },
  code: { label: "Leçon de code", icon: BookOpen },
  examen_blanc: { label: "Examen blanc", icon: ClipboardCheck },
  examen: { label: "Examen", icon: GraduationCap },
};

/** Lesson status colors are shared with the staff planning: keep them in sync. */
export const LESSON_STATUS_META: Record<LessonStatus, { label: string; tone: Tone; icon: LucideIcon }> = {
  a_confirmer: { label: "À confirmer", tone: "brand", icon: Hourglass },
  confirme: { label: "Confirmé", tone: "info", icon: CalendarCheck },
  effectue: { label: "Effectué", tone: "success", icon: CircleCheck },
  annule: { label: "Annulé", tone: "neutral", icon: CircleX },
  attente_paiement: { label: "En attente de paiement", tone: "warning", icon: Clock },
};

/** Short title of a row in the student's « Mes réservations » (client's mockup: « Conduite », « Examen blanc »). */
export const STUDENT_TYPE_TITLE: Record<LessonType, string> = {
  conduite: "Conduite",
  code: "Leçon de code",
  examen_blanc: "Examen blanc",
  examen: "Examen",
};

/** Title of a code session (cours de code en salle) in the student's lists. */
export const CODE_SESSION_TITLE = "Cours de code";

export type StudentStatusMeta = { label: string; tone: Tone; icon: LucideIcon };

/** « Déplacé »: the agency moved the lesson and the student has not confirmed the new time yet. */
export function isRescheduledPending(lesson: Pick<Lesson, "rescheduled">): boolean {
  return Boolean(lesson.rescheduled && lesson.rescheduled.acknowledgedAt === null);
}

/**
 * Status as the student (or the parent) reads it, from the client's documents of 18 Nov 2026.
 * « À venir »: « En attente du moniteur » (amber), « Confirmé » (green), « Déplacé » (blue),
 * « En attente de paiement ». « Historique »: « Effectué », « Absence non justifiée » (red),
 * « Annulée dans les temps » (grey, re-credited), « Annulée tardivement » (orange, hour due),
 * « Justificatif en cours d'examen » → « Annulation acceptée » (grey) or « Justificatif refusé » (red).
 * `ended`: the lesson's end has passed (a lesson still "confirme" then waits for its closure).
 */
export function studentStatusMeta(
  lesson: Pick<Lesson, "status" | "type" | "noShow" | "chargedHours" | "cancellation" | "rescheduled">,
  ended = false,
): StudentStatusMeta {
  switch (lesson.status) {
    case "a_confirmer":
      return ended
        ? { label: "Demande expirée", tone: "neutral", icon: CalendarX }
        : { label: "En attente du moniteur", tone: "warning", icon: Hourglass };
    case "confirme":
      if (ended) return { label: "En attente de clôture", tone: "neutral", icon: Clock };
      if (isRescheduledPending(lesson)) return { label: "Déplacé", tone: "info", icon: CalendarClock };
      return { label: "Confirmé", tone: "success", icon: CalendarCheck };
    case "attente_paiement":
      if (ended) return { label: "En attente de clôture", tone: "neutral", icon: Clock };
      if (isRescheduledPending(lesson)) return { label: "Déplacé", tone: "info", icon: CalendarClock };
      return { label: "En attente de paiement", tone: "warning", icon: Clock };
    case "effectue":
      return { label: "Effectué", tone: "success", icon: CircleCheck };
    case "annule":
      return cancelledStatusMeta(lesson);
  }
}

/** History badge of a cancelled lesson (see the JSDoc of Lesson.cancellation). */
function cancelledStatusMeta(lesson: Pick<Lesson, "noShow" | "chargedHours" | "cancellation">): StudentStatusMeta {
  if (lesson.noShow) return { label: "Absence non justifiée", tone: "danger", icon: UserX };
  const cancellation = lesson.cancellation;
  // Neither a no-show nor a cancellation: a request refused by the instructor or the agency.
  if (!cancellation) return { label: "Demande refusée", tone: "neutral", icon: CircleX };
  const justification = cancellation.justification;
  if (justification) {
    switch (justification.decision) {
      case "en_attente":
        return { label: "Justificatif en cours d'examen", tone: "warning", icon: FileClock };
      case "acceptee":
        return { label: "Annulation acceptée", tone: "neutral", icon: FileCheck };
      case "refusee":
        return { label: "Justificatif refusé", tone: "danger", icon: FileX };
    }
  }
  // chargedHours says what the balance counts (a late staff cancellation may be free).
  if (lesson.chargedHours) return { label: "Annulée tardivement", tone: "warning", icon: TimerOff };
  if (cancellation.late) return { label: "Annulée sans frais", tone: "neutral", icon: CircleX };
  return { label: "Annulée dans les temps", tone: "neutral", icon: CircleX };
}

/**
 * A code session the student registered to: « Inscrit » before it ends; after, « Présent » /
 * « Absent » once the attendance is taken, « Inscrit » until then.
 */
export function codeSessionStatusMeta(session: Pick<StudentCodeSession, "attendance">, ended: boolean): StudentStatusMeta {
  if (ended && session.attendance === "present") return { label: "Présent", tone: "success", icon: UserCheck };
  if (ended && session.attendance === "absent") return { label: "Absent", tone: "danger", icon: UserX };
  return { label: "Inscrit", tone: ended ? "neutral" : "success", icon: CalendarCheck };
}
