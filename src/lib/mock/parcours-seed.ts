// Training profiles (formation B traditionnelle, AAC, CS) in the mock of the backend: the rules
// that every space shares (licence label, minimum hours, phase), the record kept per student, and
// the demo data of the AAC and CS students.
//
// Like guardian.ts, this file only imports types from store.ts, so the store can call it while it
// seeds a school (no import cycle). Reads and writes live in parcours.ts.
//
// Source: the client's PDF « Profils de l'élève : formation B traditionnelle & formation AAC/CS ».
// - Minimum practical training: 20 h in a manual car (BM), 15 h of them on roads open to traffic;
//   13 h in an automatic car (BA).
// - Before leaving with an accompagnateur (AAC / CS): code (ETG), C1 to C4 validated, the AFFI
//   delivered and signed by the instructor, then a 2-hour rendez-vous préalable with the
//   instructor and an accompagnateur. The log book opens with the AFFI.
// - Open roads: every lesson counts as given on roads open to traffic unless its id is in
//   `offRoadLessonIds` (a lesson on a private track). The instructor will mark such lessons later;
//   today only the seed does.

import { dayKey, formatDate, formatDuration } from "@/lib/format";
import { parisTime, parisWeekday } from "@/lib/paris-time";
import type {
  Accompagnateur,
  AffiRecord,
  Instructor,
  Lesson,
  ParcoursLessonKind,
  RdvPrealableRecord,
  TrainingGearbox,
  TrainingHours,
  TrainingPhase,
  TrainingProfile,
  TrainingReview,
} from "@/lib/types";
import { countsHours } from "@/lib/planning-motifs";
import type { StudentRecord, TenantState } from "./store";
import { instructorUnavailable } from "./unavailability";

export const TRAINING_PROFILES: TrainingProfile[] = ["B", "AAC", "CS"];
export const GEARBOXES: TrainingGearbox[] = ["manuelle", "automatique"];

/** Minimum hours of practical training, and of them on roads open to traffic (BM only). */
export const MINIMUM_HOURS: Record<TrainingGearbox, { total: number; openRoad: number | null }> = {
  manuelle: { total: 20, openRoad: 15 },
  automatique: { total: 13, openRoad: null },
};

/** Youngest age of each profile: AAC from 15, CS from 18. */
export const MINIMUM_AGE: Record<TrainingProfile, number> = { B: 15, AAC: 15, CS: 18 };

/** The rendez-vous préalable lasts 2 hours. */
export const RDV_PREALABLE_HOURS = 2;


/** Kinds recorded on a driving lesson of the AAC / CS track (the others are derived). */
export type RecordedLessonKind = Extract<ParcoursLessonKind, "conduite_accompagnateur" | "rdv_prealable" | "rdv_pedagogique">;

/** What the school records on a student's training, besides the profile and the gearbox. */
export type TrackRecord = {
  codeObtainedAt: string | null;
  accompagnateurs: Accompagnateur[];
  affi: AffiRecord | null;
  /** Replaced versions of the AFFI, oldest first. */
  affiHistory?: AffiRecord[];
  /** End-of-training reviews, oldest first. */
  reviews?: TrainingReview[];
  reviewRequest?: { at: string; by: string } | null;
  rdvPrealable: RdvPrealableRecord | null;
  lessonKinds: Record<string, RecordedLessonKind>;
  offRoadLessonIds: string[];
  /** School-side target dates for the steps shown on the student's livret. */
  plannedStepDates?: Partial<Record<import("@/lib/types").TrainingStepId, string>>;
};

const EMPTY_TRACK: TrackRecord = Object.freeze({
  codeObtainedAt: null,
  accompagnateurs: Object.freeze([]) as unknown as Accompagnateur[],
  affi: null,
  rdvPrealable: null,
  lessonKinds: Object.freeze({}) as Record<string, RecordedLessonKind>,
  offRoadLessonIds: Object.freeze([]) as unknown as string[],
  plannedStepDates: Object.freeze({}),
});

/** The student's record, or an empty one (read-only: do not mutate). */
export function trackOf(s: StudentRecord): TrackRecord {
  return s.track ?? EMPTY_TRACK;
}

