"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  CalendarCheck,
  CircleAlert,
  CircleCheck,
  CircleX,
  Flag,
  Landmark,
  ReceiptText,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDate, formatDuration, formatMonthYear, formatPercent } from "@/lib/format";
import type {
  DashboardFirstAttempt,
  DashboardKpis,
  DashboardMonthInvoice,
  DashboardOverdueInvoice,
  DashboardPendingCollection,
} from "@/lib/types";
import { SURFACE } from "./card-header";
import { countOf, KPI_GRID } from "./labels";

type Lists = {
  monthInvoices: DashboardMonthInvoice[] | null;
  firstAttempts: DashboardFirstAttempt[] | null;
  pendingCollections: DashboardPendingCollection[] | null;
  overdueInvoices: DashboardOverdueInvoice[] | null;
};

/** Pages the person may open (the rows link to them only then). */
type LinkRights = { documents: boolean; students: boolean; planning: boolean };

type DialogKind = "month" | "attempts" | "pending" | "overdue";

/** The dashboard anchor of « Factures échues » (the « Finance » row of « Alertes à traiter », D8). */
const OVERDUE_ANCHOR = "factures-echues";

const DOCUMENTS_HREF = "/gestion/administratif/devis-factures";

const money = (amount: number) => formatCurrency(amount, { round: true });

function allowed(href: string, rights: LinkRights): boolean {
  if (href.startsWith("/gestion/administratif")) return rights.documents;
  if (href.startsWith("/gestion/eleves")) return rights.students;
  if (href.startsWith("/gestion/planning")) return rights.planning;
  return true;
}

