// « Finances » of the student file: the four figures, then documents, payments or schedule.

import Link from "next/link";
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { KIND_LABEL, statusMetaOf, staffDocumentHref } from "@/features/administratif/devis/meta";
import { quoteHref } from "@/features/evaluation/staff/meta";
import { PAYMENT_METHOD_META } from "@/features/paiements/payment-meta";
import { compact } from "@/features/relances/compact";
import { Tag } from "@/features/relances/ui";
import { BookingControlPanel } from "@/features/reglages/booking-unblock";
import { BalanceSummary } from "@/features/solde/balance-summary";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateShort, formatHours } from "@/lib/format";
import type { BillingDocument, StudentFile } from "@/lib/types";
import { accountOf, accountPayments, hasPendingCheque, isLate } from "./student-account";
import { BankChequeButton, PaymentButton } from "./student-payment";

const CARD = "rounded-xl border border-line bg-surface shadow-card";
const money = (cents: number) => formatCurrency(cents / 100);

export const FINANCE_VIEWS = [["documents", "Documents"], ["reglements", "Règlements"], ["echeancier", "Échéancier"]] as const;
export type FinanceView = (typeof FINANCE_VIEWS)[number][0];

/** What the payment dialog offers, the oldest due date first. */
export const invoicesToSettle = (documents: BillingDocument[]) => accountOf(documents, { left: 0, overdue: 0 }).toPay.map((d) => ({ number: d.number, title: `${d.title} · ${d.number}`, left: d.left ?? 0 }));

function DocumentState({ doc, now }: { doc: BillingDocument; now: string }) {
  if (doc.kind !== "facture" || doc.status === "annulee") {
    const { label, tone } = statusMetaOf(doc);
    return <Tag tone={doc.status === "annulee" ? "neutral" : tone === "brand" ? "success" : tone}>{label}</Tag>;
  }
  return (
    <span className="flex flex-wrap gap-1">
      {doc.status === "payee" ? !hasPendingCheque(doc) && <Tag tone="success">Réglée</Tag> : isLate(doc, now) ? <Tag tone="danger">En retard</Tag> : <Tag tone="info">À régler</Tag>}
      {hasPendingCheque(doc) && <Tag tone="warning">Chèque en portefeuille</Tag>}
      {doc.payments && !!doc.left && <Tag tone="neutral">Règlement partiel</Tag>}
    </span>
  );
}