/** The student's record, created on the first write. */
export function ensureTrack(s: StudentRecord): TrackRecord {
  s.track ??= { codeObtainedAt: null, accompagnateurs: [], affi: null, rdvPrealable: null, lessonKinds: {}, offRoadLessonIds: [], plannedStepDates: {} };
  s.track.plannedStepDates ??= {};
  return s.track;
}

/** Next free id of an accompagnateur of the student ("acc-s-lea-3"). */
export function nextAccompagnateurId(s: StudentRecord): string {
  const prefix = `acc-${s.profile.id}-`;
  const numbers = trackOf(s).accompagnateurs.map((a) => (a.id.startsWith(prefix) ? Number(a.id.slice(prefix.length)) : 0));
  return `${prefix}${Math.max(0, ...numbers.filter(Number.isFinite)) + 1}`;
}

/**
 * AAC / CS: the legal guardian of a minor is the natural first accompagnateur. Added once, while
 * the student has none (the school then completes or changes the list). True when added.
 */
export function welcomeGuardianAsAccompagnateur(s: StudentRecord): boolean {
  const guardian = s.profile.legalGuardian;
  if (s.profile.training === "B" || !s.profile.isMinor || !guardian || trackOf(s).accompagnateurs.length > 0) return false;
  const id = nextAccompagnateurId(s);
  ensureTrack(s).accompagnateurs.push({ id, name: guardian.name, relationship: "Représentant légal", phone: guardian.phone });
  return true;
}

/** "B · Boîte manuelle", "B · Conduite accompagnée · Boîte manuelle", "B · Conduite supervisée · Boîte automatique". */
export function licenceLabel(profile: TrainingProfile, gearbox: TrainingGearbox): string {
  const box = gearbox === "automatique" ? "Boîte automatique" : "Boîte manuelle";
  if (profile === "AAC") return `B · Conduite accompagnée · ${box}`;
  if (profile === "CS") return `B · Conduite supervisée · ${box}`;
  return `B · ${box}`;
}

export function phaseOf(s: StudentRecord): TrainingPhase {
  return s.profile.training !== "B" && trackOf(s).affi ? "accompagnement" : "formation_initiale";
}

/** A lesson of the formation initiale: up to the Paris day of the AFFI (any day before it). */
export function beforeAffi(lesson: Lesson, affi: AffiRecord | null): boolean {
  return !affi || dayKey(lesson.start) <= dayKey(affi.validatedAt);
}

/**
 * Done practical lessons of the formation initiale (the appointments of phase 2 excluded), up to
 * `affi`. An absence is a cancelled lesson, even debited: never practice.
 */
export function initialTrainingLessons(t: TenantState, s: StudentRecord, affi = trackOf(s).affi): Lesson[] {
  const track = trackOf(s);
  return t.lessons.filter(
    (l) =>
      l.studentId === s.profile.id &&
      l.status === "effectue" &&
      // Practical training with an instructor: the driving motifs (Conduite, Examen blanc, with or without Code).
      countsHours(l) &&
      track.lessonKinds[l.id] !== "rdv_prealable" &&
      track.lessonKinds[l.id] !== "rdv_pedagogique" &&
      beforeAffi(l, affi),
  );
}

/** Why the AFFI must be looked at again: a lesson it counted has changed since. Computed, never stored. */
export function affiRevision(t: TenantState, s: StudentRecord): string | null {
  const counted = new Map(initialTrainingLessons(t, s).map((l) => [l.id, l.durationHours]));
  const changed = (trackOf(s).affi?.lessons ?? []).filter((l) => counted.get(l.id) !== l.hours);
  if (changed.length === 0) return null;
  return changed
    .map((l) => {
      const now = counted.get(l.id);
      return `Séance du ${formatDate(l.start)} : ${formatDuration(l.hours)} sur l'attestation, ${now === undefined ? "elle n'est plus comptée" : `${formatDuration(now)} aujourd'hui`}.`;
    })
    .join(" ");
}

/** An AFFI to revise closes nothing: the lessons done since count too. */
export const openAffi = (t: TenantState, s: StudentRecord) => (affiRevision(t, s) ? null : trackOf(s).affi);

