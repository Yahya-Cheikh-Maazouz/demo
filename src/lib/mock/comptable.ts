import type { BillingDocument, BillingKind, BillingPayment, PaymentMethod, User } from "@/lib/types";
import { addDays, parisDateTime } from "@/lib/paris-time";
import { readAllBillingDocuments } from "./administratif";
import { examResultsOf } from "./exam-results";
import { logAudit, tenantState } from "./store";

export type AccountingRangeKey = "mois" | "precedent" | "trois-mois" | "douze-mois" | "personnalise";
export type AccountingTab = "factures" | "devis" | "avoirs" | "paiements" | "echeancier" | "factures-recues" | "e-reporting";
/** Period of the documents list: « toutes » filters on no date. */
export type AccountingListPeriod = AccountingRangeKey | "toutes";
export type AccountingSort = "date-desc" | "date-asc" | "montant-desc" | "reference-asc";

export type AccountingDocument = {
  id: string;
  number: string;
  kind: BillingKind;
  origin: "administratif" | "paiement";
  title: string;
  issuedAt: string;
  clientName: string;
  beneficiaryName: string | null;
  lines: BillingDocument["lines"];
  totals: BillingDocument["totals"];
  status: BillingDocument["status"];
  cancelledAt: string | null;
  sentAt: string | null;
  validUntil: string | null;
  quoteNumber: string | null;
  invoiceNumber: string | null;
  creditNoteNumber: string | null;
  dueAt: string | null;
  left: number;
  payments: BillingPayment[];
  paymentMethod: PaymentMethod | null;
  installmentId: string | null;
};

export type AccountingScope = { offices: string[]; selectedOffice: string | null; noAssignment: boolean; invalidSelection: boolean; /** Some agencies of the school are left out, and with them the documents that carry no agency. */ partial: boolean };
export type AccountingRow = {
  id: string;
  reference: string;
  date: string;
  kind: "Facture" | "Devis" | "Avoir" | "Paiement" | "Échéance";
  client: string;
  beneficiary: string | null;
  title: string;
  total: number;
  paid: number;
  left: number;
  dueAt: string | null;
  status: string;
  method: string | null;
  documentNumber: string | null;
};

export type AccountingMonth = { key: string; label: string; billed: number; billedHt: number; collected: number };
export type AccountingSnapshot = {
  scope: AccountingScope;
  now: string;
  range: { from: string; to: string };
  totals: { billed: number; collected: number; notDue: number; overdue: number };
  previous: { billed: number; collected: number };
  alerts: { rejected: AccountingRow[]; overdue: AccountingRow[]; supplierPending: null };
  months: AccountingMonth[];
  documents: AccountingDocument[];
};

const monthKey = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).format(date);
const cents = (amount: number) => Math.round(Number.isFinite(amount) ? amount : 0);
const amountLeft = (doc: BillingDocument) => Math.max(0, cents(doc.left ?? (doc.kind === "facture" && doc.status !== "payee" && doc.status !== "annulee" ? doc.totals.totalTtc : 0)));
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");

function monthStart(key: string): string {
  return `${key}-01`;
}

