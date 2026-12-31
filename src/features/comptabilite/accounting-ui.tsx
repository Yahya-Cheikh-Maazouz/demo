import Link from "next/link";
import { ArrowDownToLine, ArrowRight, CircleHelp, FileSearch, LockKeyhole, ReceiptText } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatCurrency, formatDateShort } from "@/lib/format";
import type { AccountingRow, AccountingScope } from "@/lib/mock/comptable";

const money = (amount: number) => formatCurrency(amount / 100);

export function AccountingTitle({ title, description, scope, office, searchable = false, query = "" }: { title: string; description: string; scope: AccountingScope; office?: string | null; searchable?: boolean; query?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl leading-tight font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
          <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-line bg-subtle px-2.5 text-xs font-semibold text-ink-muted">
            <LockKeyhole className="size-3.5" aria-hidden /> Lecture seule
          </span>
        </div>
        <p className="mt-1 text-sm text-ink-muted">{description}</p>
        {scope.partial && !scope.noAssignment && !scope.invalidSelection && <p className="mt-1 text-xs text-ink-muted">Vue limitée à une partie des agences : les pièces sans agence (société, prospect) ne sont pas comptées.</p>}
      </div>
      {searchable && <form action="/gestion/comptabilite/documents" method="get" role="search" className="flex min-w-[min(100%,18rem)] flex-1 items-center gap-2 sm:max-w-xl">
        {office && <input type="hidden" name="office" value={office} />}
        <input type="hidden" name="tab" value="factures" />
        <label className="sr-only" htmlFor="accounting-search">Rechercher une pièce ou un payeur autorisé</label>
        <input id="accounting-search" name="q" defaultValue={query} placeholder="Référence, facture, devis, avoir, règlement, payeur" className="h-9 min-w-0 flex-1 rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-subtle" />
        <button type="submit" className="az-btn h-9 border border-line-strong bg-surface px-3 text-sm font-semibold text-ink">Rechercher</button>
      </form>}
      <form method="get" className="flex min-h-9 items-center gap-2">
        {scope.offices.length > 1 ? (
          <label className="sr-only" htmlFor="compta-agence">Agence autorisée</label>
        ) : null}
        {scope.offices.length > 1 ? (
          <select id="compta-agence" name="office" defaultValue={office || "toutes"} className="h-9 rounded-xl border border-line-strong bg-surface px-3 text-sm font-medium text-ink">
            <option value="toutes">Toutes les agences autorisées</option>
            {scope.offices.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        ) : scope.offices.length === 1 ? (
          <span className="rounded-xl border border-line bg-surface px-3 py-2 text-sm font-medium text-ink-muted">{scope.offices[0]}</span>
        ) : (
          <span className="rounded-xl border border-warning/40 bg-warning/5 px-3 py-2 text-sm font-semibold text-warning">Aucune agence autorisée</span>
        )}
        {scope.offices.length > 1 && <button className="az-btn border border-line-strong bg-surface px-3 text-sm font-semibold text-ink" type="submit">Appliquer</button>}
      </form>
    </div>
  );
}

export function PeriodPicker({ office, period = "mois", from, to }: { office: string | null; period?: string; from?: string; to?: string }) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-2 rounded-2xl border border-line bg-surface p-3 shadow-card">
      {office && <input type="hidden" name="office" value={office} />}
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">
        Période
        <select name="period" defaultValue={period} className="h-9 min-w-40 rounded-xl border border-line-strong bg-surface px-3 text-sm font-medium text-ink">
          <option value="mois">Mois en cours</option>
          <option value="precedent">Mois précédent</option>
          <option value="trois-mois">Trois mois</option>
          <option value="douze-mois">Douze mois</option>
          <option value="personnalise">Intervalle personnalisé</option>
        </select>
      </label>
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">
        Du
        <input type="date" name="from" defaultValue={from} className="h-9 rounded-xl border border-line-strong bg-surface px-2 text-sm text-ink" />
      </label>
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">
        Au
        <input type="date" name="to" defaultValue={to} className="h-9 rounded-xl border border-line-strong bg-surface px-2 text-sm text-ink" />
      </label>
      <button className="az-btn h-9 border border-brand bg-brand px-3 text-sm font-semibold text-on-brand" type="submit">Appliquer</button>
    </form>
  );
}

export function AccountingCards({ cards }: { cards: Array<{ label: string; value: number; note: string; href: string; tone?: "warning" | "danger" }> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <Link key={card.label} href={card.href} className="group rounded-2xl border border-line bg-surface p-4 shadow-card transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-raised focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20">
          <p className="text-sm font-semibold text-ink-muted">{card.label}</p>
          <p className={`mt-2 text-2xl font-bold tabular-nums ${card.tone === "danger" ? "text-danger" : card.tone === "warning" ? "text-warning" : "text-ink"}`}>{money(card.value)}</p>
          <p className="mt-2 flex items-center justify-between gap-2 text-xs text-ink-muted"><span>{card.note}</span><ArrowRight className="size-4 shrink-0 text-brand transition-transform group-hover:translate-x-0.5" aria-hidden /></p>
        </Link>
      ))}
    </div>
  );
}