/** False for a track or a gearbox without a rule: no minimum is guessed. */
export const hasTrainingRule = (s: StudentRecord) => TRAINING_PROFILES.includes(s.profile.training) && Object.hasOwn(MINIMUM_HOURS, s.profile.gearbox);

export function trainingHours(t: TenantState, s: StudentRecord): TrainingHours {
  const minimum = hasTrainingRule(s) ? MINIMUM_HOURS[s.profile.gearbox] : { total: 0, openRoad: null };
  const lessons = initialTrainingLessons(t, s, openAffi(t, s));
  const offRoad = new Set(trackOf(s).offRoadLessonIds);
  // To the minute: 19 h 59 is not 20 h, and a sum of fractions must reach 20 exactly.
  const sum = (list: Lesson[]) => list.reduce((total, l) => total + Math.round(l.durationHours * 60), 0) / 60;
  return {
    done: sum(lessons),
    required: minimum.total,
    openRoad: minimum.openRoad === null ? null : sum(lessons.filter((l) => !offRoad.has(l.id))),
    requiredOpenRoad: minimum.openRoad,
  };
}

/** Line of the "Mes parcours / Mes trajets" table. */
export function lessonKindOf(s: StudentRecord, lesson: Lesson): ParcoursLessonKind {
  if (lesson.type === "examen_blanc") return "examen_blanc";
  const track = trackOf(s);
  const recorded = track.lessonKinds[lesson.id];
  if (recorded) return recorded;
  return s.profile.training !== "B" && !beforeAffi(lesson, track.affi) ? "conduite_supplementaire" : "conduite";
}

// ---------------------------------------------------------------------------
// Seed

type TrackFixture = {
  studentId: string;
  /** Days before today. */
  codeObtainedDaysAgo: number;
  accompagnateurs: Array<Omit<Accompagnateur, "id">>;
  /** C1 to C4 in %, and the instructor's last comment. */
  livret: { progress: [number, number, number, number]; note: string };
  /** Formation initiale with the referent: one 2 h lesson on each of these days (before the generated timetable), at `historyHour`. */
  historyDays: number[];
  /** Free of the generated timetable (it starts 21 days ago) and of the scripted lessons (8:00, 18:00). */
  historyHour: number;
  /** Index in `historyDays` of a lesson given on a private track (not on open roads). */
  offRoadIndex?: number;
  /** Index in `historyDays` of a lesson an accompagnateur attended. */
  withAccompagnateurIndex?: number;
  /** A 2 h driving lesson with the referent today (or on the next working day), not done yet. */
  todayLesson?: boolean;
  /** AFFI and rendez-vous préalable already done, `daysAgo` before today. */
  affi?: { daysAgo: number; rdvPrealableDaysAgo: number };
  /** Done 2 h driving lessons with the referent after the AFFI ("Leçon de conduite supplémentaire"), days before today, at `historyHour`. */
  afterAffiDays?: number[];
};

/**
 * Léa Fontaine (minor, AAC): code obtained, C1–C3 validated and C4 nearly, 20 h done, the AFFI not
 * yet validated, and a lesson with Sophie today so the instructor can validate it during the demo.
 * Nina Petit (adult, CS): AFFI and rendez-vous préalable done six weeks ago (the log book has data),
 * then a lesson "supplémentaire" with Sophie (s-nina-ap-01) the instructor can mark as a rendez-vous pédagogique.
 */
const TRACK_FIXTURES: Record<string, TrackFixture[]> = {
  dupont: [
    {
      studentId: "s-lea",
      codeObtainedDaysAgo: 45,
      accompagnateurs: [
        { name: "Nathalie Fontaine", relationship: "Mère", phone: "06 61 30 42 88" },
        { name: "Olivier Fontaine", relationship: "Père", phone: "06 72 18 55 40" },
      ],
      livret: {
        progress: [88, 82, 78, 70],
        note: "Très bonne maîtrise du véhicule. Encore un peu d'autonomie à gagner sur un trajet complet (C4) avant l'AFFI.",
      },
      historyDays: [-58, -54, -50, -47, -43, -40, -36, -33, -29, -25],
      historyHour: 10,
      offRoadIndex: 0,
      withAccompagnateurIndex: 8,
      todayLesson: true,
    },
    {
      studentId: "s-nina",
      codeObtainedDaysAgo: 95,
      accompagnateurs: [{ name: "Marc Petit", relationship: "Père", phone: "06 45 12 78 90" }],
      livret: {
        progress: [96, 92, 88, 84],
        note: "Conduite sûre et autonome. Profitez de la conduite supervisée pour varier les trajets.",
      },
      historyDays: [-110, -103, -96, -89, -82, -75, -68, -61, -54, -47],
      historyHour: 14,
      affi: { daysAgo: 44, rdvPrealableDaysAgo: 40 },
      afterAffiDays: [-30],
    },
  ],
};