function shiftMonth(key: string, shift: number): string {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + shift, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function inRange(iso: string, from: string, to: string): boolean {
  const time = Date.parse(iso);
  return time >= Date.parse(from) && time < Date.parse(to);
}

export function rangeOf(key: AccountingRangeKey, fromInput: string | null, toInput: string | null, now: Date) {
  const currentMonth = monthKey(now);
  let fromDay = monthStart(currentMonth);
  let to = now.toISOString();
  if (key === "precedent") {
    fromDay = monthStart(shiftMonth(currentMonth, -1));
    to = parisDateTime(monthStart(currentMonth)).toISOString();
  } else if (key === "trois-mois") {
    fromDay = monthStart(shiftMonth(currentMonth, -2));
  } else if (key === "douze-mois") {
    fromDay = monthStart(shiftMonth(currentMonth, -11));
  } else if (key === "personnalise" && fromInput && toInput && /^\d{4}-\d{2}-\d{2}$/.test(fromInput) && /^\d{4}-\d{2}-\d{2}$/.test(toInput) && fromInput <= toInput) {
    fromDay = fromInput;
    to = parisDateTime(addDays(toInput, 1)).toISOString();
  }
  const from = parisDateTime(fromDay).toISOString();
  const duration = Math.max(0, Date.parse(to) - Date.parse(from));
  return { from, to, previousFrom: new Date(Date.parse(from) - duration).toISOString(), previousTo: from };
}

/** Balances are a situation, not a flow: without a chosen period, the « Échéancier » shows every open due date, like the cards. */
export function listPeriodOf(tab: AccountingTab, period: string | null, from: string | null, to: string | null): AccountingListPeriod {
  if (period === "mois" || period === "precedent" || period === "trois-mois" || period === "douze-mois" || period === "personnalise") return period;
  if (from && to) return "personnalise";
  return period === "toutes" || tab === "echeancier" ? "toutes" : "mois";
}

function scopeOf(user: User, tenantSlug: string, requestedOffice: string | null, now: Date): AccountingScope {
  const t = tenantState(tenantSlug, now);
  const offices = [...new Set(user.accountingOffices ?? [])].filter((office) => t.settings.offices.includes(office));
  const selectedOffice = requestedOffice && offices.includes(requestedOffice)
    ? requestedOffice
    : requestedOffice
      ? null
      : offices.length === 1
        ? offices[0]
        : null;
  const shown = selectedOffice ? [selectedOffice] : offices;
  return { offices, selectedOffice, noAssignment: offices.length === 0, invalidSelection: Boolean(requestedOffice && !selectedOffice), partial: t.settings.offices.some((office) => !shown.includes(office)) };
}

function scopedDocs(user: User, tenantSlug: string, requestedOffice: string | null, now: Date): { scope: AccountingScope; documents: AccountingDocument[] } {
  const t = tenantState(tenantSlug, now);
  const scope = scopeOf(user, tenantSlug, requestedOffice, now);
  if (scope.noAssignment || (requestedOffice && !scope.selectedOffice)) return { scope, documents: [] };
  const allowed = new Set(scope.invalidSelection ? [] : scope.selectedOffice ? [scope.selectedOffice] : scope.offices);
  const originals = readAllBillingDocuments(tenantSlug, now).filter((doc) => {
    const student = doc.client.kind === "eleve" && doc.client.refId ? t.students.get(doc.client.refId) : undefined;
    // A company or a prospect has no agency: its documents only show when the whole school does.
    return student ? allowed.has(student.profile.office) : !scope.partial;
  });
  return {
    scope,
    documents: originals.map((doc): AccountingDocument => {
      const beneficiary = doc.client.kind === "eleve" && doc.client.refId ? t.students.get(doc.client.refId) : null;
      return {
        id: doc.id,
        number: doc.number,
        kind: doc.kind,
        origin: doc.origin,
        title: doc.title,
        issuedAt: doc.issuedAt,
        clientName: doc.client.name,
        beneficiaryName: beneficiary ? `${beneficiary.profile.firstName} ${beneficiary.profile.lastName}` : null,
        lines: structuredClone(doc.lines),
        totals: structuredClone(doc.totals),
        status: doc.status,
        cancelledAt: doc.cancellation?.at ?? null,
        sentAt: doc.sentAt,
        validUntil: doc.validUntil,
        quoteNumber: doc.quoteNumber,
        invoiceNumber: doc.invoiceNumber,
        creditNoteNumber: doc.creditNoteNumber,
        dueAt: doc.dueAt ?? null,
        left: amountLeft(doc),
        payments: (doc.payments ?? []).map((payment) => ({ ...payment, by: "" })),
        paymentMethod: doc.payment?.method ?? null,
        installmentId: doc.installmentId ?? null,
      };
    }),
  };
}

function isLiveInvoice(doc: AccountingDocument): boolean {
  return doc.kind === "facture" && doc.status !== "annulee";
}

export function billedBetween(docs: Array<Pick<AccountingDocument, "kind" | "issuedAt"> & { totals: Pick<BillingDocument["totals"], "totalTtc"> }>, from: string, to: string): number {
  return docs.reduce((sum, doc) => {
    if (!inRange(doc.issuedAt, from, to)) return sum;
    if (doc.kind === "facture") return sum + cents(doc.totals.totalTtc);
    if (doc.kind === "avoir") return sum + cents(doc.totals.totalTtc);
    return sum;
  }, 0);
}

export function billedHtBetween(docs: Array<Pick<AccountingDocument, "kind" | "issuedAt"> & { totals: Pick<BillingDocument["totals"], "totalHt"> }>, from: string, to: string): number {
  return docs.reduce((sum, doc) => {
    if (!inRange(doc.issuedAt, from, to)) return sum;
    if (doc.kind === "facture") return sum + cents(doc.totals.totalHt);
    if (doc.kind === "avoir") return sum + cents(doc.totals.totalHt);
    return sum;
  }, 0);
}

function paymentEvents(doc: AccountingDocument): Array<{ id: string; at: string; amount: number; method: PaymentMethod | null }> {
  if (doc.kind !== "facture") return [];
  if (doc.origin === "paiement") return doc.paymentMethod ? [{ id: doc.number, at: doc.issuedAt, amount: cents(doc.totals.totalTtc), method: doc.paymentMethod }] : [];
  if (doc.payments.length) return doc.payments.map((payment) => ({ id: payment.id, at: payment.at, amount: cents(payment.amount), method: payment.method }));
  return doc.paymentMethod && doc.status === "payee" ? [{ id: `${doc.number}:solde`, at: doc.issuedAt, amount: cents(doc.totals.totalTtc), method: doc.paymentMethod }] : [];
}

function collectedBetween(docs: AccountingDocument[], from: string, to: string): number {
  let sum = 0;
  for (const doc of docs) for (const event of paymentEvents(doc)) {
    if (!inRange(event.at, from, to)) continue;
    sum += event.amount;
  }
  return sum;
}

function rowOf(doc: AccountingDocument): AccountingRow {
  const paid = doc.kind === "facture" && doc.status !== "annulee" ? Math.max(0, cents(doc.totals.totalTtc) - doc.left) : 0;
  return {
    id: doc.id,
    reference: doc.number,
    date: doc.issuedAt,
    kind: doc.kind === "facture" ? "Facture" : doc.kind === "devis" ? "Devis" : "Avoir",
    client: doc.clientName,
    beneficiary: doc.beneficiaryName,
    title: doc.title,
    total: cents(doc.totals.totalTtc),
    paid,
    left: doc.left,
    dueAt: doc.dueAt,
    status: doc.status,
    method: doc.paymentMethod,
    documentNumber: doc.number,
  };
}

function receivableRows(scope: AccountingScope, docs: AccountingDocument[], tenantSlug: string, now: Date): AccountingRow[] {
  if (scope.noAssignment || scope.invalidSelection) return [];
  const t = tenantState(tenantSlug, now);
  const allowed = new Set(scope.invalidSelection ? [] : scope.selectedOffice ? [scope.selectedOffice] : scope.offices);
  const rows: AccountingRow[] = [];
  for (const student of t.students.values()) {
    if (!allowed.has(student.profile.office)) continue;
    for (const installment of student.installments) {
      if (installment.status === "payee") continue;
      const linked = docs.find((doc) => doc.installmentId === installment.id || doc.number === installment.depositInvoice || doc.number === installment.invoiceNumber);
      const paymentsByNumber = installment.invoiceNumber ? student.payments.filter((payment) => payment.invoiceNumber === installment.invoiceNumber).reduce((sum, payment) => sum + Math.round(payment.amount * 100), 0) : 0;
      const left = linked ? linked.left : Math.max(0, Math.round(installment.amount * 100) - paymentsByNumber);
      if (left <= 0) continue;
      rows.push({
        id: linked?.id ?? installment.id,
        reference: linked?.number ?? installment.invoiceNumber ?? installment.contractReference ?? installment.id,
        date: installment.dueAt,
        kind: linked ? "Facture" : "Échéance",
        client: linked?.clientName ?? `${student.profile.firstName} ${student.profile.lastName}`,
        beneficiary: `${student.profile.firstName} ${student.profile.lastName}`,
        title: installment.label,
        total: linked?.totals.totalTtc ?? Math.round(installment.amount * 100),
        paid: Math.max(0, (linked?.totals.totalTtc ?? Math.round(installment.amount * 100)) - left),
        left,
        dueAt: installment.dueAt,
        status: Date.parse(installment.dueAt) < now.getTime() ? "en_retard" : "non_echu",
        method: installment.paidMethod ?? null,
        documentNumber: linked?.number ?? null,
      });
    }
  }
  const installmentInvoices = new Set(docs.filter((doc) => doc.installmentId).map((doc) => doc.number));
  for (const student of t.students.values()) {
    if (!allowed.has(student.profile.office)) continue;
    for (const installment of student.installments) {
      if (installment.invoiceNumber) installmentInvoices.add(installment.invoiceNumber);
      if (installment.depositInvoice) installmentInvoices.add(installment.depositInvoice);
    }
  }
  for (const doc of docs) {
    if (!isLiveInvoice(doc) || doc.left <= 0 || !doc.dueAt || installmentInvoices.has(doc.number)) continue;
    rows.push({ ...rowOf(doc), status: Date.parse(doc.dueAt) < now.getTime() ? "en_retard" : "non_echu" });
  }
  return rows.sort((a, b) => (a.dueAt ?? "").localeCompare(b.dueAt ?? ""));
}

function checkRejectedRows(docs: AccountingDocument[]): AccountingRow[] {
  return docs.filter((doc) => doc.kind === "devis" && doc.status === "refuse").map(rowOf);
}

function monthLabel(key: string): string {
  const date = new Date(`${key}-15T12:00:00Z`);
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", month: "short" }).format(date).replace(".", "");
}

export function readAccountingSnapshot(
  user: User,
  tenantSlug: string,
  requestedOffice: string | null,
  periodKey: AccountingRangeKey,
  fromInput: string | null,
  toInput: string | null,
  now: Date,
): AccountingSnapshot {
  const { scope, documents } = scopedDocs(user, tenantSlug, requestedOffice, now);
  const range = rangeOf(periodKey, fromInput, toInput, now);
  const receivables = receivableRows(scope, documents, tenantSlug, now);
  const overdue = receivables.filter((row) => row.status === "en_retard");
  const totals = {
    billed: billedBetween(documents, range.from, range.to),
    collected: collectedBetween(documents, range.from, range.to),
    notDue: receivables.filter((row) => row.status === "non_echu").reduce((sum, row) => sum + row.left, 0),
    overdue: overdue.reduce((sum, row) => sum + row.left, 0),
  };
  const months = Array.from({ length: 6 }, (_, index) => shiftMonth(monthKey(now), index - 5)).map((key) => {
    const from = parisDateTime(monthStart(key)).toISOString();
    const to = parisDateTime(monthStart(shiftMonth(key, 1))).toISOString();
    return { key, label: monthLabel(key), billed: billedBetween(documents, from, to), billedHt: billedHtBetween(documents, from, to), collected: collectedBetween(documents, from, to) };
  });
  return {
    scope,
    now: now.toISOString(),
    range: { from: range.from, to: range.to },
    totals,
    previous: { billed: billedBetween(documents, range.previousFrom, range.previousTo), collected: collectedBetween(documents, range.previousFrom, range.previousTo) },
    alerts: { rejected: checkRejectedRows(documents), overdue, supplierPending: null },
    months,
    documents,
  };
}

export function readAccountingRows(
  user: User,
  tenantSlug: string,
  requestedOffice: string | null,
  tab: AccountingTab,
  query: string,
  status: string,
  page: number,
  now: Date,
  from?: string | null,
  to?: string | null,
  sort: AccountingSort = "date-desc",
): { scope: AccountingScope; rows: AccountingRow[]; total: number; page: number; pageCount: number; dependency: string | null } {
  const { scope, documents } = scopedDocs(user, tenantSlug, requestedOffice, now);
  if (tab === "factures-recues") return { scope, rows: [], total: 0, page: 1, pageCount: 1, dependency: "Connexion à la facturation fournisseurs non configurée." };
  if (tab === "e-reporting") return { scope, rows: [], total: 0, page: 1, pageCount: 1, dependency: "Connecteur de facturation électronique non configuré." };
  if (tab === "echeancier") {
    const rows = receivableRows(scope, documents, tenantSlug, now);
    return paginateRows(scope, rows, query, status, page, null, now, from, to, sort);
  }
  let rows = documents.filter((doc) => {
    if (tab === "factures") return doc.kind === "facture" || doc.kind === "avoir";
    if (tab === "devis") return doc.kind === "devis";
    if (tab === "avoirs") return doc.kind === "avoir";
    return false;
  }).map(rowOf);
  if (tab === "paiements") {
    rows = documents.flatMap((doc) => paymentEvents(doc).map((event) => ({
      id: `${doc.number}-${event.id}`,
      reference: doc.number,
      date: event.at,
      kind: "Paiement" as const,
      client: doc.clientName,
      beneficiary: doc.beneficiaryName,
      title: doc.title,
      total: event.amount,
      paid: event.amount,
      left: 0,
      dueAt: null,
      status: "encaisse",
      method: event.method,
      documentNumber: doc.number,
    })));
  }
  return paginateRows(scope, rows, query, status, page, null, now, from, to, sort);
}

function paginateRows(scope: AccountingScope, rows: AccountingRow[], query: string, status: string, requestedPage: number, dependency: string | null, now: Date, from?: string | null, to?: string | null, sort: AccountingSort = "date-desc") {
  const needle = normalize(query.trim());
  const validFrom = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? parisDateTime(from).toISOString() : null;
  const validTo = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? parisDateTime(addDays(to, 1)).toISOString() : null;
  const normalizedRows = rows.map((row) => {
    if (row.kind !== "Facture") return row;
    if (row.left > 0 && row.dueAt && Date.parse(row.dueAt) < now.getTime()) return { ...row, status: "en_retard" };
    if (row.left > 0 && row.paid > 0) return { ...row, status: "partiellement_payee" };
    return row;
  });
  const filtered = normalizedRows.filter((row) => {
    const specialStatus = status === "en_retard" ? row.left > 0 && Boolean(row.dueAt && Date.parse(row.dueAt) < now.getTime())
      : status === "non_echu" ? row.left > 0 && Boolean(row.dueAt && Date.parse(row.dueAt) >= now.getTime())
        : !status || status === "tous" || row.status === status;
    return specialStatus && (!validFrom || Date.parse(row.date) >= Date.parse(validFrom)) && (!validTo || Date.parse(row.date) < Date.parse(validTo)) && (!needle || normalize(`${row.reference} ${row.client} ${row.beneficiary ?? ""} ${row.title}`).includes(needle));
  }).sort((a, b) => {
    if (sort === "date-asc") return a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference);
    if (sort === "montant-desc") return b.total - a.total || b.date.localeCompare(a.date);
    if (sort === "reference-asc") return a.reference.localeCompare(b.reference, "fr", { numeric: true }) || b.date.localeCompare(a.date);
    return b.date.localeCompare(a.date) || b.reference.localeCompare(a.reference);
  });
  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(Math.max(1, Number.isInteger(requestedPage) ? requestedPage : 1), pageCount);
  return { scope, rows: filtered.slice((page - 1) * pageSize, page * pageSize), total: filtered.length, page, pageCount, dependency };
}