/** The row's main text, a link when the person may open the page. */
function MaybeLink({ href, rights, children, srSuffix }: { href: string; rights: LinkRights; children: ReactNode; srSuffix?: string }) {
  if (!allowed(href, rights)) return <span className="font-semibold text-ink">{children}</span>;
  return (
    <Link href={href} className="font-semibold text-ink underline-offset-2 hover:text-brand hover:underline">
      {children}
      {srSuffix && <span className="sr-only"> {srSuffix}</span>}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Tiles

type TileContent = {
  icon: LucideIcon;
  label: string;
  /** The figure as shown (« 1 730 € », « 50 % », « — »). */
  value: string;
  /** What a screen reader says instead of a « — ». */
  srValue?: string;
  sub: string;
  /** Red figure (an amount left to collect): the sub-label says it in words too. */
  alarming?: boolean;
  /** Thin bar under the figure (Remplissage), decorative. */
  meter?: number | null;
};

const TILE =
  `${SURFACE} group flex h-full min-w-0 flex-col border-l-[3px] px-3 py-2 text-left transition-[background-color,border-color,transform] duration-150 ease-out hover:border-brand/40 hover:bg-brand-soft/30 active:scale-[0.98]`;

/** Status edge: danger when the figure calls for action (the sub-label says it too), brand otherwise. */
const accentOf = ({ alarming }: TileContent) => (alarming ? "border-l-danger" : "border-l-brand");

function TileBody({ icon: Icon, label, value, srValue, sub, alarming, meter }: TileContent) {
  return (
    <>
      {/* Two reserved lines on the 6-column row keep every figure on the same baseline. */}
      <span className="flex min-w-0 items-start gap-1.5 text-xs leading-5 font-semibold text-ink-muted xl:min-h-10">
        <span aria-hidden className={cn("flex size-5 shrink-0 items-center justify-center rounded-md", alarming ? "bg-danger-soft text-danger" : "bg-brand-soft text-brand")}>
          <Icon className="size-3" strokeWidth={2.5} />
        </span>
        <span className="line-clamp-2">{label}</span>
      </span>
      <span className="sr-only"> : </span>
      <span
        aria-hidden={srValue ? true : undefined}
        className={cn("mt-0.5 text-2xl leading-7 font-extrabold tracking-[-0.02em] whitespace-nowrap tabular-nums", alarming ? "text-danger" : "text-ink")}
      >
        {value}
      </span>
      {srValue && <span className="sr-only">{srValue}</span>}
      {meter !== undefined && (
        <span aria-hidden className="mt-0.5 block h-1 rounded-full bg-line">
          <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Math.max(0, meter ?? 0))}%` }} />
        </span>
      )}
      <span className="sr-only">, </span>
      <span className="mt-auto line-clamp-2 pt-0.5 text-xs leading-tight font-medium text-ink-muted">{sub}</span>
    </>
  );
}

function TileButton({ content, onOpen, id }: { content: TileContent; onOpen: () => void; id?: string }) {
  return (
    <li className="min-w-0">
      <button type="button" id={id} aria-haspopup="dialog" onClick={onOpen} className={cn(TILE, accentOf(content), "w-full scroll-mt-24")}>
        <TileBody {...content} />
      </button>
    </li>
  );
}

function TileLink({ content, href }: { content: TileContent; href: string }) {
  return (
    <li className="min-w-0">
      <Link href={href} className={cn(TILE, accentOf(content))}>
        <TileBody {...content} />
      </Link>
    </li>
  );
}

/**
 * The KPI tiles and their dialogs (D5). Each tile is one button (dialog) or link (planning week,
 * students list) whose accessible name holds the label, the figure and the sub-label.
 * « Factures échues » also opens from the dashboard anchor `#factures-echues` (the alerts card).
 */
export function KpiGrid({ kpis, lists, weekHref, rights }: { kpis: DashboardKpis; lists: Lists; weekHref: string; rights: LinkRights }) {
  const [open, setOpen] = useState<DialogKind | null>(null);
  const close = () => setOpen(null);
  const canOpenOverdue = kpis.overdue !== null && lists.overdueInvoices !== null;

  // « Alertes à traiter » → Finance links to #factures-echues: open the dialog instead of jumping.
  useEffect(() => {
    if (!canOpenOverdue) return;
    const isAnchor = (href: string | null) => href === `#${OVERDUE_ANCHOR}` || href === `/gestion#${OVERDUE_ANCHOR}`;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || !isAnchor(link.getAttribute("href"))) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen("overdue");
    };
    const fromHash = () => {
      if (window.location.hash !== `#${OVERDUE_ANCHOR}`) return;
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
      setOpen("overdue");
    };
    fromHash();
    document.addEventListener("click", onClick, true);
    window.addEventListener("hashchange", fromHash);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("hashchange", fromHash);
    };
  }, [canOpenOverdue]);

  const { revenueMonth, firstAttempt, planningFill, pendingCollections, activeStudents, overdue } = kpis;
  const month = formatMonthYear(kpis.now).toLowerCase();

  return (
    <section aria-labelledby="indicateurs-titre">
      <h2 id="indicateurs-titre" className="sr-only">
        Indicateurs
      </h2>
      <ul className={KPI_GRID}>
        {revenueMonth && lists.monthInvoices && (
          <TileButton
            onOpen={() => setOpen("month")}
            content={{
              icon: Landmark,
              label: "Chiffre d'affaires du mois",
              value: money(revenueMonth.amount),
              sub: `${countOf(revenueMonth.invoices, "facture émise", "factures émises")} ce mois-ci`,
            }}
          />
        )}
        {firstAttempt && lists.firstAttempts && (
          <TileButton
            onOpen={() => setOpen("attempts")}
            content={{
              icon: Flag,
              label: "Réussite au premier passage",
              value: firstAttempt.rate === null ? "—" : formatPercent(firstAttempt.rate),
              srValue: firstAttempt.rate === null ? "non calculable" : undefined,
              sub:
                firstAttempt.total === 0
                  ? "Aucun premier passage renseigné"
                  : `${firstAttempt.passed} admis sur ${countOf(firstAttempt.total, "premier passage", "premiers passages")}`,
            }}
          />
        )}
        {planningFill && (
          <TileLink
            href={weekHref}
            content={{
              icon: CalendarCheck,
              label: "Remplissage du planning",
              value: planningFill.percent === null ? "—" : formatPercent(planningFill.percent),
              srValue: planningFill.percent === null ? "non calculable" : undefined,
              meter: planningFill.percent,
              sub:
                planningFill.availableHours === 0
                  ? "Aucune disponibilité cette semaine"
                  : `${formatDuration(planningFill.freeHours)} ${planningFill.freeHours > 1 ? "libres" : "libre"} cette semaine`,
            }}
          />
        )}
        {pendingCollections && lists.pendingCollections && (
          <TileButton
            onOpen={() => setOpen("pending")}
            content={{
              icon: ReceiptText,
              label: "Encaissements en attente",
              value: money(pendingCollections.amount),
              alarming: pendingCollections.amount > 0,
              sub: `${countOf(pendingCollections.files, "dossier", "dossiers")} à régulariser`,
            }}
          />
        )}
        {activeStudents && (
          <TileLink
            href="/gestion/eleves"
            content={{
              icon: Users,
              label: "Élèves actifs",
              value: String(activeStudents.count),
              sub: `${countOf(activeStudents.newThisMonth, "inscription", "inscriptions")} ce mois-ci`,
            }}
          />
        )}
        {overdue && lists.overdueInvoices && (
          <TileButton
            id={OVERDUE_ANCHOR}
            onOpen={() => setOpen("overdue")}
            content={{
              icon: CircleAlert,
              label: "Impayés",
              value: money(overdue.amount),
              alarming: overdue.amount > 0,
              sub: `${countOf(overdue.invoices, "facture", "factures")} en retard`,
            }}
          />
        )}
      </ul>

      {revenueMonth && lists.monthInvoices && (
        <MonthInvoicesDialog
          open={open === "month"}
          onClose={close}
          month={month}
          total={revenueMonth.amount}
          rows={lists.monthInvoices}
          rights={rights}
        />
      )}
      {firstAttempt && lists.firstAttempts && (
        <FirstAttemptsDialog open={open === "attempts"} onClose={close} month={month} summary={firstAttempt} rows={lists.firstAttempts} rights={rights} />
      )}
      {pendingCollections && lists.pendingCollections && (
        <PendingCollectionsDialog open={open === "pending"} onClose={close} total={pendingCollections} rows={lists.pendingCollections} rights={rights} />
      )}
      {overdue && lists.overdueInvoices && (
        <OverdueInvoicesDialog open={open === "overdue"} onClose={close} total={overdue} rows={lists.overdueInvoices} rights={rights} />
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Dialogs

function CloseFooter({ onClose, link }: { onClose: () => void; link?: { href: string; label: string } | null }) {
  return (
    <>
      <Button variant="secondary" onClick={onClose}>
        Fermer
      </Button>
      {link && (
        <ButtonLink href={link.href} variant="primary">
          {link.label}
        </ButtonLink>
      )}
    </>
  );
}

function RowList({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line rounded-2xl border border-line">{children}</ul>;
}

function Row({ main, meta, aside }: { main: ReactNode; meta: ReactNode; aside: ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">{main}</div>
        <div className="mt-0.5 text-sm text-ink-muted">{meta}</div>
      </div>
      <div className="shrink-0 text-right">{aside}</div>
    </li>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">{children}</p>;
}

function MonthInvoicesDialog({
  open,
  onClose,
  month,
  total,
  rows,
  rights,
}: {
  open: boolean;
  onClose: () => void;
  month: string;
  total: number;
  rows: DashboardMonthInvoice[];
  rights: LinkRights;
}) {
  const invoices = rows.filter((r) => r.kind === "facture").length;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Factures émises ce mois-ci"
      description={`${month.charAt(0).toUpperCase()}${month.slice(1)} · ${money(total)} TTC, ${countOf(invoices, "facture", "factures")}. Les avoirs du mois sont déduits.`}
      footer={<CloseFooter onClose={onClose} link={rights.documents ? { href: DOCUMENTS_HREF, label: "Devis et factures" } : null} />}
    >
      {rows.length === 0 ? (
        <Empty>Aucune facture émise ce mois-ci.</Empty>
      ) : (
        <RowList>
          {rows.map((row) => (
            <Row
              key={row.id}
              main={
                <>
                  <MaybeLink href={row.href} rights={rights} srSuffix="(ouvrir le document)">
                    {row.number}
                  </MaybeLink>
                  {row.kind === "avoir" && <Badge tone="info">Avoir</Badge>}
                  {row.cancelled && <Badge tone="neutral">Annulée par avoir</Badge>}
                </>
              }
              meta={
                <>
                  {row.client} · émise le <time dateTime={row.issuedAt}>{formatDate(row.issuedAt)}</time>
                </>
              }
              aside={<span className={cn("font-bold tabular-nums", row.totalTtc < 0 ? "text-ink-muted" : "text-ink")}>{formatCurrency(row.totalTtc)}</span>}
            />
          ))}
        </RowList>
      )}
    </Dialog>
  );
}

function FirstAttemptsDialog({
  open,
  onClose,
  month,
  summary,
  rows,
  rights,
}: {
  open: boolean;
  onClose: () => void;
  month: string;
  summary: NonNullable<DashboardKpis["firstAttempt"]>;
  rows: DashboardFirstAttempt[];
  rights: LinkRights;
}) {
  const description =
    summary.total === 0
      ? `Aucun premier passage renseigné en ${month}.`
      : `${month.charAt(0).toUpperCase()}${month.slice(1)} · ${summary.passed} admis sur ${countOf(summary.total, "premier passage", "premiers passages")}${summary.rate === null ? "" : ` (${formatPercent(summary.rate)})`}.`;
  return (
    <Dialog open={open} onClose={onClose} title="Réussite au premier passage" description={description} footer={<CloseFooter onClose={onClose} />}>
      {rows.length === 0 ? (
        <Empty>Le résultat d&apos;un examen se saisit depuis sa fiche sur le planning, une fois l&apos;examen passé.</Empty>
      ) : (
        <RowList>
          {rows.map((row) => {
            const passed = row.result === "admis";
            return (
              <Row
                key={`${row.studentId}-${row.date}`}
                main={
                  <MaybeLink href={row.href} rights={rights} srSuffix={row.href.startsWith("/gestion/planning") ? "(voir l'examen sur le planning)" : "(ouvrir la fiche élève)"}>
                    {row.studentName}
                  </MaybeLink>
                }
                meta={
                  <>
                    Examen pratique du <time dateTime={row.date}>{formatDate(row.date)}</time>
                  </>
                }
                aside={
                  <Badge tone={passed ? "success" : "danger"} icon={passed ? CircleCheck : CircleX}>
                    {passed ? "Admis" : "Ajourné"}
                  </Badge>
                }
              />
            );
          })}
        </RowList>
      )}
    </Dialog>
  );
}

function PendingCollectionsDialog({
  open,
  onClose,
  total,
  rows,
  rights,
}: {
  open: boolean;
  onClose: () => void;
  total: NonNullable<DashboardKpis["pendingCollections"]>;
  rows: DashboardPendingCollection[];
  rights: LinkRights;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Encaissements en attente"
      description={`${money(total.amount)} restent à encaisser sur ${countOf(total.files, "dossier", "dossiers")} : échéances non réglées et factures à payer.`}
      footer={<CloseFooter onClose={onClose} link={rights.documents ? { href: DOCUMENTS_HREF, label: "Devis et factures" } : null} />}
    >
      {rows.length === 0 ? (
        <Empty>Rien à encaisser : tous les dossiers sont à jour.</Empty>
      ) : (
        <RowList>
          {rows.map((row) => (
            <Row
              key={row.key}
              main={
                <MaybeLink href={row.href} rights={rights} srSuffix={row.studentId ? "(ouvrir la fiche élève)" : "(ouvrir la facture)"}>
                  {row.label}
                </MaybeLink>
              }
              meta={
                <>
                  <span className="block">
                    Facturé {money(row.invoiced)} · payé {money(row.paid)}
                  </span>
                  {row.overdue > 0 && <span className="block font-semibold text-danger">Dont {money(row.overdue)} en retard</span>}
                  {row.nextDueAt && (
                    <span className="block">
                      Prochaine échéance le <time dateTime={row.nextDueAt}>{formatDate(row.nextDueAt)}</time>
                    </span>
                  )}
                </>
              }
              aside={
                <>
                  <span className="block font-bold text-ink tabular-nums">{money(row.left)}</span>
                  <span className="block text-xs text-ink-muted">reste à payer</span>
                </>
              }
            />
          ))}
        </RowList>
      )}
    </Dialog>
  );
}

function OverdueInvoicesDialog({
  open,
  onClose,
  total,
  rows,
  rights,
}: {
  open: boolean;
  onClose: () => void;
  total: NonNullable<DashboardKpis["overdue"]>;
  rows: DashboardOverdueInvoice[];
  rights: LinkRights;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Factures échues"
      description={
        rows.length === 0
          ? "Les échéances et factures dont la date de paiement est dépassée."
          : `${money(total.amount)} restent dus sur ${countOf(total.invoices, "facture ou échéance", "factures ou échéances")} en retard, paiements partiels déduits.`
      }
      footer={<CloseFooter onClose={onClose} />}
    >
      {rows.length === 0 ? (
        <Empty>Aucune facture en retard.</Empty>
      ) : (
        <RowList>
          {rows.map((row) => (
            <Row
              key={row.key}
              main={
                <MaybeLink href={row.href} rights={rights} srSuffix={row.href.startsWith("/gestion/eleves") ? "(ouvrir la fiche élève)" : "(ouvrir la facture)"}>
                  {row.client}
                </MaybeLink>
              }
              meta={
                <>
                  <span className="block">{row.reference}</span>
                  <span className="block">
                    Échue le <time dateTime={row.dueAt}>{formatDate(row.dueAt)}</time> ·{" "}
                    <span className="font-semibold text-danger">{countOf(row.daysLate, "jour", "jours")} de retard</span>
                  </span>
                </>
              }
              aside={
                <>
                  <span className="block font-bold text-danger tabular-nums">{money(row.left)}</span>
                  <span className="block text-xs text-ink-muted">reste dû</span>
                </>
              }
            />
          ))}
        </RowList>
      )}
    </Dialog>
  );
}
