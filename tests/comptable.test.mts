import assert from "node:assert/strict";
import test from "node:test";
import { billedBetween, billedHtBetween, readAccountingRows, readAccountingSnapshot } from "@/lib/mock/comptable";
import { findUserById, tenantState, writeCashEntry } from "@/lib/mock/store";
import { writeInviteMember, writeMemberAccess, writeMemberStatus } from "@/lib/mock/settings";
import { readAccountingFinance, readAccountingYear } from "@/lib/mock/comptable";
import { can } from "@/lib/permissions";
import type { User } from "@/lib/types";

const NOW = new Date("2026-12-26T12:00:00.000Z");
const SCHOOL = "dupont";
let accountantId: string | null = null;

function user(): User {
  if (!accountantId) {
    const manager = findUserById("u-gerant-dupont");
    assert.ok(manager);
    const created = writeInviteMember(SCHOOL, manager, {
      firstName: "Comptable",
      lastName: "Tests mission 08",
      email: "mission08-comptable-data@exemple.fr",
      role: "comptable",
      office: "Paris République",
      offices: ["Paris République"],
    }, NOW);
    if (!created.ok) throw new Error("Impossible de créer le compte de test local.");
    accountantId = created.data.member.id;
  }
  const found = findUserById(accountantId);
  assert.ok(found, "le compte de test doit être créé par une invitation locale nominative");
  return found;
}

test("Compte Comptable : rôle lecture seule, périmètre fermé par défaut et révocation immédiate", () => {
  const comptable = user();
  assert.equal(comptable.role, "comptable");
  assert.equal(can(comptable, "comptabilite.voir"), true);
  assert.equal(can(comptable, "comptabilite.exporter"), false);
  for (const forbidden of ["planning.voir", "caisse.encaisser", "administratif.gerer", "equipe.gerer"] as const) assert.equal(can(comptable, forbidden), false);
  assert.deepEqual(comptable.accountingOffices, ["Paris République"]);

  const noAssignment = { ...comptable, accountingOffices: [] };
  const empty = readAccountingSnapshot(noAssignment, SCHOOL, null, "douze-mois", null, null, NOW);
  assert.equal(empty.scope.noAssignment, true);
  assert.equal(empty.documents.length, 0);
  assert.deepEqual(empty.totals, { billed: 0, collected: 0, notDue: 0, overdue: 0 });

  const wrongOffice = readAccountingSnapshot(comptable, SCHOOL, "Agence non autorisée", "douze-mois", null, null, NOW);
  assert.equal(wrongOffice.scope.invalidSelection, true);
  assert.equal(wrongOffice.documents.length, 0);
  assert.equal(wrongOffice.totals.billed, 0);
  assert.equal(readAccountingRows(comptable, SCHOOL, "Agence non autorisée", "factures", "", "tous", 1, NOW).total, 0);
  assert.equal(readAccountingFinance(comptable, SCHOOL, "Agence non autorisée", NOW).nextThreeMonths, 0);
  assert.ok(readAccountingYear(comptable, SCHOOL, "Agence non autorisée", NOW).months.every((month) => month.registrations === 0 && month.realizedHours === 0 && month.overdueAtClose === 0));

  const manager = findUserById("u-gerant-dupont");
  assert.ok(manager);
  const invitation = writeInviteMember(SCHOOL, manager, {
    firstName: "Comptable",
    lastName: "Mission 08",
    email: "mission08-comptable-test@exemple.fr",
    role: "comptable",
    office: "Paris République",
    offices: ["Paris République"],
  }, NOW);
  assert.equal(invitation.ok, true);
  if (!invitation.ok) return;
  const invitedUser = findUserById(invitation.data.member.id);
  assert.ok(invitedUser);
  assert.equal(can(invitedUser, "comptabilite.exporter"), false);
  assert.equal(writeMemberAccess(SCHOOL, invitedUser, invitedUser.id, {
    permissions: ["comptabilite.voir", "comptabilite.exporter"],
    office: null,
    offices: ["Paris République"],
  }, NOW).ok, false, "le Comptable ne peut pas modifier ses propres droits");
  const enabled = writeMemberAccess(SCHOOL, manager, invitedUser.id, {
    permissions: ["comptabilite.voir", "comptabilite.exporter"],
    office: null,
    offices: ["Paris République"],
  }, NOW);
  assert.equal(enabled.ok, true);
  assert.equal(can(findUserById(invitedUser.id)!, "comptabilite.exporter"), true);
  const revoked = writeMemberStatus(SCHOOL, manager, invitedUser.id, "desactive", NOW);
  assert.equal(revoked.ok, true);
  assert.equal(findUserById(invitedUser.id), null);
});

