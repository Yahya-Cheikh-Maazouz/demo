// URLs of the RdvPermis view (/gestion/planning?vue=rdvpermis&onglet=…) and of the slip print page.
// Pure: safe on the client and the server.

import { dayKey } from "@/lib/format";
import type { RdvPermisBookingQuery, RdvPermisTab } from "@/lib/rdvpermis-types";

export const RDVPERMIS_TABS: ReadonlyArray<{ tab: RdvPermisTab; label: string }> = [
  { tab: "reserver", label: "Réserver" },
  { tab: "examens", label: "Mes examens" },
  { tab: "bordereaux", label: "Bordereaux" },
];

type SearchParams = Record<string, string | string[] | undefined>;

const one = (params: SearchParams, name: string) => (typeof params[name] === "string" ? (params[name] as string) : undefined);

/** `onglet` of the URL; « Réserver » by default. */
export function parseRdvPermisTab(value: unknown): RdvPermisTab {
  return RDVPERMIS_TABS.some((t) => t.tab === value) ? (value as RdvPermisTab) : "reserver";
}

/** Filters of « Réserver » as they are in the URL (the API checks them). */
export function rdvPermisQuery(params: SearchParams): RdvPermisBookingQuery {
  const clean = (value: string | undefined) => (value && /^[\w-]{1,40}$/.test(value) ? value : undefined);
  return {
    permis: clean(one(params, "permis")),
    departement: clean(one(params, "departement")),
    centre: clean(one(params, "centre")),
    semaine: clean(one(params, "semaine")),
  };
}

export function rdvPermisHref(tab: RdvPermisTab, query: RdvPermisBookingQuery = {}): string {
  const params = new URLSearchParams({ vue: "rdvpermis", onglet: tab });
  for (const key of ["permis", "departement", "centre", "semaine"] as const) {
    const value = query[key];
    if (value) params.set(key, value);
  }
  return `/gestion/planning?${params}`;
}

/** The printable slip (3 copies A4); BLANK_SLIP_ID (« vierge ») for the blank one. */
export const slipHref = (id: string) => `/gestion/planning/bordereau/${encodeURIComponent(id)}`;

export const studentFileHref = (id: string) => `/gestion/eleves/${encodeURIComponent(id)}`;

/** Day view of the planning on that day, the RDV highlighted when the agenda supports `rdv=`. */
export function planningDayHref(startIso: string, lessonId: string | null): string {
  const params = new URLSearchParams({ vue: "jour", date: dayKey(startIso) });
  if (lessonId) params.set("rdv", lessonId);
  return `/gestion/planning?${params}`;
}