function Table({ title, head, empty, children }: { title: string; head: [string, string, string]; empty: string | null; children: ReactNode }) {
  return (
    <section aria-labelledby="finance-detail" className={cn(CARD, "overflow-hidden")}>
      <h3 id="finance-detail" className="px-3.5 py-3 text-lg font-bold text-ink">{title}</h3>
      {empty ? <p className="border-t border-line px-3.5 py-6 text-sm text-ink-muted">{empty}</p> : (
        <table className="w-full text-left text-sm">
          <thead className="border-y border-line bg-subtle/60 text-xs tracking-[0.04em] text-ink-muted uppercase"><tr>{head.map((label, i) => <th key={label} scope="col" className={cn("px-3.5 py-2.5 font-semibold", i === 0 ? "w-[48%]" : i === 1 && "w-[23%]")}>{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{children}</tbody>
        </table>
      )}
    </section>
  );
}

const KIND_TONE = { devis: "info", facture: "neutral", avoir: "warning" } as const;

function Row({ kind, title, href, detail, amount, note, children }: { kind?: BillingDocument["kind"]; title: string; href?: string; detail: string; amount: string; note?: string | null; children: ReactNode }) {
  return (
    <tr className="align-middle">
      <th scope="row" className="px-3.5 py-2.5 font-normal">
        {kind && <Tag strong tone={KIND_TONE[kind]} className="mr-1.5 align-[1px]">{KIND_LABEL[kind]}</Tag>}
        {href ? <Link href={href} className="font-semibold text-ink hover:text-brand hover:underline">{title}</Link> : <span className="font-semibold text-ink">{title}</span>}
        <span className="mt-0.5 block text-xs text-ink-muted">{detail}</span>
      </th>
      <td className="px-3.5 py-2.5 font-semibold whitespace-nowrap text-ink tabular-nums">{amount}{note && <span className="block text-xs font-medium text-ink-muted">{note}</span>}</td>
      <td className="px-3.5 py-2.5">{children}</td>
    </tr>
  );
}

const REMINDERS = [
  ["Numérotation continue", "Numéroter les factures et avoirs sans rupture et conserver les pièces émises."],
  ["TVA détaillée", "Afficher le montant HT, le taux et le montant de TVA, ou la mention d’exonération applicable."],
  ["Correction par avoir", "Relier chaque avoir à la facture d’origine."],
  ["Espèces plafonnées", "Vérifier le plafond de 1 000 € pour les encaissements concernés."],
] as const;

type Rights = { invoice: boolean; collect: boolean; unblock: boolean };

export function StudentFinances({ file, documents, due, view, rights }: { file: StudentFile; documents: BillingDocument[]; due: { left: number; overdue: number }; view: FinanceView; rights: Rights }) {
  const { profile, now } = file;
  const id = encodeURIComponent(profile.id);
  const name = `${profile.firstName} ${profile.lastName}`;
  const account = accountOf(documents, due);
  const payments = accountPayments(documents, file.payments);
  const count = account.toPay.length;
  const cashHref = rights.collect ? `/gestion/caisse?eleve=${id}` : null;
  const linkTo = (number: string) => (rights.invoice ? staffDocumentHref(number) : undefined);
  const boxes = [["Total facturé TTC", account.billed], ["Encaissé", account.received], ["En retard", account.overdue]] as const;
  return (
    <div className="space-y-3">
      <section aria-labelledby="finance-titre" className={cn(CARD, "flex flex-wrap items-center justify-between gap-3 p-3.5")}>
        <div>
          <h2 id="finance-titre" className="text-lg! leading-tight font-bold text-ink">Finance</h2>
          <p className="mt-0.5 text-sm text-ink-muted">{name} · {file.balance.packageName || "formule à déterminer après l’évaluation"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/gestion/eleves/${id}/releve`} className={compact()}>Imprimer le relevé</Link>
          {rights.invoice && !profile.archived && <Link href={quoteHref(profile.id)} className={compact()}>+ Nouveau devis</Link>}
          {rights.invoice && !profile.archived && <Link href={`/gestion/administratif/devis-factures/nouveau?type=facture&eleve=${id}`} className={compact()}>+ Nouvelle facture</Link>}
          {(rights.invoice || cashHref) && !profile.archived && (account.left > 0
            ? <PaymentButton invoices={rights.invoice ? invoicesToSettle(documents) : []} cashHref={cashHref}>Enregistrer un règlement</PaymentButton>
            : <button type="button" disabled title="Aucune facture à régler" className={compact("green")}>Enregistrer un règlement</button>)}
        </div>
      </section>

      <dl className={cn(CARD, "grid overflow-hidden sm:grid-cols-[1fr_2fr]")}>
        <div className="bg-brand-soft px-4 py-3">
          <dt className="text-sm text-ink-muted">Reste à payer</dt>
          <dd>
            <span className="block text-[21px] leading-tight font-bold text-brand tabular-nums">{money(account.left)}</span>
            <span className="mt-1 inline-block rounded-full bg-surface px-2 py-px text-xs font-semibold text-brand">{count === 0 ? "Aucune facture à régler" : `${count} ${count > 1 ? "factures" : "facture"} à régler`}</span>
            {account.notInvoiced > 0 && <span className="mt-1 block text-xs text-ink-muted">dont {money(account.notInvoiced)} d’échéances non facturées</span>}
          </dd>
        </div>
        <div className="grid grid-cols-3 gap-2 p-2">
          {boxes.map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-lg border border-line bg-surface px-2.5 py-1.5 shadow-sm">
              <dt className="text-sm text-ink-muted">{label}</dt>
              <dd className={cn("text-base font-bold tabular-nums", label === "En retard" && value > 0 ? "text-danger" : "text-ink")}>{money(value)}</dd>
            </div>
          ))}
        </div>
      </dl>

      <nav aria-label="Détail des finances" className="flex flex-wrap gap-2">
        {FINANCE_VIEWS.map(([key, label]) => (
          <Link key={key} href={`/gestion/eleves/${id}?onglet=finances&finance=${key}`} scroll={false} aria-current={view === key ? "page" : undefined} className={cn("az-btn border shadow-sm", view === key ? "border-brand/50 bg-brand-soft text-brand" : "border-line bg-surface text-ink hover:bg-subtle")}>{label}</Link>
        ))}
      </nav>

      {view === "documents" && (
        <Table title="Documents" head={["Document", "Montant TTC", "État"]} empty={documents.length ? null : "Aucun document enregistré pour cet élève."}>
          {documents.map((d) => (
            <Row key={d.id} kind={d.kind} title={d.title} href={linkTo(d.number)} detail={`${d.number} · ${formatDateShort(d.issuedAt)}`} amount={money(d.totals.totalTtc)} note={d.payments && d.left ? `Reste ${money(d.left)}` : null}><DocumentState doc={d} now={now} /></Row>
          ))}
        </Table>
      )}

      {view === "reglements" && <>
        <Table title="Règlements" head={["Règlement", "Montant", "État"]} empty={payments.length ? null : "Aucun règlement reçu."}>
          {payments.map((p) => (
            <Row key={p.id} title={`${PAYMENT_METHOD_META[p.method].label} · ${p.title}`} href={linkTo(p.number)} detail={`${formatDateShort(p.at)} · ${p.number}`} amount={money(p.amount)} note={p.hours > 0 ? `+ ${formatHours(p.hours)}` : null}>
              {p.bankedAt === null
                ? <span className="flex flex-wrap items-center gap-2"><Tag tone="warning">Chèque en portefeuille</Tag>{rights.invoice && <BankChequeButton number={p.number} paymentId={p.id.slice(p.number.length + 1)} />}</span>
                : <Tag tone="success">{p.bankedAt ? `Remis en banque le ${formatDateShort(p.bankedAt)}` : "Encaissé"}</Tag>}
            </Row>
          ))}
        </Table>
        <section aria-label="Solde d’heures" className={cn(CARD, "p-4")}><BalanceSummary balance={file.balance} headline="Heures restantes après les réservations" /></section>
      </>}

      {view === "echeancier" && <>
        <Table title="Échéancier" head={["Échéance", "Montant", "État"]} empty={file.installments.length + count ? null : "Aucune échéance enregistrée."}>
          {account.toPay.filter((d) => !d.installmentId).map((d) => <Row key={d.id} title={d.title} href={linkTo(d.number)} detail={`Facture ${d.number} · échéance ${formatDateShort(d.dueAt ?? d.issuedAt)}`} amount={money(d.left ?? 0)}><DocumentState doc={d} now={now} /></Row>)}
          {file.installments.map((i) => {
            const late = i.status !== "payee" && Date.parse(i.dueAt) < Date.parse(now);
            const invoice = i.invoiceNumber ?? i.depositInvoice;
            return <Row key={i.id} title={i.label} href={i.depositInvoice && linkTo(i.depositInvoice)} detail={[`Échéance ${formatDateShort(i.dueAt)}`, i.contractReference, invoice && `Facture ${invoice}`].filter(Boolean).join(" · ")} amount={formatCurrency(i.amount)}><Tag tone={i.status === "payee" ? "success" : late ? "danger" : "info"}>{i.status === "payee" ? "Réglée" : late ? "En retard" : "À venir"}</Tag></Row>;
          })}
        </Table>
        <BookingControlPanel studentId={profile.id} firstName={profile.firstName} control={file.bookingControl} canManage={rights.unblock && !profile.archived} />
      </>}

      <section aria-label="Rappels de facturation" className={cn(CARD, "overflow-hidden")}>
        <dl className="-mt-px -ml-px grid sm:grid-cols-2 2xl:grid-cols-4">
          {REMINDERS.map(([title, text]) => <div key={title} className="border-t border-l border-line px-3 py-2.5"><dt className="flex items-center gap-1 text-sm font-semibold text-ink"><Check className="size-3.5 text-brand" aria-hidden />{title}</dt><dd className="mt-0.5 text-[13px] text-ink-muted">{text}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