export function readAccountingDocument(user: User, tenantSlug: string, office: string | null, number: string, now: Date): AccountingDocument | null {
  if (!/^[A-Z]{1,3}\d{6,}-\d{3,6}$/.test(number)) return null;
  return scopedDocs(user, tenantSlug, office, now).documents.find((document) => document.number === number) ?? null;
}

export function readAccountingFinance(user: User, tenantSlug: string, office: string | null, now: Date) {
  const { scope, documents } = scopedDocs(user, tenantSlug, office, now);
  const open = receivableRows(scope, documents, tenantSlug, now);
  const aging = [0, 0, 0];
  for (const row of open.filter((item) => item.status === "en_retard")) {
    const age = Math.floor((now.getTime() - Date.parse(row.dueAt ?? now.toISOString())) / 86_400_000);
    aging[age <= 30 ? 0 : age <= 60 ? 1 : 2] += row.left;
  }
  const nextThreeMonths = open.filter((row) => row.dueAt && Date.parse(row.dueAt) >= now.getTime() && Date.parse(row.dueAt) < now.getTime() + 92 * 86_400_000).reduce((sum, row) => sum + row.left, 0);
  const rangeFrom = parisDateTime(monthStart(shiftMonth(monthKey(now), -11))).toISOString();
  const rangeTo = now.toISOString();
  const inFinancialYear = (doc: AccountingDocument) => (doc.kind === "facture" || doc.kind === "avoir") && inRange(doc.issuedAt, rangeFrom, rangeTo);
  const sales = new Map<string, { ttc: number; ht: number }>();
  for (const doc of documents.filter(inFinancialYear)) {
    for (const line of doc.lines) {
      const previous = sales.get(line.label) ?? { ttc: 0, ht: 0 };
      sales.set(line.label, { ttc: previous.ttc + line.totalTtc, ht: previous.ht + line.totalHt });
    }
  }
  const vat = new Map<number, { base: number; amount: number }>();
  for (const doc of documents.filter(inFinancialYear)) for (const line of doc.lines) {
    const entry = vat.get(line.vatRate) ?? { base: 0, amount: 0 };
    entry.base += line.totalHt;
    entry.amount += line.vat;
    vat.set(line.vatRate, entry);
  }
  const months = Array.from({ length: 12 }, (_, index) => shiftMonth(monthKey(now), index - 11)).map((key) => {
    const from = parisDateTime(monthStart(key)).toISOString();
    const to = parisDateTime(monthStart(shiftMonth(key, 1))).toISOString();
    return { key, label: monthLabel(key), billed: billedBetween(documents, from, to), billedHt: billedHtBetween(documents, from, to), collected: collectedBetween(documents, from, to) };
  });
  return { scope, months, aging, nextThreeMonths, sales: [...sales].map(([label, values]) => ({ label, amount: values.ttc, amountHt: values.ht })).sort((a, b) => b.amount - a.amount), vat: [...vat].map(([rate, value]) => ({ rate, ...value })).sort((a, b) => b.rate - a.rate) };
}