/** Today's lesson: the first of these hours where the referent, the student and a car are free. */
const TODAY_HOURS = [10, 15, 8, 16];

const HOUR_MS = 3_600_000;

function overlaps(l: { start: string; end: string }, start: number, end: number): boolean {
  return Date.parse(l.start) < end && Date.parse(l.end) > start;
}

/** A driving lesson with the referent if the instructor, the student and a car of the gearbox are free. */
function placeLesson(
  t: TenantState,
  s: StudentRecord,
  input: { id: string; start: Date; hours: number; status: Lesson["status"]; instructor: Instructor },
): Lesson | null {
  const start = input.start.getTime();
  const end = start + input.hours * HOUR_MS;
  const busy = t.lessons.some(
    (l) => l.status !== "annule" && overlaps(l, start, end) && (l.instructor?.id === input.instructor.id || l.studentId === s.profile.id),
  );
  const onLeave = instructorUnavailable(t, input.instructor.id, start, end);
  const vehicle = t.staff.vehicles.find(
    (v) => v.gearbox === s.profile.gearbox && !t.lessons.some((l) => l.status !== "annule" && l.vehicle?.id === v.id && overlaps(l, start, end)),
  );
  if (busy || onLeave || !vehicle) return null;
  const lesson: Lesson = {
    id: input.id,
    studentId: s.profile.id,
    type: "conduite",
    status: input.status,
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    durationHours: input.hours,
    instructor: input.instructor,
    vehicle,
    meetingPoint: t.staff.meetingPoints[input.instructor.id] ?? t.staff.agency,
    freeCancellationUntil: new Date(start - t.settings.rules.booking.freeCancellationHours * HOUR_MS).toISOString(),
  };
  t.lessons.push(lesson);
  return lesson;
}

/** Day offset that is not a Sunday (the school is closed). */
function workday(now: Date, offset: number, direction: 1 | -1): number {
  return parisWeekday(now, offset) === 0 ? offset + direction : offset;
}

/**
 * Called once by store.ts when the school's state is created, after the scripted lessons and
 * before the generated timetable (which then avoids these lessons) and the payments (which cover
 * them). The other students get their code status only: obtained 35 days after enrolment for
 * those enrolled at least 50 days ago (none for the scripted students, who take code lessons).
 */
