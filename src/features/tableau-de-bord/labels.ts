// Small pieces shared by the dashboard's server and client components (UI-1 blocks). Pure.

/** « 0 facture », « 1 facture », « 7 factures » (French: 0 and 1 take the singular). */
export const countOf = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** The KPI grid (D13): two columns on a phone, three from `sm`, one row of six from `xl`. */
export const KPI_GRID = "grid grid-cols-2 gap-2 sm:grid-cols-3 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none";

/** « Examens à venir » (D7): the exams of the next seven days. */
export const EXAM_WINDOW_DAYS = 7;
