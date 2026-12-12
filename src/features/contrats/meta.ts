// Routes, status wording and list query of the training contracts (staff side). Pure: safe on the
// client and the server. Labels come from @/lib/contract-rules; this file adds the tone and the
// icon of each status (never the colour alone) and the URLs of the wizard.

import {
  Ban,
  CircleCheck,
  FilePen,
  FilePlus2,
  Lock,
  PenLine,
  type LucideIcon,
} from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import { CONTRACT_STATUS_LABELS, CONTRACT_STEPS, STUDENT_CONTRACT_STATE_LABELS } from "@/lib/contract-rules";
import { formatDate } from "@/lib/format";
import type { ContractListQuery, ContractStatus, ContractStepId, StudentContractSummary } from "@/lib/types";

export const CONTRACTS_PATH = "/gestion/administratif/contrats";

/** A contract id as the API gives it ("ctr-dupont-3"): anything else never reaches the API. */
export const CONTRACT_ID_PATTERN = /^[\w-]{1,80}$/;

/** The wizard, on a step (`?etape=`) and optionally an anchor (a rubric). */
export function contractHref(id: string, step?: ContractStepId, anchor?: string): string {
  const base = `${CONTRACTS_PATH}/${encodeURIComponent(id)}`;
  return `${base}${step ? `?etape=${step}` : ""}${anchor ? `#${anchor}` : ""}`;
}

/** « Aperçu du contrat »: the A4 document (built by the document screen). */
export function contractDocumentHref(id: string): string {
  return `${CONTRACTS_PATH}/${encodeURIComponent(id)}/document`;
}

/** « Proposer un avenant » (built by the avenant screen). */
export function contractAmendmentHref(id: string): string {
  return `${CONTRACTS_PATH}/${encodeURIComponent(id)}/avenant`;
}

/** Anchor of a rubric inside its step (« Compléter » links of the side panel). */
export function rubricAnchor(rubric: string): string {
  return `rubrique-${rubric}`;
}

export function isStepId(value: unknown): value is ContractStepId {
  return typeof value === "string" && CONTRACT_STEPS.some((s) => s.id === value);
}

export function stepIndex(step: ContractStepId): number {
  return CONTRACT_STEPS.findIndex((s) => s.id === step);
}

export function previousStep(step: ContractStepId): ContractStepId | null {
  const i = stepIndex(step);
  return i > 0 ? CONTRACT_STEPS[i - 1].id : null;
}

export function nextStep(step: ContractStepId): ContractStepId | null {
  const i = stepIndex(step);
  return i >= 0 && i < CONTRACT_STEPS.length - 1 ? CONTRACT_STEPS[i + 1].id : null;
}

type StatusMeta = { label: string; tone: Tone; icon: LucideIcon };

/** Every status carries a word and an icon, never only a colour. */
export const CONTRACT_STATUS_META: Record<ContractStatus, StatusMeta> = {
  brouillon: { label: CONTRACT_STATUS_LABELS.brouillon, tone: "neutral", icon: PenLine },
  a_signer: { label: CONTRACT_STATUS_LABELS.a_signer, tone: "warning", icon: FilePen },
  signe_verrouille: { label: CONTRACT_STATUS_LABELS.signe_verrouille, tone: "success", icon: Lock },
  annule: { label: CONTRACT_STATUS_LABELS.annule, tone: "danger", icon: Ban },
};

/** The contract chip of a student (list, file). */
export const STUDENT_CONTRACT_META: Record<StudentContractSummary["state"], StatusMeta> = {
  a_creer: { label: STUDENT_CONTRACT_STATE_LABELS.a_creer, tone: "brand", icon: FilePlus2 },
  brouillon: { label: STUDENT_CONTRACT_STATE_LABELS.brouillon, tone: "neutral", icon: PenLine },
  a_signer: { label: STUDENT_CONTRACT_STATE_LABELS.a_signer, tone: "warning", icon: FilePen },
  signe_verrouille: { label: STUDENT_CONTRACT_STATE_LABELS.signe_verrouille, tone: "success", icon: CircleCheck },
};

/** « 30 novembre 2027 » from a Paris day "2027-11-30" (noon UTC: the same day in Paris). */
export function formatDay(day: string): string {
  return formatDate(`${day}T12:00:00.000Z`);
}

// ---------------------------------------------------------------------------
// List query (/gestion/administratif/contrats?q=…&statut=…&periode=…&date=…)

const STATUSES: Array<ContractListQuery["status"]> = ["tous", "brouillon", "a_signer", "signe_verrouille", "annule"];
const PERIODS: Array<ContractListQuery["period"]> = ["tout", "mois", "annee"];

export const PERIOD_LABELS: Record<ContractListQuery["period"], string> = {
  tout: "Toutes les dates",
  mois: "Par mois",
  annee: "Par année",
};

/** Status filter chips, in order. */
export const STATUS_FILTERS: Array<{ key: ContractListQuery["status"]; label: string }> = [
  { key: "tous", label: "Tous" },
  { key: "brouillon", label: "Brouillons" },
  { key: "a_signer", label: "À signer" },
  { key: "signe_verrouille", label: "Signés" },
  { key: "annule", label: "Annulés" },
];

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

/** The list query read from the URL. The API normalizes it (an invalid date becomes today). */
export function parseContractListParams(params: Params): Partial<ContractListQuery> {
  const status = one(params.statut) as ContractListQuery["status"];
  const period = one(params.periode) as ContractListQuery["period"];
  const date = one(params.date).slice(0, 10);
  return {
    q: one(params.q).trim().slice(0, 80),
    status: STATUSES.includes(status) ? status : "tous",
    period: PERIODS.includes(period) ? period : "tout",
    ...(/^\d{4}-\d{2}-\d{2}$/.test(date) ? { date } : {}),
    page: /^[1-9]\d*$/.test(one(params.page)) ? Number(one(params.page)) : 1,
  };
}

/** URL search of a list query (defaults left out), with its leading « ? » or nothing. */
export function contractListSearch(query: Partial<ContractListQuery>): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  if (query.status && query.status !== "tous") params.set("statut", query.status);
  if (query.period && query.period !== "tout") {
    params.set("periode", query.period);
    if (query.date) params.set("date", query.date);
  }
  const search = params.toString();
  return search ? `?${search}` : "";
}

export function contractListHref(query: Partial<ContractListQuery>): string {
  return `${CONTRACTS_PATH}${contractListSearch(query)}`;
}

/** The day of the previous / next month or year ("YYYY-MM-DD", first of the month). */
export function shiftPeriod(period: ContractListQuery["period"], date: string, delta: number): string {
  const [year, month] = date.split("-").map(Number);
  if (period === "annee") return `${year + delta}-01-01`;
  const index = year * 12 + (month - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « Novembre 2026 », « 2026 », « Toutes les dates ». */
export function periodLabel(period: ContractListQuery["period"], date: string): string {
  const [year, month] = date.split("-").map(Number);
  if (period === "annee") return String(year);
  if (period === "mois") {
    const name = MONTHS[month - 1] ?? "";
    return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
  }
  return PERIOD_LABELS.tout;
}
