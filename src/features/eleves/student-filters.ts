// Student list filters and search, encoded in the URL (/gestion/eleves?filtre=solde&formation=AAC&q=durand). Pure.

import type { StudentRow, TrainingProfile } from "@/lib/types";

export type StudentFilter = "tous" | "solde" | "a_verifier" | "incomplet" | "archives";

export const STUDENT_FILTERS: Array<{ key: StudentFilter; label: string }> = [
  { key: "tous", label: "Tous" },
  { key: "solde", label: "Solde à surveiller" },
  { key: "a_verifier", label: "Pièces à vérifier" },
  { key: "incomplet", label: "Dossier incomplet" },
  { key: "archives", label: "Archivés" },
];

const MATCHERS: Record<StudentFilter, (row: StudentRow) => boolean> = {
  tous: (r) => !r.archived,
  solde: (r) => !r.archived && r.balance.state !== "ok",
  a_verifier: (r) => !r.archived && r.documents.toReview > 0,
  incomplet: (r) => !r.archived && r.documents.missing + r.documents.refused > 0,
  archives: (r) => r.archived,
};

/** Training profile filter (B / AAC / CS), on top of the status filter. */
export type TrainingFilter = "toutes" | TrainingProfile;

export const TRAINING_FILTERS: Array<{ key: TrainingFilter; label: string; title: string }> = [
  { key: "toutes", label: "Toutes", title: "Toutes les formations" },
  { key: "B", label: "B", title: "Formation traditionnelle (B)" },
  { key: "AAC", label: "AAC", title: "Conduite accompagnée (AAC)" },
  { key: "CS", label: "CS", title: "Conduite supervisée (CS)" },
];

export type StudentQuery = { filter: StudentFilter; training: TrainingFilter; page?: number; q: string };

export function parseStudentQuery(params: Record<string, string | string[] | undefined>): StudentQuery {
  const filter = STUDENT_FILTERS.some((f) => f.key === params.filtre) ? (params.filtre as StudentFilter) : "tous";
  const training = TRAINING_FILTERS.some((f) => f.key === params.formation) ? (params.formation as TrainingFilter) : "toutes";
  const q = typeof params.q === "string" ? params.q.slice(0, 80) : "";
  const page = Number(params.page);
  return { filter, training, q, page: Number.isSafeInteger(page) && page > 0 ? page : 1 };
}

export function studentsHref(query: StudentQuery): string {
  const params = new URLSearchParams();
  if (query.filter !== "tous") params.set("filtre", query.filter);
  if (query.training !== "toutes") params.set("formation", query.training);
  if (query.q.trim()) params.set("q", query.q.trim());
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `/gestion/eleves?${search}` : "/gestion/eleves";
}

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Name (either order), e-mail, or at least 3 digits of the NEPH or phone. Accents ignored. */
function matchesSearch(row: StudentRow, q: string): boolean {
  const needle = normalize(q.trim());
  if (!needle) return true;
  const text = normalize(`${row.firstName} ${row.lastName} ${row.lastName} ${row.firstName} ${row.email}`);
  if (text.includes(needle)) return true;
  const digits = needle.replace(/\D/g, "");
  return digits.length >= 3 && (row.neph?.includes(digits) || row.phone.replace(/\D/g, "").includes(digits));
}

const matchesTraining = (row: StudentRow, training: TrainingFilter) => training === "toutes" || row.training === training;

export function filterStudents(rows: StudentRow[], query: StudentQuery): StudentRow[] {
  return rows.filter((row) => MATCHERS[query.filter](row) && matchesTraining(row, query.training) && matchesSearch(row, query.q));
}

/** Count of each status filter, within the chosen training profile. */
export function countByFilter(rows: StudentRow[], training: TrainingFilter = "toutes"): Record<StudentFilter, number> {
  const inTraining = rows.filter((row) => matchesTraining(row, training));
  return Object.fromEntries(STUDENT_FILTERS.map(({ key }) => [key, inTraining.filter(MATCHERS[key]).length])) as Record<
    StudentFilter,
    number
  >;
}

/** Count of each training profile, within the chosen status filter. */
export function countByTraining(rows: StudentRow[], filter: StudentFilter): Record<TrainingFilter, number> {
  const inFilter = rows.filter(MATCHERS[filter]);
  return Object.fromEntries(TRAINING_FILTERS.map(({ key }) => [key, inFilter.filter((row) => matchesTraining(row, key)).length])) as Record<
    TrainingFilter,
    number
  >;
}
