import type { StudentDirectoryRow, TrainingProfile } from "@/lib/types";

export const STUDENT_FILTERS = [
  { key: "tous", label: "Tous" },
  { key: "conduite", label: "Conduite" },
  { key: "code", label: "Code de la route" },
  { key: "incomplet", label: "Dossier incomplet" },
  { key: "solde", label: "Forfait bientôt épuisé" },
  { key: "pret", label: "Prêt pour l’examen" },
  { key: "examen_planifie", label: "Examen planifié" },
  { key: "prospect", label: "Prospect" },
  { key: "archives", label: "Archivés" },
] as const;
export type StudentFilter = (typeof STUDENT_FILTERS)[number]["key"];

/** « Tous » holds every file, archived ones included; the working tabs leave the archived ones out. */
const MATCHERS: Record<StudentFilter, (row: StudentDirectoryRow) => boolean> = {
  tous: () => true,
  conduite: (row) => !row.archived && row.pipeline === "conduite",
  code: (row) => !row.archived && row.pipeline === "code",
  incomplet: (row) => !row.archived && (row.prospect || !row.neph || row.documents.validated < row.documents.total || row.contract.state !== "signe_verrouille"),
  solde: (row) => row.followUp.motives.some((m) => m.reason === "heures" || m.reason === "epuise"),
  pret: (row) => !row.archived && row.readyForExam,
  examen_planifie: (row) => !row.archived && row.pipeline === "examen_planifie",
  prospect: (row) => row.prospect,
  archives: (row) => row.archived,
};

/** The profile, with the automatic B apart (its own licence restriction). */
export type TrainingFilter = "toutes" | TrainingProfile | "BA";

export const TRAINING_FILTERS: Array<{ key: Exclude<TrainingFilter, "toutes">; label: string }> = [
  { key: "B", label: "Permis B" },
  { key: "BA", label: "Permis B automatique" },
  { key: "AAC", label: "Conduite accompagnée" },
  { key: "CS", label: "Conduite supervisée" },
];

const trainingKeyOf = (row: Pick<StudentDirectoryRow, "training" | "gearbox">) => (row.training === "B" && row.gearbox === "automatique" ? "BA" : row.training);
export const trainingLabelOf = (row: Pick<StudentDirectoryRow, "training" | "gearbox">) => TRAINING_FILTERS.find((f) => f.key === trainingKeyOf(row))!.label;

export type StudentSort = "nom" | "heures" | "solde";
export type StudentQuery = { filter: StudentFilter; training: TrainingFilter; instructor: string; financer: string; sort: StudentSort; direction: "asc" | "desc"; page?: number; q: string };

export function parseStudentQuery(params: Record<string, string | string[] | undefined>): StudentQuery {
  const filter = STUDENT_FILTERS.some((f) => f.key === params.filtre) ? (params.filtre as StudentFilter) : "tous";
  const training = TRAINING_FILTERS.some((f) => f.key === params.formation) ? (params.formation as TrainingFilter) : "toutes";
  const q = typeof params.q === "string" ? params.q.slice(0, 80) : "";
  const page = Number(params.page);
  const instructor = typeof params.moniteur === "string" ? params.moniteur : "";
  const financer = typeof params.financeur === "string" ? params.financeur : "";
  const sort = params.tri === "heures" || params.tri === "solde" ? params.tri : "nom";
  const direction = params.sens === "desc" ? "desc" : "asc";
  return { filter, training, instructor, financer, sort, direction, q, page: Number.isSafeInteger(page) && page > 0 ? page : 1 };
}

export function studentsHref(query: StudentQuery, path = "/gestion/eleves"): string {
  const params = new URLSearchParams();
  if (query.filter !== "tous") params.set("filtre", query.filter);
  if (query.training !== "toutes") params.set("formation", query.training);
  if (query.instructor) params.set("moniteur", query.instructor);
  if (query.financer) params.set("financeur", query.financer);
  if (query.sort !== "nom") params.set("tri", query.sort);
  if (query.direction !== "asc") params.set("sens", query.direction);
  if (query.q.trim()) params.set("q", query.q.trim());
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Name (either order), e-mail, or at least 3 digits of the phone or, with the right to read it, of the NEPH. */
export function matchesSearch(row: Pick<StudentDirectoryRow, "firstName" | "lastName" | "email" | "phone" | "neph">, q: string, withNeph: boolean): boolean {
  const needle = normalize(q.trim());
  if (!needle) return true;
  const text = normalize(`${row.firstName} ${row.lastName} ${row.lastName} ${row.firstName} ${row.email}`);
  if (text.includes(needle)) return true;
  const digits = needle.replace(/\D/g, "");
  return digits.length >= 3 && ((withNeph && row.neph?.includes(digits)) || row.phone.replace(/\D/g, "").includes(digits));
}

/** Tab, filters and search together, then the sort: pagination and export both start from here. */
export function selectStudents(rows: StudentDirectoryRow[], query: StudentQuery, withNeph: boolean): StudentDirectoryRow[] {
  const direction = query.direction === "asc" ? 1 : -1;
  const byName = (a: StudentDirectoryRow, b: StudentDirectoryRow) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "fr");
  return rows
    .filter((row) =>
      MATCHERS[query.filter](row) &&
      (query.training === "toutes" || trainingKeyOf(row) === query.training) &&
      (!query.instructor || (row.referent?.id ?? "non_affecte") === query.instructor) &&
      (!query.financer || row.financer === query.financer) &&
      matchesSearch(row, query.q, withNeph))
    .sort((a, b) =>
      (query.sort === "heures"
        ? direction * (a.completedHours - b.completedHours)
        : query.sort === "solde"
          ? direction * ((a.amountDue ?? -1) - (b.amountDue ?? -1))
          : direction * byName(a, b)) || byName(a, b));
}

export const countStudents = (rows: StudentDirectoryRow[], filter: StudentFilter) => rows.filter(MATCHERS[filter]).length;
export const filterCount = (query: StudentQuery) => [query.training !== "toutes", query.instructor, query.financer].filter(Boolean).length;
