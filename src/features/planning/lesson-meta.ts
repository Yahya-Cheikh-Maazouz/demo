import {
  BookOpen,
  BriefcaseBusiness,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  CarFront,
  CircleCheck,
  CircleMinus,
  CircleX,
  Clipboard,
  Clock,
  createLucideIcon,
  FileCheck,
  FileClock,
  FileX,
  GraduationCap,
  Hourglass,
  TimerOff,
  UserCheck,
  Users,
  UserX,
  type LucideIcon,
} from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import type { Lesson, LessonStatus, LessonType, StudentCodeSession } from "@/lib/types";

/** Checkered flag of the mock exam, as in the client's app (lucide has none). */
export const FlagCheckered = createLucideIcon("flag-checkered", [
  ["path", { d: "M4 22V3", key: "pole" }],
  ["rect", { x: "4", y: "3", width: "16", height: "10", rx: "1", key: "cloth" }],
  ["path", { d: "M4 3h4v5H4zM12 3h4v5h-4zM8 8h4v5H8zM16 8h4v5h-4z", fill: "currentColor", stroke: "none", key: "squares" }],
]);

export const LESSON_TYPE_META: Record<LessonType, { label: string; icon: LucideIcon }> = {
  conduite: { label: "Leçon de conduite", icon: CarFront },
  code: { label: "Leçon de code", icon: BookOpen },
  examen_blanc: { label: "Examen blanc", icon: FlagCheckered },
  examen: { label: "Examen", icon: GraduationCap },
  evaluation: { label: "Évaluation", icon: Clipboard },
  rdv_pedagogique: { label: "Rendez-vous pédagogique", icon: Users },
  administration: { label: "Rendez-vous administratif", icon: BriefcaseBusiness },
};

/** Lesson status colors are shared with the staff planning: keep them in sync. */
export const LESSON_STATUS_META: Record<LessonStatus, { label: string; tone: Tone; icon: LucideIcon }> = {
  a_confirmer: { label: "À confirmer", tone: "brand", icon: Hourglass },
  confirme: { label: "Confirmé", tone: "info", icon: CalendarCheck },
  effectue: { label: "Effectué", tone: "success", icon: CircleCheck },
  annule: { label: "Annulé", tone: "neutral", icon: CircleMinus },
  attente_paiement: { label: "En attente de paiement", tone: "warning", icon: Clock },
  a_replanifier: { label: "À replanifier", tone: "warning", icon: CalendarClock },
};

/** Short title of a row in the student's « Mes réservations » (client's mockup: « Conduite », « Examen blanc »). */
export const STUDENT_TYPE_TITLE: Record<LessonType, string> = {
  conduite: "Conduite",
  code: "Leçon de code",
  examen_blanc: "Examen blanc",
  examen: "Examen",
  evaluation: "Évaluation",
  rdv_pedagogique: "Rendez-vous pédagogique",
  administration: "Rendez-vous administratif",
};

/** Title of a code session (cours de code en salle) in the student's lists. */
export const CODE_SESSION_TITLE = "Cours de code";

/** `hint`: one sentence that explains the status, shown next to the badge (never inside it). */
export type StudentStatusMeta = { label: string; tone: Tone; icon: LucideIcon; hint?: string };

/**
 * « Prochaine leçon » (home of the student and of the parent, reminders): the first upcoming lesson
 * whose time still holds, never one the school took out of the planning (« À replanifier »).
 */
export function nextScheduledLesson<T extends Pick<Lesson, "status">>(upcoming: readonly T[]): T | null {
  return upcoming.find((l) => l.status !== "a_replanifier") ?? null;
}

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
  lesson: Pick<Lesson, "status" | "type" | "noShow" | "excused" | "chargedHours" | "cancellation" | "rescheduled">,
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
    case "a_replanifier":
      // Displaced by an unavailability of the school (vehicle, instructor, agency): the school
      // re-plans it (even once its old time has passed); nothing is counted meanwhile.
      return { label: "À replanifier", tone: "warning", icon: CalendarClock, hint: "L'auto-école vous propose bientôt un nouvel horaire." };
  }
}

/** History badge of a cancelled lesson (see the JSDoc of Lesson.cancellation). */
function cancelledStatusMeta(lesson: Pick<Lesson, "noShow" | "excused" | "chargedHours" | "cancellation">): StudentStatusMeta {
  if (lesson.excused) return { label: "Absence excusée", tone: "neutral", icon: UserX };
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
