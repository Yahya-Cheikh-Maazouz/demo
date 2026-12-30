// Labels, statuses and URLs of quotes, invoices and credit notes. Pure: safe on client and server.

import {
  Ban,
  CalendarX,
  CircleCheck,
  CircleX,
  Clock,
  FilePen,
  PenLine,
  ReceiptText,
  type LucideIcon,
} from "lucide-react";
import type { Tone } from "@/components/ui/tone";
import { formatDateLong, formatMonthYear } from "@/lib/format";
import { addDays } from "@/lib/paris-time";
import { isDemoSigned } from "@/lib/quote-rules";
import type { BillingDocument, BillingIssuer, BillingKind, BillingListQuery, BillingPeriodUnit, BillingStatus, BillingTypeFilter, QuoteStatus, SchoolQuality } from "@/lib/types";

export const KIND_LABEL: Record<BillingKind, string> = { devis: "Devis", facture: "Facture", avoir: "Avoir" };

type StatusMeta = { label: string; tone: Tone; icon: LucideIcon };

/** Every status carries a word and an icon, never only a color. */
export const STATUS_META: Record<BillingStatus, StatusMeta> = {
  brouillon: { label: "Brouillon", tone: "neutral", icon: PenLine },
  a_signer: { label: "À signer", tone: "warning", icon: FilePen },
  signe: { label: "Signé", tone: "success", icon: CircleCheck },
  refuse: { label: "Refusé", tone: "danger", icon: CircleX },
  expire: { label: "Expiré", tone: "neutral", icon: CalendarX },
  a_payer: { label: "À payer", tone: "warning", icon: Clock },
  payee: { label: "Payée", tone: "success", icon: CircleCheck },
  annulee: { label: "Annulée", tone: "danger", icon: Ban },
  emis: { label: "Avoir émis", tone: "info", icon: ReceiptText },
};

export const statusMetaOf = (doc: Pick<BillingDocument, "status" | "signers">): StatusMeta => (isDemoSigned(doc) ? { ...STATUS_META.signe, label: "Signé • démo" } : STATUS_META[doc.status]);

export const QUALITY_LABEL: Record<SchoolQuality, string> = {
  aucune: "Aucune",
  locataire_gerant: "Locataire-gérant",
  gerant_mandataire: "Gérant-mandataire",
  franchise: "Franchisé",
};

/** "D202611-00031", "F202611-00140", "AV202611-00004": anything else never reaches the API. */
export const DOCUMENT_NUMBER_PATTERN = /^(D|F|AV)\d{6}-\d{5}$/;

export const LIST_PATH = "/gestion/administratif/devis-factures";

/** Staff page of a document (printable, with its actions). */
export function staffDocumentHref(number: string): string {
  return `${LIST_PATH}/${encodeURIComponent(number)}`;
}

/** The editor: a draft to resume, the student of a new quote, a formula they may want, or nobody yet. */
export const newQuoteHref = (params: { devis?: string; eleve?: string; formule?: string } = {}) => `${LIST_PATH}/nouveau?${new URLSearchParams({ type: "devis", ...params })}`;

/** « Envoyer pour signature »: the page of the quote, its window open. */
export const quoteSendHref = (number: string) => `${staffDocumentHref(number)}?envoyer=1`;

/** « Signer sur place ». */
export const quoteSignHref = (number: string) => `${staffDocumentHref(number)}/signer`;

export const UNIT_LABEL: Record<BillingPeriodUnit, string> = { jour: "Jour", mois: "Mois", annee: "Année" };
export const TYPE_LABEL: Record<BillingTypeFilter, string> = { tous: "Devis et factures", devis: "Devis", factures: "Factures et avoirs" };

const UNITS: BillingPeriodUnit[] = ["jour", "mois", "annee"];
const TYPES: BillingTypeFilter[] = ["tous", "devis", "factures"];
const QUOTE_STATUSES: QuoteStatus[] = ["brouillon", "a_signer", "signe", "refuse", "expire"];

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

/** The list query read from the URL. The API normalizes it (an invalid date becomes today). */
export function parseListParams(params: Params): BillingListQuery {
  const unit = one(params.unite) as BillingPeriodUnit;
  const type = one(params.type) as BillingTypeFilter;
  return {
    unit: UNITS.includes(unit) ? unit : "mois",
    date: one(params.date).slice(0, 10),
    month: /^([1-9]|1[0-2])$/.test(one(params.mois)) ? Number(one(params.mois)) : undefined,
    page: /^[1-9]\d*$/.test(one(params.page)) ? Number(one(params.page)) : 1,
    q: one(params.q).slice(0, 80),
    type: TYPES.includes(type) ? type : "tous",
    status: QUOTE_STATUSES.find((s) => s === one(params.statut)),
    showCancelled: one(params.annulees) === "1",
  };
}

