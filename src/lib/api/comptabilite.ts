// Dedicated read API for the Comptable role. Every call re-reads the session and its live
// agency assignments; no result is cached across users or agency scopes.

import { connection } from "next/server";
import { can } from "@/lib/permissions";
import { requireAccountant } from "@/lib/session";
import type { AccountingRangeKey, AccountingSort, AccountingTab } from "@/lib/mock/comptable";
import * as comptable from "@/lib/mock/comptable";

async function context(permission: "comptabilite.voir" | "comptabilite.exporter" = "comptabilite.voir") {
  const user = await requireAccountant();
  if (!can(user, permission)) throw new Error("Accès refusé à la comptabilité.");
  await connection();
  return { user, tenant: user.tenantSlug, now: new Date() };
}

function selectedOffice(value: string | null | undefined): string | null {
  return typeof value === "string" && value.length > 0 && value !== "toutes" && value.length <= 100 ? value : null;
}

function period(value: string | null | undefined): AccountingRangeKey {
  return value === "precedent" || value === "trois-mois" || value === "douze-mois" || value === "personnalise" ? value : "mois";
}

export async function getAccountingSnapshot(input: { office?: string | null; period?: string | null; from?: string | null; to?: string | null } = {}) {
  const { user, tenant, now } = await context();
  return comptable.readAccountingSnapshot(user, tenant, selectedOffice(input.office), period(input.period), input.from ?? null, input.to ?? null, now);
}

export async function getAccountingRows(input: { office?: string | null; tab?: string | null; q?: string | null; status?: string | null; page?: number | null; from?: string | null; to?: string | null; sort?: string | null } = {}) {
  const { user, tenant, now } = await context();
  const validTabs: AccountingTab[] = ["factures", "devis", "avoirs", "paiements", "echeancier", "factures-recues", "e-reporting"];
  const tab = validTabs.includes(input.tab as AccountingTab) ? input.tab as AccountingTab : "factures";
  const sorts: AccountingSort[] = ["date-desc", "date-asc", "montant-desc", "reference-asc"];
  const sort = sorts.includes(input.sort as AccountingSort) ? input.sort as AccountingSort : "date-desc";
  return comptable.readAccountingRows(user, tenant, selectedOffice(input.office), tab, (input.q ?? "").slice(0, 100), (input.status ?? "tous").slice(0, 40), input.page ?? 1, now, input.from ?? null, input.to ?? null, sort);
}

export async function getAccountingDocument(number: string, office?: string | null) {
  const { user, tenant, now } = await context();
  return comptable.readAccountingDocument(user, tenant, selectedOffice(office), number, now);
}

export async function getAccountingFinance(office?: string | null) {
  const { user, tenant, now } = await context();
  return comptable.readAccountingFinance(user, tenant, selectedOffice(office), now);
}

export async function getAccountingYear(office?: string | null) {
  const { user, tenant, now } = await context();
  return comptable.readAccountingYear(user, tenant, selectedOffice(office), now);
}

/** Export permission is checked here and again for each subsequent file request. */
export async function getAccountingExportRows(input: { office?: string | null; tab?: string | null; q?: string | null; status?: string | null; from?: string | null; to?: string | null; sort?: string | null }) {
  const { user, tenant, now } = await context("comptabilite.exporter");
  const validTabs: AccountingTab[] = ["factures", "devis", "avoirs", "paiements", "echeancier"];
  const tab = validTabs.includes(input.tab as AccountingTab) ? input.tab as AccountingTab : "factures";
  const sorts: AccountingSort[] = ["date-desc", "date-asc", "montant-desc", "reference-asc"];
  const sort = sorts.includes(input.sort as AccountingSort) ? input.sort as AccountingSort : "date-desc";
  const first = comptable.readAccountingRows(user, tenant, selectedOffice(input.office), tab, (input.q ?? "").slice(0, 100), (input.status ?? "tous").slice(0, 40), 1, now, input.from ?? null, input.to ?? null, sort);
  if (first.scope.noAssignment || first.scope.invalidSelection) throw new Error("Périmètre d’export invalide.");
  const rows = [...first.rows];
  for (let page = 2; page <= first.pageCount; page += 1) {
    rows.push(...comptable.readAccountingRows(user, tenant, selectedOffice(input.office), tab, (input.q ?? "").slice(0, 100), (input.status ?? "tous").slice(0, 40), page, now, input.from ?? null, input.to ?? null, sort).rows);
  }
  comptable.logAccountingExport(user, tenant, first.scope.selectedOffice, `${input.from || "tout"} → ${input.to || "tout"}`, "CSV", rows.length, now);
  return { rows, scope: first.scope, now: now.toISOString() };
}

export async function getAccountingReportExport(type: "finances" | "statistiques", office?: string | null) {
  const { user, tenant, now } = await context("comptabilite.exporter");
  if (type === "finances") {
    const report = comptable.readAccountingFinance(user, tenant, selectedOffice(office), now);
    if (report.scope.noAssignment || report.scope.invalidSelection) throw new Error("Périmètre d’export invalide.");
    const count = report.months.length + report.sales.length + report.vat.length + 4;
    comptable.logAccountingExport(user, tenant, report.scope.selectedOffice, "rapport finances · 12 mois", "CSV", count, now);
    return { type, report, now: now.toISOString() };
  }
  const report = comptable.readAccountingYear(user, tenant, selectedOffice(office), now);
  if (report.scope.noAssignment || report.scope.invalidSelection) throw new Error("Périmètre d’export invalide.");
  comptable.logAccountingExport(user, tenant, report.scope.selectedOffice, "rapport statistiques · 12 mois", "CSV", report.months.length, now);
  return { type, report, now: now.toISOString() };
}

