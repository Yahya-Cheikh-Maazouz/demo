"use client";

import Link from "next/link";
import { ChevronDown, CircleCheck } from "lucide-react";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import type { DashboardAlert, DashboardAlertKind } from "@/lib/types";
import { DialogFooter, DialogRow, DialogRowList } from "./dialog-rows";

/** Category chip of a row: a word always, the tint only helps to scan. */
const CHIP_CLASS: Record<DashboardAlertKind, string> = {
  finance: "bg-danger-soft text-danger",
  eleves: "bg-warning-soft text-warning",
  absences: "bg-warning-soft text-warning",
  pieces: "bg-warning-soft text-warning",
  soldes: "bg-warning-soft text-warning",
  vehicules: "bg-motif-administration-soft text-motif-administration",
  planning: "bg-subtle text-ink-muted",
  annulations_tardives: "bg-subtle text-ink-muted",
  examens: "bg-motif-examen-soft text-motif-examen",
  annulations_terrain: "bg-brand-soft text-brand",
  demandes_moniteurs: "bg-brand-soft text-brand",
  conflits_synchro: "bg-brand-soft text-brand",
  evaluations: "bg-info-soft text-info",
};

/** What the dialog of a row with details says, and its way further (the alert's own link). */
const DETAILS: Partial<Record<DashboardAlertKind, { description: string; srAction: string; more: (href: string) => string | null }>> = {
  finance: {
    description: "Échéances et factures dont la date de paiement est dépassée, par dossier.",
    srAction: "ouvrir le dossier",
    more: () => null,
  },
  eleves: {
    description: "Élèves inscrits depuis plus de 4 semaines, sans leçon effectuée ces 28 derniers jours ni leçon prévue.",
    srAction: "ouvrir le dossier de l'élève",
    more: () => "Liste des élèves",
  },
  pieces: {
    description: "Pièces déjà réclamées, avec un rappel à J+2 ou J+3, et toujours pas reçues. Rien n'est envoyé automatiquement.",
    srAction: "ouvrir le dossier de l'élève",
    more: () => null,
  },
  soldes: {
    description: "Heures restantes au seuil d'alerte des Réglages, ou en dessous. L'élève en est prévenu dans son espace.",
    srAction: "ouvrir le dossier de l'élève",
    more: () => "Liste des élèves",
  },
  vehicules: {
    description: "Contrôle technique à passer dans les 30 jours, ou date déjà dépassée.",
    srAction: "",
    more: () => "Voir la semaine sur le planning",
  },
  examens: {
    description: "Code obtenu, dernier examen blanc favorable ou progression REMC d'au moins 80 %, et aucun examen au planning.",
    srAction: "ouvrir le dossier de l'élève",
    more: (href) => (href.includes("vue=rdvpermis") ? "Réserver sur RdvPermis" : "Liste des élèves"),
  },
};

const hasDialog = (item: DashboardAlert) => item.details.length > 0 && DETAILS[item.kind] !== undefined;
const PREVIEW_COUNT = 3;
const ALERT_LIST_ID = "tdb-alertes-liste";

/**
 * Rows of « Alertes à traiter »: a link to the page or to the « Demandes à traiter » card it is
 * about, or — when people or vehicles are behind it — a button opening the list of them.
 */
export function AlertRows({ items }: { items: DashboardAlert[] }) {
  const [openKind, setOpenKind] = useState<DashboardAlertKind | null>(null);
  const [expanded, setExpanded] = useState(false);
  const open = items.find((item) => item.kind === openKind) ?? null;
  const meta = open ? DETAILS[open.kind] : undefined;
  const visibleItems = expanded ? items : items.slice(0, PREVIEW_COUNT);

  if (items.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-3 py-1.5 text-center">
        <span className="flex size-10 items-center justify-center rounded-full bg-success-soft text-success">
          <CircleCheck className="size-5" aria-hidden />
        </span>
        <p className="text-sm font-semibold text-ink">Rien à traiter aujourd&apos;hui.</p>
      </div>
    );
  }

  return (
    <>
      <ul id={ALERT_LIST_ID} className="mt-1 divide-y divide-line">
        {visibleItems.map((item) => {
          const content = (
            <>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center justify-center rounded-md px-1.5 py-0.5 text-xs leading-tight font-bold",
                  CHIP_CLASS[item.kind] ?? "bg-subtle text-ink-muted",
                )}
              >
                {item.chip}
              </span>
              <span className="sr-only"> : </span>
              <span className="min-w-0 flex-1 text-sm leading-tight text-ink">{item.label}</span>
            </>
          );
          const rowClass = "flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-subtle";
          return (
            <li key={item.kind}>
              {hasDialog(item) ? (
                <button type="button" aria-haspopup="dialog" className={rowClass} onClick={() => setOpenKind(item.kind)}>
                  {content}
                  <span className="sr-only">, voir le détail</span>
                </button>
              ) : item.href.startsWith("#") ? (
                // An anchor of this page (a « Demandes à traiter » card): the browser scrolls to it.
                <a href={item.href} className={rowClass}>
                  {content}
                </a>
              ) : (
                <Link href={item.href} className={rowClass}>
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {items.length > PREVIEW_COUNT && (
        <div className="flex flex-1 items-end px-3 py-2">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={ALERT_LIST_ID}
            onClick={() => setExpanded((value) => !value)}
            className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border border-line bg-subtle/45 px-3 py-2 text-left transition-colors hover:border-brand/30 hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand"
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ink">
                {expanded ? "Réduire la liste" : `${items.length - PREVIEW_COUNT} autres alertes à vérifier`}
              </span>
              <span className="block text-xs text-ink-muted">
                {expanded ? "Revenir aux priorités" : "Afficher toutes les alertes"}
              </span>
            </span>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface text-brand">
              <ChevronDown className={cn("size-4 transition-transform", expanded && "rotate-180")} aria-hidden />
            </span>
          </button>
        </div>
      )}

      <Dialog
        open={open !== null}
        onClose={() => setOpenKind(null)}
        title={open?.label ?? ""}
        description={meta?.description}
        footer={
          <DialogFooter onClose={() => setOpenKind(null)}>
            {open && meta && !open.href.startsWith("#") && meta.more(open.href) && (
              <ButtonLink href={open.href}>
                {meta.more(open.href)}
              </ButtonLink>
            )}
          </DialogFooter>
        }
      >
        {open && (
          <DialogRowList label={open.label} empty="Plus rien à signaler." count={open.details.length}>
            {open.details.map((detail) => (
              <DialogRow key={detail.id} title={detail.label} detail={detail.detail} href={detail.href} srAction={meta?.srAction || undefined} />
            ))}
          </DialogRowList>
        )}
      </Dialog>
    </>
  );
}