/** URL search params of a list query (defaults left out). */
export function listSearch(query: BillingListQuery): string {
  const params = new URLSearchParams();
  if (query.unit !== "mois") params.set("unite", query.unit);
  if (query.date) params.set("date", query.date);
  if (query.unit === "annee" && query.month) params.set("mois", String(query.month));
  if (query.page && query.page > 1) params.set("page", String(query.page));
  if (query.q) params.set("q", query.q);
  if (query.type !== "tous") params.set("type", query.type);
  if (query.status) params.set("statut", query.status);
  if (query.showCancelled) params.set("annulees", "1");
  const search = params.toString();
  return search ? `?${search}` : "";
}

export function listHref(query: BillingListQuery): string {
  return `${LIST_PATH}${listSearch(query)}`;
}

/** "Mercredi 11 novembre 2026", "Novembre 2026", "2026". */
export function periodLabel(unit: BillingPeriodUnit, date: string): string {
  const noon = `${date}T12:00:00Z`;
  if (unit === "jour") return `${formatDateLong(noon)} ${date.slice(0, 4)}`;
  if (unit === "mois") return formatMonthYear(noon);
  return date.slice(0, 4);
}

/** The same kind of period, `delta` periods before (−1) or after (+1). */
export function shiftPeriod(unit: BillingPeriodUnit, date: string, delta: number): string {
  if (unit === "jour") return addDays(date, delta);
  const [year, month] = date.split("-").map(Number);
  if (unit === "annee") return `${year + delta}-01-01`;
  const index = year * 12 + (month - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

/** File name of an export: "devis-factures-2026-11.csv", "devis-a_signer.csv". */
export function exportFileName({ unit, date, status }: BillingListQuery): string {
  if (status) return `devis-${status}.csv`;
  const period = unit === "jour" ? date : unit === "mois" ? date.slice(0, 7) : date.slice(0, 4);
  return `devis-factures-${period}.csv`;
}

/** What the actions need to know about a document. */
export type ActionTarget = Pick<
  BillingDocument,
  "number" | "kind" | "status" | "origin" | "sentAt" | "invoiceNumber" | "creditNoteNumber" | "totals" | "left" | "contract" | "billable" | "evaluationMissing"
> & {
  clientName: string;
  /** The client is an enrolled student, with a file and a space. */
  enrolled: boolean;
  sealed: boolean;
  /** The « lien de signature » can be revoked. */
  linkOpen: boolean;
  /** Sent, or signed by someone: taking the quote back cancels that. */
  started: boolean;
  /** A quote paid with the CPF, not accepted yet. */
  cpfPending: boolean;
};

/** « Inscrire puis créer le contrat »: the enrolment form filled in from the quote. */
export function enrolFromQuoteHref(number: string): string {
  return `/gestion/eleves/nouveau?devis=${encodeURIComponent(number)}`;
}

export function actionTarget(doc: BillingDocument): ActionTarget {
  return {
    number: doc.number,
    kind: doc.kind,
    status: doc.status,
    origin: doc.origin,
    sentAt: doc.sentAt,
    invoiceNumber: doc.invoiceNumber,
    creditNoteNumber: doc.creditNoteNumber,
    totals: doc.totals,
    left: doc.left,
    contract: doc.contract,
    billable: doc.billable,
    evaluationMissing: doc.evaluationMissing,
    clientName: doc.client.name,
    enrolled: doc.client.kind === "eleve",
    sealed: doc.seal !== undefined,
    linkOpen: doc.linkOpen === true,
    started: doc.sentAt !== null || (doc.signers ?? []).some((s) => s.signature),
    cpfPending: doc.quote?.funding === "cpf" && !doc.cpfValidated,
  };
}

const capital = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** The legal footer, entirely from the settings (Réglages > Identité), frozen on the document. */
export function legalFooter(issuer: BillingIssuer): string[] {
  const company = [
    issuer.legalName,
    issuer.legalForm && issuer.shareCapital !== null ? `${issuer.legalForm} au capital de ${capital.format(issuer.shareCapital)} €` : issuer.legalForm,
    `${issuer.address.line1}, ${issuer.address.postalCode} ${issuer.address.city}`,
    issuer.quality !== "aucune" ? QUALITY_LABEL[issuer.quality] : null,
  ];
  const numbers = [
    issuer.registration,
    `SIRET ${issuer.siret.replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, "$1 $2 $3 $4")}`,
    issuer.vatNumber ? `N° TVA ${issuer.vatNumber}` : null,
    `Agrément préfectoral n° ${issuer.approvalNumber}`,
  ];
  return [company, numbers].map((parts) => parts.filter(Boolean).join(" · "));
}

// The shell of the space (side bar, top bar, tab bar) is outside the printable page: hide it when
// printing, only while an element with data-billing-page is displayed.
export const PRINT_CSS = `@media print{
@page{size:A4;margin:14mm}
body:has([data-billing-page]){background:none}
body:has([data-billing-page]) :is(aside,header,nav):not([data-billing-page] *){display:none!important}
body:has([data-billing-page]) main{max-width:none!important;padding:0!important}
}`;