export function readAccountingYear(user: User, tenantSlug: string, office: string | null, now: Date) {
  const { scope, documents } = scopedDocs(user, tenantSlug, office, now);
  const t = tenantState(tenantSlug, now);
  const allowed = new Set(scope.invalidSelection ? [] : scope.selectedOffice ? [scope.selectedOffice] : scope.offices);
  const allowedStudentIds = new Set([...t.students.values()].filter((student) => allowed.has(student.profile.office)).map((student) => student.profile.id));
  const examResults = examResultsOf(t).filter((result) => allowedStudentIds.has(result.studentId));
  const months = Array.from({ length: 12 }, (_, index) => shiftMonth(monthKey(now), index - 11)).map((key) => {
    const from = parisDateTime(monthStart(key)).toISOString();
    const to = parisDateTime(monthStart(shiftMonth(key, 1))).toISOString();
    const isCurrentOrPast = key <= monthKey(now);
    const enrolled = [...t.students.values()].filter((student) => allowed.has(student.profile.office) && monthKey(new Date(student.profile.enrolledAt)) === key).length;
    const realizedHours = t.lessons.filter((lesson) => lesson.status === "effectue" && monthKey(new Date(lesson.start)) === key && allowedStudentIds.has(lesson.studentId)).reduce((sum, lesson) => sum + lesson.durationHours, 0);
    // The current month is not closed yet: its situation is today's.
    const close = Math.min(Date.parse(to), now.getTime());
    // A « facture d'acompte » is the debt of its instalment, counted below.
    const overdueInvoices = documents.filter((doc) => doc.kind === "facture" && !doc.installmentId && doc.dueAt && Date.parse(doc.dueAt) < close && Date.parse(doc.issuedAt) < close && (!doc.cancelledAt || Date.parse(doc.cancelledAt) >= close))
      .reduce((sum, doc) => {
        const paid = paymentEvents(doc).filter((event) => Date.parse(event.at) < close).reduce((amount, event) => amount + event.amount, 0);
        const credits = documents.filter((credit) => credit.kind === "avoir" && credit.invoiceNumber === doc.number && Date.parse(credit.issuedAt) < close).reduce((amount, credit) => amount + credit.totals.totalTtc, 0);
        return sum + Math.max(0, doc.totals.totalTtc - paid + credits);
      }, 0);
    // Each payment leaves its own paid instalment (settleInstallment), with its amount and its date.
    const overdueInstallments = [...t.students.values()].filter((student) => allowedStudentIds.has(student.profile.id)).flatMap((student) => student.installments)
      .filter((installment) => Date.parse(installment.dueAt) < close && (installment.status !== "payee" || Date.parse(installment.paidAt ?? "") >= close))
      .reduce((sum, installment) => sum + Math.round(installment.amount * 100), 0);
    const overdueAtClose = overdueInvoices + overdueInstallments;
    const exams = examResults.filter((result) => monthKey(new Date(result.date)) === key && Date.parse(result.date) < close);
    const successRate = exams.length ? Math.round(exams.filter((result) => result.result === "admis").length / exams.length * 100) : null;
    return { key, label: monthLabel(key), registrations: isCurrentOrPast ? enrolled : 0, realizedHours: isCurrentOrPast ? realizedHours : 0, billed: billedBetween(documents, from, to), collected: collectedBetween(documents, from, to), overdueAtClose, successRate };
  });
  return { scope, months };
}

export function logAccountingExport(user: User, tenantSlug: string, office: string | null, period: string, format: "CSV", count: number, now: Date): void {
  const t = tenantState(tenantSlug, now);
  const authorized = new Set(user.accountingOffices ?? []);
  const agencyLabel = office && authorized.has(office) ? office : [...authorized].join(", ") || "aucune agence";
  logAudit(t, `${user.firstName} ${user.lastName}`, "export", `Export comptable ${format} · agence ${agencyLabel} · période ${period.slice(0, 80)} · ${count} ligne(s) · réussi`, now);
}

