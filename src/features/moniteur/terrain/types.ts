// Shapes passed from the Terrain routes (Server Components) to their client screens, and the answers
// of the Terrain Server Actions. Kept out of actions.ts: a "use server" file only exports functions.

import type {
  ActionResult,
  FieldLesson,
  FieldStudent,
  Filiere,
  InstructorEvaluation,
  NextLessonSlots,
  RemcCode,
  StudentBalanceLight,
} from "@/lib/types";

/**
 * One of the instructor's ACTIVE students (M2), as « + RDV » lists them and as a card shows a student
 * the local copy does not hold: filière, balance light (never an amount), REMC summary.
 */
export type TerrainStudentOption = {
  id: string;
  firstName: string;
  lastName: string;
  filiere: Filiere;
  balance: StudentBalanceLight;
  /** « Dossier incomplet » (a required document missing or refused). */
  fileIncomplete: boolean;
  remc: { percent: number; competences: Array<{ code: RemcCode; label: string; percent: number }> };
};

/** The instructor as the signature pad and the SMS show them. */
export type TerrainInstructor = { id: string; firstName: string; lastName: string; teachingAuthorization: string | null; authorizationValidUntil: string | null };

/**
 * What the server knows of a lesson sheet, used until (or instead of) the tablet's local copy: the
 * lesson and its student in the snapshot's shapes (`version` is "" here: only the local copy can
 * close or cancel), the starting evaluation, and whether the school's space is read-only. A page
 * kept offline by the service worker carries the values of its last online render: the local copy
 * wins whenever it holds the lesson.
 */
export type TerrainLessonServerData = {
  now: string;
  lesson: FieldLesson;
  /** Null when the student is no longer one of the instructor's active students (archived…). */
  student: FieldStudent | null;
  /** The starting evaluation (tab 3); null when the lesson's student has none to show. */
  evaluation: InstructorEvaluation | null;
  instructor: TerrainInstructor;
  readOnly: boolean;
  /** The lesson's day is outside the tablet's window (J-1 to J+7): it is closed online (émargement). */
  outsideWindow: boolean;
};

export type SlotsResult = { ok: true; data: NextLessonSlots } | { ok: false; code: string; error: string };

export type BookingResult = ActionResult<{ lesson: FieldLesson; pendingPayment: boolean }>;
