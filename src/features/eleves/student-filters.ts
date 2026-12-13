import { STUDENT_CONTRACT_STATE_LABELS } from "@/lib/contract-rules";
import type { StudentDirectoryRow, TrainingProfile } from "@/lib/types";

export const STUDENT_FILTERS = [
  { key: "tous", label: "Tous" },
  { key: "conduite", label: "Conduite" },
  { key: "code", label: "Code de la route" },
  { key: "incomplet", label: "Dossier incomplet" },
  { key: "solde", label: "Forfait bientôt épuisé" },
  { key: "pret", label: "Prêt pour l’examen" },
  { key: "examen_planifie", label: "Examen planifié" },
  { key: "archives", label: "Archivés" },
] as const;
export type StudentFilter = (typeof STUDENT_FILTERS)[number]["key"];

export function administrativeReasons(row: StudentDirectoryRow): string[] {
  const reasons: string[] = [];
  if (row.contract.state !== "signe_verrouille") reasons.push(STUDENT_CONTRACT_STATE_LABELS[row.contract.state]);
  const missing = row.documents.missing;
  if (missing) reasons.push(missing === 1 ? "1 pièce manquante" : `${missing} pièces manquantes`);
  const refused = row.documents.refused;
  if (refused) reasons.push(refused === 1 ? "1 pièce à remplacer" : `${refused} pièces à remplacer`);
  const review = row.documents.toReview;
  if (review) reasons.push(review === 1 ? "1 pièce à contrôler" : `${review} pièces à contrôler`);
  if (!row.neph) reasons.push(row.nephStatus === "a_demander" ? "ANTS à demander" : "NEPH en attente");
  return reasons;
}

const MATCHERS: Record<StudentFilter, (row: StudentDirectoryRow) => boolean> = {
  tous: () => true,
  conduite: (row) => row.pipeline === "conduite",
  code: (row) => row.pipeline === "code",
  incomplet: (row) => administrativeReasons(row).length > 0,
  solde: (row) => row.lowCredit,
  pret: (row) => row.readyForExam,
  examen_planifie: (row) => row.pipeline === "examen_planifie",
  archives: () => true,
};

/** Training profile filter (B / AAC / CS), on top of the status filter. */
export type TrainingFilter = "toutes" | TrainingProfile;

export const TRAINING_FILTERS: Array<{ key: TrainingFilter; label: string; title: string }> = [
  { key: "toutes", label: "Toutes", title: "Toutes les formations" },
  { key: "B", label: "B", title: "Formation traditionnelle (B)" },
  { key: "AAC", label: "AAC", title: "Conduite accompagnée (AAC)" },
  { key: "CS", label: "CS", title: "Conduite supervisée (CS)" },
];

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

export function studentsHref(query: StudentQuery): string {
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
  return search ? `/gestion/eleves?${search}` : "/gestion/eleves";
}

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Name (either order), e-mail, or at least 3 digits of the NEPH or phone. Accents ignored. */
function matchesSearch(row: StudentDirectoryRow, q: string): boolean {
  const needle = normalize(q.trim());
  if (!needle) return true;
  const text = normalize(`${row.firstName} ${row.lastName} ${row.lastName} ${row.firstName} ${row.email}`);
  if (text.includes(needle)) return true;
  const digits = needle.replace(/\D/g, "");
  return digits.length >= 3 && (row.neph?.includes(digits) || row.phone.replace(/\D/g, "").includes(digits));
}

export function filterStudents(rows: StudentDirectoryRow[], query: StudentQuery): StudentDirectoryRow[] {
  return rows.filter((row) =>
    row.archived === (query.filter === "archives") && MATCHERS[query.filter](row) &&
    (query.training === "toutes" || row.training === query.training) &&
    (!query.instructor || (row.referent?.id ?? "non_affecte") === query.instructor) &&
    (!query.financer || row.financer === query.financer) &&
    matchesSearch(row, query.q)
  );
}