export function seedTrainingTracks(
  t: TenantState,
  fixtures: Array<{ id: string; enrolledDaysAgo: number; scripted?: boolean }>,
  now: Date,
): void {
  for (const f of fixtures) {
    const s = t.students.get(f.id);
    if (!s || f.scripted || f.enrolledDaysAgo < 50) continue;
    ensureTrack(s).codeObtainedAt = parisTime(now, -f.enrolledDaysAgo + 35, 9).toISOString();
  }

  for (const fixture of TRACK_FIXTURES[t.slug] ?? []) {
    const s = t.students.get(fixture.studentId);
    if (!s) continue;
    const referent = s.profile.referentInstructor;
    const track = ensureTrack(s);
    track.codeObtainedAt = parisTime(now, -fixture.codeObtainedDaysAgo, 9).toISOString();
    track.accompagnateurs = fixture.accompagnateurs.map((a, i) => ({ id: `acc-${s.profile.id}-${i + 1}`, ...a }));

    const history = fixture.historyDays
      .map((day, i) =>
        placeLesson(t, s, {
          id: `${s.profile.id}-fi-${String(i + 1).padStart(2, "0")}`,
          start: parisTime(now, workday(now, day, -1), fixture.historyHour),
          hours: 2,
          status: "effectue",
          instructor: referent,
        }),
      )
      .filter((l): l is Lesson => l !== null);
    const at = (index: number | undefined) => (index === undefined ? undefined : history[index]);
    const offRoad = at(fixture.offRoadIndex);
    if (offRoad) track.offRoadLessonIds.push(offRoad.id);
    const withAccompagnateur = at(fixture.withAccompagnateurIndex);
    if (withAccompagnateur) track.lessonKinds[withAccompagnateur.id] = "conduite_accompagnateur";

    const last = history.at(-1);
    s.livret = {
      progress: [...fixture.livret.progress],
      feedback: last ? [{ text: fixture.livret.note, author: `${referent.firstName} ${referent.lastName}`, at: last.end }] : [],
    };

    if (fixture.todayLesson) {
      const day = workday(now, 0, 1);
      for (const hour of TODAY_HOURS) {
        const placed = placeLesson(t, s, { id: `${s.profile.id}-j0`, start: parisTime(now, day, hour), hours: 2, status: "confirme", instructor: referent });
        if (placed) break;
      }
    }

    if (fixture.affi) {
      const lessons = history;
      const competences = fixture.livret.progress;
      const done = lessons.reduce((sum, l) => sum + l.durationHours, 0);
      const minimum = MINIMUM_HOURS[s.profile.gearbox];
      const validatedAt = parisTime(now, workday(now, -fixture.affi.daysAgo, -1), 12, 15).toISOString();
      track.affi = {
        validatedAt,
        instructor: referent,
        prerequisites: {
          codeObtainedAt: track.codeObtainedAt,
          competences: COMPETENCE_LABELS.map(([code, label], i) => ({ code, label, progress: competences[i], status: "acquis" as const })),
          hours: {
            done,
            required: minimum.total,
            openRoad: minimum.openRoad === null ? null : done - lessons.filter((l) => track.offRoadLessonIds.includes(l.id)).reduce((sum, l) => sum + l.durationHours, 0),
            requiredOpenRoad: minimum.openRoad,
          },
        },
        signatureDataUrl: SEED_SIGNATURE,
        version: 1,
        lessons: lessons.map((l) => ({ id: l.id, start: l.start, hours: l.durationHours })),
      };
      const review = { id: `bilan-${s.profile.id}-1`, at: validatedAt, instructor: referent, favorable: true };
      track.affi.prerequisites.review = review;
      track.reviews = [{ ...review, comment: "Conduite autonome et prudente sur tous les parcours travaillés." }];
      const rdv = placeLesson(t, s, {
        id: `${s.profile.id}-rdv-prealable`,
        start: parisTime(now, workday(now, -fixture.affi.rdvPrealableDaysAgo, -1), fixture.historyHour),
        hours: RDV_PREALABLE_HOURS,
        status: "effectue",
        instructor: referent,
      });
      for (const [i, day] of (fixture.afterAffiDays ?? []).entries()) {
        placeLesson(t, s, {
          id: `${s.profile.id}-ap-${String(i + 1).padStart(2, "0")}`,
          start: parisTime(now, workday(now, day, -1), fixture.historyHour),
          hours: 2,
          status: "effectue",
          instructor: referent,
        });
      }
      if (rdv) {
        track.lessonKinds[rdv.id] = "rdv_prealable";
        track.rdvPrealable = {
          date: rdv.start,
          durationHours: rdv.durationHours,
          instructor: referent,
          accompagnateur: track.accompagnateurs[0]?.name ?? "",
          lessonId: rdv.id,
          recordedAt: rdv.end,
        };
      }
    }
  }
}

/** Same labels as the livret (student-space.ts), for the AFFI snapshot of the seed. */
const COMPETENCE_LABELS: Array<["C1" | "C2" | "C3" | "C4", string]> = [
  ["C1", "Maîtriser le véhicule"],
  ["C2", "Appréhender la route"],
  ["C3", "Partager la route"],
  ["C4", "Pratiquer en autonomie"],
];

/** Stands for the signature drawn on the phone (seed only: the real ones are PNG). */
const SEED_SIGNATURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 90"><path d="M12 62c18-40 30-46 34-30s-8 38 2 34 20-42 30-40-4 34 6 33 16-24 26-22 2 18 12 16 18-20 30-18 6 14 18 12 22-10 40-12" fill="none" stroke="#11211e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
)}`;
