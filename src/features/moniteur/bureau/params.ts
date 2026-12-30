// URLs of the instructor's « Vue Bureau » (PC, client feedback of 23 Nov 2026, M1 / M4–M8): one
// sub-route per tab, the selection and the filters in the search params, so every state can be
// shared, reloaded and opened in a new tab. Pure: safe on the client and the server.

import type { OfficeWeekFilter, SecretariatRequestKind } from "@/lib/types";

/** Search params as a page receives them, once awaited. */
export type BureauSearchParams = Record<string, string | string[] | undefined>;

export const BUREAU_PATH = "/moniteur/bureau";
export const BUREAU_STUDENTS_PATH = "/moniteur/bureau/eleves";
export const BUREAU_EXAMS_PATH = "/moniteur/bureau/examens-blancs";
export const BUREAU_SECRETARIAT_PATH = "/moniteur/bureau/secretariat";

// Ids are opaque to the UI: only check they look like ids.
const ID_PATTERN = /^[\w:.-]{1,160}$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function first(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" ? v : null;
}

function idParam(value: string | string[] | undefined): string | null {
  const v = first(value);
  return v && ID_PATTERN.test(v) ? v : null;
}

function withParams(path: string, params: Array<[string, string | null | undefined]>, hash?: string): string {
  const search = new URLSearchParams();
  for (const [key, value] of params) if (value) search.set(key, value);
  const query = search.toString();
  return `${path}${query ? `?${query}` : ""}${hash ? `#${hash}` : ""}`;
}

// ---------------------------------------------------------------------------
// Tab 1 « Planning & préparation »: ?semaine=YYYY-MM-DD&filtre=a-preparer|cloturees&lecon=<id>

/** URL words of the week filters. */
const FILTER_PARAMS: Record<OfficeWeekFilter, string | null> = { toutes: null, a_preparer: "a-preparer", cloturees: "cloturees" };

export type WeekQuery = {
  /** Any day of the week asked (the API takes its Monday); null for this week. */
  week: string | null;
  filter: OfficeWeekFilter;
  /** The lesson chosen in the list (side panel); null when none was chosen. */
  lessonId: string | null;
};

export function parseWeekQuery(params: BureauSearchParams): WeekQuery {
  const week = first(params.semaine);
  const filterWord = first(params.filtre);
  const filter = (Object.keys(FILTER_PARAMS) as OfficeWeekFilter[]).find((f) => FILTER_PARAMS[f] === filterWord) ?? "toutes";
  return { week: week && DAY_PATTERN.test(week) ? week : null, filter, lessonId: idParam(params.lecon) };
}

/** `hash`: scrolls back to a lesson of the list (« Retour à la semaine »). */
export function planningHref(query: Partial<WeekQuery>, hash?: string): string {
  return withParams(
    BUREAU_PATH,
    [
      ["semaine", query.week],
      ["filtre", query.filter ? FILTER_PARAMS[query.filter] : null],
      ["lecon", query.lessonId],
    ],
    hash,
  );
}

/** Id of a lesson's row in the week list (anchor of « Retour à la semaine »). */
export const lessonAnchor = (lessonId: string) => `lecon-${lessonId}`;

// ---------------------------------------------------------------------------
// Tab 2 « Mes élèves »: ?q=<search>&eleve=<id>

export type StudentsQuery = { q: string; studentId: string | null };

export function parseStudentsQuery(params: BureauSearchParams): StudentsQuery {
  return { q: (first(params.q) ?? "").trim().slice(0, 80), studentId: idParam(params.eleve) };
}

export function studentsHref(query: Partial<StudentsQuery>, hash?: string): string {
  return withParams(
    BUREAU_STUDENTS_PATH,
    [
      ["q", query.q],
      ["eleve", query.studentId],
    ],
    hash,
  );
}

export const studentAnchor = (studentId: string) => `eleve-${studentId}`;

// ---------------------------------------------------------------------------
// Tab 3 « Examens blancs »: ?eleve=<id>

export function parseExamsQuery(params: BureauSearchParams): { studentId: string | null; examId: string | null } {
  return { studentId: idParam(params.eleve), examId: idParam(params.examen) };
}

/** `examId`: the exam to correct; without it, a new one. */
export function examsHref(studentId: string | null, examId: string | null = null): string {
  return withParams(BUREAU_EXAMS_PATH, [["eleve", studentId], ["examen", examId]]);
}

// ---------------------------------------------------------------------------
// Tab 4 « Disponibilités & secrétariat »: ?type=creneau|indisponibilite&eleve=<id>

const KIND_PARAMS: Record<SecretariatRequestKind, string> = { creneau_eleve: "creneau", indisponibilite: "indisponibilite" };

export type SecretariatQuery = { kind: SecretariatRequestKind; studentId: string | null };

export function parseSecretariatQuery(params: BureauSearchParams): SecretariatQuery {
  const word = first(params.type);
  return { kind: word === KIND_PARAMS.indisponibilite ? "indisponibilite" : "creneau_eleve", studentId: idParam(params.eleve) };
}

export function secretariatHref(query: Partial<SecretariatQuery>): string {
  return withParams(BUREAU_SECRETARIAT_PATH, [
    ["type", query.kind ? KIND_PARAMS[query.kind] : null],
    ["eleve", query.studentId],
  ]);
}