export function AccountingChart({ months }: { months: Array<{ label: string; billed: number; collected: number }> }) {
  const maximum = Math.max(1, ...months.flatMap((month) => [month.billed, month.collected]));
  return (
    <Card>
      <CardHeader title="Facturé / encaissé · six mois" description="Flux calculés à partir des factures, avoirs et règlements enregistrés." icon={<ReceiptText className="size-5" aria-hidden />} />
      <CardBody>
        <div className="grid grid-cols-6 items-end gap-2 sm:gap-3" role="img" aria-label="Comparaison mensuelle du facturé et des encaissements">
          {months.map((month) => (
            <div key={month.label} className="grid min-w-0 justify-items-center gap-2">
              <div className="flex h-40 w-full max-w-20 items-end justify-center gap-1 rounded-t-lg border-b border-line bg-subtle px-1">
                <span title={`Facturé ${money(month.billed)}`} className="w-1/2 rounded-t bg-brand/85" style={{ height: `${Math.max(2, month.billed / maximum * 100)}%` }} />
                <span title={`Encaissé ${money(month.collected)}`} className="w-1/2 rounded-t bg-[#9bbdb5]" style={{ height: `${Math.max(2, month.collected / maximum * 100)}%` }} />
              </div>
              <span className="truncate text-xs font-semibold capitalize text-ink-muted">{month.label}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted"><span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-brand/85" />Facturé net</span><span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-[#9bbdb5]" />Encaissé confirmé</span></div>
      </CardBody>
    </Card>
  );
}

export function AccountingYearChart({ months }: { months: Array<{ label: string; billed: number; collected: number }> }) {
  const maximum = Math.max(1, ...months.flatMap((month) => [Math.abs(month.billed), month.collected]));
  return (
    <Card>
      <CardHeader title="Flux comptables · douze mois" description="Facturé net et encaissements confirmés par mois." icon={<ReceiptText className="size-5" aria-hidden />} />
      <CardBody><div className="overflow-x-auto"><div className="grid min-w-[760px] grid-cols-12 items-end gap-2" role="img" aria-label="Comparaison mensuelle du facturé net et des encaissements sur douze mois">
        {months.map((month) => <div key={month.label} className="grid min-w-0 justify-items-center gap-2"><div className="flex h-36 w-full items-end justify-center gap-1 rounded-t-lg border-b border-line bg-subtle px-1"><span title={`Facturé ${money(month.billed)}`} className={`w-1/2 rounded-t ${month.billed < 0 ? "bg-danger/70" : "bg-brand/85"}`} style={{ height: `${Math.max(2, Math.abs(month.billed) / maximum * 100)}%` }} /><span title={`Encaissé ${money(month.collected)}`} className="w-1/2 rounded-t bg-[#9bbdb5]" style={{ height: `${Math.max(2, month.collected / maximum * 100)}%` }} /></div><span className="truncate text-xs font-semibold capitalize text-ink-muted max-sm:text-[10px]">{month.label}</span></div>)}
      </div></div><div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted"><span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-brand/85" />Facturé net</span><span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-[#9bbdb5]" />Encaissé confirmé</span></div></CardBody>
    </Card>
  );
}

const statusLabel: Record<string, string> = {
  brouillon: "Brouillon", a_signer: "Envoyé", signe: "Signé", refuse: "Refusé", expire: "Expiré", a_payer: "À payer", payee: "Soldée", annulee: "Annulée", emis: "Émise", encaisse: "Encaissé", en_retard: "En retard", a_venir: "À venir", partiellement_payee: "Paiement partiel",
};
const methodLabel: Record<string, string> = { carte: "Carte", klarna: "Klarna", especes: "Espèces", cheque: "Chèque", virement: "Virement" };

export function AccountingRowsTable({ rows, total, page, pageCount, office, tab, q, status, period, sort, from, to }: { rows: AccountingRow[]; total: number; page: number; pageCount: number; office: string | null; tab: string; q: string; status: string; period: string; sort: string; from?: string; to?: string }) {
  const query = new URLSearchParams({ tab, q, status, period, sort, office: office ?? "", from: from ?? "", to: to ?? "" });
  const previous = new URLSearchParams(query); previous.set("page", String(Math.max(1, page - 1)));
  const next = new URLSearchParams(query); next.set("page", String(Math.min(pageCount, page + 1)));
  return (
    <Card>
      <CardHeader title="Pièces consultables" description={`${total} ligne${total === 1 ? "" : "s"} dans le périmètre autorisé`} icon={<FileSearch className="size-5" aria-hidden />} />
      <CardBody>
        {rows.length === 0 ? (
          <div className="grid min-h-40 place-content-center justify-items-center gap-2 rounded-xl border border-dashed border-line px-4 text-center text-sm text-ink-muted"><FileSearch className="size-6" aria-hidden /><p>Aucune pièce ne correspond à ces filtres.</p></div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="az-stack w-full min-w-[880px] border-collapse text-left text-sm">
              <thead className="bg-subtle text-xs font-bold uppercase tracking-wide text-ink-muted"><tr><th className="px-2 py-2.5">Date</th><th className="px-2 py-2.5">Référence</th><th className="px-2 py-2.5">Payeur</th><th className="px-2 py-2.5">Type / statut</th><th className="px-2 py-2.5 text-right">TTC</th><th className="px-2 py-2.5 text-right">Réglé</th><th className="px-2 py-2.5 text-right">Reste dû</th><th className="px-2 py-2.5">Échéance</th><th className="px-2 py-2.5">Mode</th></tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr key={row.id} className="bg-surface hover:bg-subtle/60">
                    <td data-label="Date" className="whitespace-nowrap px-2 py-2.5 text-ink-muted">{formatDateShort(row.date)}</td>
                    <td data-label="Référence" className="px-2 py-2.5 font-semibold text-ink">{row.documentNumber ? <Link className="underline decoration-line-strong underline-offset-2 hover:text-brand" href={`/gestion/comptabilite/documents/${encodeURIComponent(row.documentNumber)}?${new URLSearchParams({ ...Object.fromEntries(query), office: office ?? "" })}`}>{row.reference}</Link> : row.reference}</td>
                    <td data-label="Payeur" className="max-w-56 truncate px-2 py-2.5 text-ink"><span>{row.client}{row.beneficiary && row.beneficiary !== row.client ? <span className="block text-xs text-ink-muted">Élève bénéficiaire : {row.beneficiary}</span> : null}</span></td>
                    <td data-label="Type / statut" className="px-2 py-2.5"><span><span className="font-medium">{row.kind}</span><span className="ml-2 rounded-full bg-subtle px-2 py-0.5 text-xs text-ink-muted">{statusLabel[row.status] ?? row.status}</span></span></td>
                    <td data-label="TTC" className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{money(row.total)}</td>
                    <td data-label="Réglé" className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{money(row.paid)}</td>
                    <td data-label="Reste dû" className="whitespace-nowrap px-2 py-2.5 text-right font-semibold tabular-nums">{money(row.left)}</td>
                    <td data-label="Échéance" className="whitespace-nowrap px-2 py-2.5 text-ink-muted">{row.dueAt ? formatDateShort(row.dueAt) : "—"}</td>
                    <td data-label="Mode" className="whitespace-nowrap px-2 py-2.5 text-ink-muted">{row.method ? methodLabel[row.method] ?? row.method : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pageCount > 1 && <div className="mt-3 flex items-center justify-between text-sm"><span className="text-ink-muted">Page {page} sur {pageCount}</span><div className="flex gap-2"><Link aria-disabled={page <= 1} className="az-btn border border-line px-3 text-ink aria-disabled:pointer-events-none aria-disabled:opacity-50" href={`?${previous}`}>Précédent</Link><Link aria-disabled={page >= pageCount} className="az-btn border border-line px-3 text-ink aria-disabled:pointer-events-none aria-disabled:opacity-50" href={`?${next}`}>Suivant</Link></div></div>}
      </CardBody>
    </Card>
  );
}

export function AccountingFilterForm({ office, tab, q, status, period, sort, from, to }: { office: string | null; tab: string; q?: string; status?: string; period: string; sort: string; from?: string; to?: string }) {
  return (
    <form method="get" className="grid gap-2 rounded-2xl border border-line bg-surface p-3 shadow-card sm:grid-cols-3 sm:items-end lg:grid-cols-4 2xl:grid-cols-[minmax(12rem,2fr)_repeat(5,minmax(10rem,1fr))_auto]">
      <input type="hidden" name="tab" value={tab} />
      {office && <input type="hidden" name="office" value={office} />}
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">Référence ou payeur<input name="q" defaultValue={q} placeholder="N° de pièce ou nom autorisé" className="h-9 rounded-xl border border-line-strong bg-surface px-3 text-sm font-normal text-ink placeholder:text-ink-subtle" /></label>
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">Statut<select name="status" defaultValue={status || "tous"} className="h-9 rounded-xl border border-line-strong bg-surface px-2 text-sm font-medium text-ink"><option value="tous">Tous</option><option value="brouillon">Brouillon</option><option value="a_payer">À payer</option><option value="partiellement_payee">Paiement partiel</option><option value="payee">Soldée</option><option value="en_retard">En retard</option><option value="non_echu">Non échue</option><option value="a_signer">Envoyé</option><option value="signe">Signé</option><option value="refuse">Refusé</option><option value="expire">Expiré</option><option value="annulee">Annulée</option><option value="emis">Émise</option><option value="encaisse">Encaissé</option><option value="a_venir">À venir</option></select></label>
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">Période<select name="period" defaultValue={period} className="h-9 rounded-xl border border-line-strong bg-surface px-2 text-sm font-medium text-ink"><option value="toutes">Toutes les dates</option><option value="mois">Mois en cours</option><option value="precedent">Mois précédent</option><option value="trois-mois">Trois mois</option><option value="douze-mois">Douze mois</option><option value="personnalise">Personnalisée</option></select></label>
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">Tri<select name="sort" defaultValue={sort} className="h-9 rounded-xl border border-line-strong bg-surface px-2 text-sm font-medium text-ink"><option value="date-desc">Plus récent</option><option value="date-asc">Plus ancien</option><option value="montant-desc">Montant décroissant</option><option value="reference-asc">Référence A → Z</option></select></label>
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">Du<input type="date" name="from" defaultValue={from} className="h-9 rounded-xl border border-line-strong bg-surface px-2 text-sm text-ink" /></label>
      <label className="grid gap-1 text-xs font-semibold text-ink-muted">Au<input type="date" name="to" defaultValue={to} className="h-9 rounded-xl border border-line-strong bg-surface px-2 text-sm text-ink" /></label>
      <button type="submit" className="az-btn h-9 border border-brand bg-brand px-4 text-sm font-semibold text-on-brand">Filtrer</button>
    </form>
  );
}

export function AccountingTabs({ active, office, period, sort, from, to, q, status }: { active: string; office: string | null; period: string; sort: string; from?: string; to?: string; q?: string; status?: string }) {
  const tabs = [
    ["factures", "Factures"], ["devis", "Devis"], ["avoirs", "Avoirs"], ["paiements", "Paiements"], ["echeancier", "Échéancier"], ["factures-recues", "Factures reçues"], ["e-reporting", "E-reporting"],
  ];
  return <nav aria-label="Rubriques financières" className="mb-3 flex gap-1 overflow-x-auto rounded-2xl border border-line bg-surface p-1.5 shadow-card">{tabs.map(([key, label]) => { const params = new URLSearchParams({ tab: key, sort, q: q ?? "", status: status ?? "tous" }); /* The « Échéancier » has its own default period. */ if ((key === "echeancier") === (active === "echeancier")) { params.set("period", period); params.set("from", from ?? ""); params.set("to", to ?? ""); } if (office) params.set("office", office); return <Link key={key} href={`/gestion/comptabilite/documents?${params}`} aria-current={active === key ? "page" : undefined} className={`min-h-9 shrink-0 rounded-xl px-3 py-2 text-sm font-semibold ${active === key ? "bg-brand-soft text-brand-strong" : "text-ink-muted hover:bg-subtle"}`}>{label}</Link>; })}</nav>;
}

// A plain link: <Link> would prefetch the route and log an export nobody asked for.
export function ExportControl({ enabled, href }: { enabled: boolean; href: string }) {
  return enabled ? <a href={href} download data-ui-button="" className={buttonStyles({ variant: "secondary" })}><ArrowDownToLine className="size-4" aria-hidden />Exporter CSV</a> : <span role="status" aria-label="Export désactivé. Autorisation non attribuée." className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-line bg-subtle px-3 text-sm font-semibold text-ink-subtle"><LockKeyhole className="size-4" aria-hidden />Export désactivé <span className="text-xs font-normal">· autorisation non attribuée</span></span>;
}

export function NoAssignmentNotice() {
  return <div className="rounded-2xl border border-warning/40 bg-warning/5 p-4 text-sm text-ink"><p className="font-semibold">Aucune agence n’est attribuée à ce compte.</p><p className="mt-1 text-ink-muted">Demande au gérant d’ajouter le périmètre autorisé. Aucune donnée financière n’est chargée.</p></div>;
}

export function InvalidOfficeNotice() {
  return <div role="alert" className="rounded-2xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">Cette agence ne fait pas partie du périmètre autorisé. Aucune donnée n’est affichée pour cette sélection.</div>;
}

export function NonConnectedNotice({ text }: { text: string }) {
  return <Card><CardBody><div className="flex items-start gap-3"><CircleHelp className="mt-0.5 size-5 shrink-0 text-ink-muted" aria-hidden /><div><h2 className="font-semibold text-ink">Non connecté</h2><p className="mt-1 text-sm text-ink-muted">{text}</p></div></div></CardBody></Card>;
}

