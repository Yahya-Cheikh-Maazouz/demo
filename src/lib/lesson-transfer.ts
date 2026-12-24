// « Transférer des élèves »: the lessons of an absent instructor given to another one. Shared types.

export type TransferInput = {
  /** The absent instructor. */
  fromId: string;
  toId: string;
  /** Paris days, both included. */
  start: string;
  end: string;
  /** Null: every student concerned. */
  studentIds: string[] | null;
  /** Lesson → another instructor than `toId`, to settle a conflict. */
  choices: Record<string, string>;
  /** Lessons left to the absent instructor. */
  excluded: string[];
};

/** « temporaire »: the referent stays; « definitif »: the replacement becomes the referent of the students chosen. */
export type TransferMode = "temporaire" | "definitif";

export type TransferLesson = {
  id: string;
  studentId: string;
  studentName: string;
  start: string;
  end: string;
  motifs: string;
  place: string;
  excluded: boolean;
  instructorId: string;
  instructor: string;
  vehicle: string | null;
  /** Why it cannot be transferred as it is; empty: free. */
  issues: string[];
  /** Other instructors free and qualified for this lesson. */
  others: Array<{ id: string; name: string }>;
};

export type TransferPlan = {
  /** Every student with a lesson to come in the period, selected or not. */
  students: Array<{ id: string; name: string; lessons: number }>;
  lessons: TransferLesson[];
  /** Lessons of the period already started, done or signed: they never move. */
  kept: number;
};

export type AccessState = "valide" | "expire" | "retire";
export type AccessLink = { path: string; role: "moniteur" | "eleve"; name: string; lessons: number; expiresAt: string; state: AccessState };
export type TransferView = { id: string; at: string; by: string; from: string; to: string; mode: TransferMode; start: string; end: string; lessons: number; links: AccessLink[] };

/** What a personal link shows once the server has checked who opens it. */
export type AccessLesson = { id: string; start: string; end: string; motifs: string; place: string; vehicle: string | null; who: string; started: boolean; done: boolean };
export type OpenedAccess = { state: "valide"; expiresAt: string; from: string; lessons: AccessLesson[] } | { state: "expire" | "retire" | "refuse" };
