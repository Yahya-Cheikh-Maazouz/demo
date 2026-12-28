import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { billedBetween, billedHtBetween, listPeriodOf, readAccountingRows, readAccountingSnapshot } from "@/lib/mock/comptable";
import { readDashboardPendingCollections } from "@/lib/mock/dashboard";
import { authenticate, findUserById, settleInstallment, tenantState, writeCashEntry } from "@/lib/mock/store";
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

test("Fichiers « use server » : uniquement des fonctions async (ni le build ni les types ne le voient)", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).map((file) => `src/${file}`).filter((file) => /\.tsx?$/.test(file) && /^["']use server["']/.test(readFileSync(file, "utf8")));
  assert.ok(files.length > 0);
  for (const file of files) assert.doesNotMatch(readFileSync(file, "utf8"), /^export (?!async function|type |interface )/m, file);
});

test("Création : mot de passe provisoire propre au compte, gardé après un redémarrage", () => {
  const manager = findUserById("u-gerant-dupont")!;
  const input = { firstName: "Claire", lastName: "Provisoire", email: "mission08-provisoire@exemple.fr", role: "comptable" as const, office: null, offices: ["Paris République"] };
  const created = writeInviteMember(SCHOOL, manager, input, NOW);
  assert.ok(created.ok);
  assert.equal(authenticate(SCHOOL, input.email, "demo1234", NOW).ok, false);
  assert.equal(authenticate(SCHOOL, input.email, created.data.provisionalPassword, NOW).ok, true);
  const kept = (globalThis as unknown as { __aeCreatedAccounts: Map<string, { email: string }> }).__aeCreatedAccounts;
  assert.equal(kept.get(created.data.member.id)?.email, input.email, "les clés __ae… sont enregistrées avec l'état");
});

test("Échéancier : sans période choisie, la liste ouverte par une carte contient toutes ses échéances", () => {
  assert.equal(listPeriodOf("echeancier", null, null, null), "toutes");
  assert.equal(listPeriodOf("factures", null, null, null), "mois");
  assert.equal(listPeriodOf("echeancier", "toutes", "2026-12-01", "2026-12-31"), "personnalise");
  const comptable = user();
  const { totals } = readAccountingSnapshot(comptable, SCHOOL, null, "mois", null, null, NOW);
  for (const [status, expected] of [["non_echu", totals.notDue], ["en_retard", totals.overdue]] as const) {
    const list = readAccountingRows(comptable, SCHOOL, null, "echeancier", "", status, 1, NOW, "", "");
    assert.equal(list.pageCount, 1);
    assert.equal(list.rows.reduce((sum, row) => sum + row.left, 0), expected);
  }
});

test("Historique : un règlement ultérieur, entier ou partiel, laisse intact l'impayé de fin de mois", () => {
  const comptable = user();
  const t = tenantState(SCHOOL, NOW);
  const student = t.students.get("u-jules")!;
  const before = structuredClone({ installments: student.installments, payments: student.payments, invoices: t.invoices });
  const months = () => readAccountingYear(comptable, SCHOOL, null, NOW).months;
  const november = () => months().find((month) => month.key === "2026-11")!.overdueAtClose;
  try {
    const base = { november: november(), current: months().at(-1)!.overdueAtClose };
    const due = { label: "Échéance", amount: 600, hours: 0, dueAt: "2026-11-10T09:00:00.000Z", status: "en_retard" as const };
    student.installments.push({ ...due, id: "histo-entier" }, { ...due, id: "histo-partiel" }, { ...due, id: "histo-futur", dueAt: "2026-12-30T09:00:00.000Z", status: "a_venir" });
    assert.equal(november(), base.november + 120_000);
    const paidAt = new Date("2026-12-20T10:00:00.000Z");
    settleInstallment(t, student, student.installments.find((i) => i.id === "histo-entier")!, paidAt, "carte");
    settleInstallment(t, student, student.installments.find((i) => i.id === "histo-partiel")!, paidAt, "carte", { amount: 400 });
    assert.equal(november(), base.november + 120_000);
    assert.equal(months().at(-1)!.overdueAtClose, base.current + 20_000, "mois en cours : reste dû du jour, sans l'échéance du 30");
  } finally {
    student.installments = before.installments;
    student.payments = before.payments;
    t.invoices = before.invoices;
  }
});

test("Pièces sans agence : comptées avec toute l'école, exclues et signalées sur une partie des agences", () => {
  const comptable = user();
  const t = tenantState(SCHOOL, NOW);
  const whole = readAccountingSnapshot(comptable, SCHOOL, null, "mois", null, null, NOW);
  assert.equal(whole.scope.partial, false);
  const manager = readDashboardPendingCollections(SCHOOL, NOW).reduce((sum, row) => sum + Math.round(row.left * 100), 0);
  assert.equal(whole.totals.notDue + whole.totals.overdue, manager, "même reste dû que le tableau de bord du gérant");
  t.settings.offices.push("Agence test");
  try {
    const part = readAccountingSnapshot(comptable, SCHOOL, null, "mois", null, null, NOW);
    assert.equal(part.scope.partial, true);
    assert.ok(part.documents.length < whole.documents.length);
    assert.ok(part.documents.every((doc) => doc.beneficiaryName !== null));
  } finally {
    t.settings.offices.pop();
  }
});