test("Échéances : reste dû séparé entre retard et non échu, paiements signalés exclus", () => {
  const comptable = user();
  const t = tenantState(SCHOOL, NOW);
  const student = t.students.get("u-jules");
  assert.ok(student);
  const oldInstallments = structuredClone(student.installments);
  const oldPayments = structuredClone(student.payments);
  try {
    student.installments = [
      { id: "mission08-deadline-overdue", label: "Échéance partiellement réglée", amount: 600, hours: 0, dueAt: "2026-12-01T00:00:00.000Z", status: "en_retard", invoiceNumber: "MISSION08-OVERDUE" },
      { id: "mission08-deadline-future", label: "Échéance future", amount: 600, hours: 0, dueAt: "2027-01-15T00:00:00.000Z", status: "a_venir", invoiceNumber: "MISSION08-FUTURE" },
    ];
    student.payments.push({ id: "mission08-part-payment", date: NOW.toISOString(), amount: 400, method: "carte", hours: 0, invoiceNumber: "MISSION08-OVERDUE" });
    const overdueRows = readAccountingRows(comptable, SCHOOL, "Paris République", "echeancier", "MISSION08-OVERDUE", "tous", 1, NOW);
    const futureRows = readAccountingRows(comptable, SCHOOL, "Paris République", "echeancier", "MISSION08-FUTURE", "tous", 1, NOW);
    assert.equal(overdueRows.rows[0]?.left, 20_000);
    assert.equal(futureRows.rows[0]?.left, 60_000);
    const beforePending = readAccountingSnapshot(comptable, SCHOOL, "Paris République", "mois", null, null, NOW);

    const pending = writeCashEntry(SCHOOL, { id: "u-test-cash", tenantSlug: SCHOOL, role: "gerant", firstName: "Test", lastName: "Caisse", email: "test@example.fr", twoFactorEnabled: false, permissions: [] }, {
      studentId: "u-jules", amount: 501, method: "carte", hours: 0,
    }, NOW);
    assert.equal(pending.ok, true);
    if (pending.ok) assert.equal(pending.data.entry.status, "a_valider");
    const after = readAccountingSnapshot(comptable, SCHOOL, "Paris République", "mois", null, null, NOW);
    assert.equal(after.totals.overdue, beforePending.totals.overdue);
    assert.equal(after.totals.notDue, beforePending.totals.notDue);
    assert.equal(after.totals.collected, beforePending.totals.collected);
  } finally {
    student.installments = oldInstallments;
    student.payments = oldPayments;
  }
});

test("Résumé et détail : la carte facturé net égale les factures moins les avoirs; encaissements cohérents", () => {
  const comptable = user();
  const snapshot = readAccountingSnapshot(comptable, SCHOOL, "Paris République", "douze-mois", null, null, NOW);
  const from = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(snapshot.range.from));
  const to = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.parse(snapshot.range.to) - 1));
  const allRows = (tab: "factures" | "paiements") => {
    const first = readAccountingRows(comptable, SCHOOL, "Paris République", tab, "", "tous", 1, NOW, from, to);
    return [...first.rows, ...Array.from({ length: first.pageCount - 1 }, (_, index) => readAccountingRows(comptable, SCHOOL, "Paris République", tab, "", "tous", index + 2, NOW, from, to).rows).flat()];
  };
  const billRows = allRows("factures");
  const paymentRows = allRows("paiements");
  assert.equal(billRows.reduce((sum, row) => sum + row.total, 0), snapshot.totals.billed);
  assert.equal(paymentRows.reduce((sum, row) => sum + row.total, 0), snapshot.totals.collected);
  assert.equal(snapshot.alerts.overdue.reduce((sum, row) => sum + row.left, 0), snapshot.totals.overdue);
  const sorted = readAccountingRows(comptable, SCHOOL, "Paris République", "factures", "", "tous", 1, NOW, from, to, "montant-desc");
  assert.ok(sorted.rows.every((row, index) => index === 0 || sorted.rows[index - 1]!.total >= row.total));
});

test("Avoir : les montants signés réduisent le facturé net TTC et HT", () => {
  const from = "2026-12-01T00:00:00.000Z";
  const to = "2027-01-01T00:00:00.000Z";
  const documents = [
    { kind: "facture" as const, issuedAt: "2026-12-10T10:00:00.000Z", totals: { totalTtc: 120_000, totalHt: 100_000 } },
    { kind: "avoir" as const, issuedAt: "2026-12-20T10:00:00.000Z", totals: { totalTtc: -20_000, totalHt: -16_667 } },
    { kind: "devis" as const, issuedAt: "2026-12-21T10:00:00.000Z", totals: { totalTtc: 90_000, totalHt: 75_000 } },
  ];
  assert.equal(billedBetween(documents, from, to), 100_000);
  assert.equal(billedHtBetween(documents, from, to), 83_333);
});

