"use client";

// « Historique » of the student file: the events built by student-history.ts, by month.

import Link from "next/link";
import { useState } from "react";
import { Download, Search } from "lucide-react";
import { CompactButton, Tag } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { toCsv } from "@/lib/csv";
import { dayKey, formatDate, formatDateShort, formatMonthYear, formatTime } from "@/lib/format";
import { RequestAnswer } from "./piece-request-panel";
import { HISTORY_FILTERS, type HistoryEvent, type HistoryKind } from "./student-history";

const KINDS: Record<HistoryKind, { label: string; pill: string; dot: string }> = {
  lecons: { label: "Leçon & Bilan", pill: "bg-success-soft text-brand", dot: "bg-success" },
  examens: { label: "Examen", pill: "bg-warning-soft text-warning", dot: "bg-warning" },
  dossier: { label: "Dossier & Admin", pill: "bg-info-soft text-[#3d5a80]", dot: "bg-info" },
  finances: { label: "Finances", pill: "bg-danger-soft text-danger", dot: "bg-danger" },
  messages: { label: "Message & Rappel", pill: "bg-[#f1ebfa] text-[#6b46a8]", dot: "bg-[#8b63c9]" },
};
/** More than that and the older ones wait for a click. */
const PAGE = 40;
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr-FR");

export function StudentTimeline({ events, name, contact, initialFilter = "tous" }: { events: HistoryEvent[]; name: string; contact: { last: string | null; next: string | null }; initialFilter?: HistoryKind | "tous" }) {
  const [filter, setFilter] = useState<HistoryKind | "tous">(initialFilter);
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);
  const query = plain(search.trim());
  const found = query ? events.filter((e) => plain(`${e.title} ${e.detail} ${e.status ?? ""} ${e.body ?? ""} ${formatDate(e.at)}`).includes(query)) : events;
  const visible = filter === "tous" ? found : found.filter((e) => e.kind === filter);
  const months = Map.groupBy(visible.slice(0, shown), (e) => dayKey(e.at).slice(0, 7));

  const exportVisible = () => {
    const rows = visible.map((e) => [formatDate(e.at), formatTime(e.at), KINDS[e.kind].label, e.title, e.detail, e.status ?? "", e.body ?? ""]);
    const url = URL.createObjectURL(new Blob([toCsv([["Date", "Heure", "Catégorie", "Événement", "Auteur et canal", "État", "Détail"], ...rows])], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `historique-${plain(name).replace(/[^a-z]+/g, "-")}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section aria-labelledby="historique-titre" className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <dl className="grid divide-line bg-subtle/60 sm:grid-cols-3 sm:divide-x">
        {([["Dernier contact", contact.last ?? "Aucun"], ["Prochaine action", contact.next ?? "À définir"], ["Canal préféré", "E-mail + notification"]] as const).map(([label, value]) => (
          <div key={label} className="px-3.5 py-1.5"><dt className="text-xs font-semibold tracking-wide text-ink-muted uppercase">{label}</dt><dd className="text-sm font-semibold text-ink first-letter:uppercase">{value}</dd></div>
        ))}
      </dl>
      <div className="px-3.5 py-4 max-sm:px-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="historique-titre" className="text-lg! font-bold text-ink">Historique de {name}</h2>
          <p className="mt-0.5 text-sm text-ink-muted">Journal des leçons, examens, documents, paiements et rappels</p>
        </div>
        <div className="flex min-w-0 items-center gap-2 max-sm:w-full">
          <label className="relative min-w-0 flex-1 sm:w-64">
            <span className="sr-only">Rechercher un événement</span>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
            <input
              type="search" value={search} onChange={(e) => { setSearch(e.target.value); setShown(PAGE); }} placeholder="Rechercher un événement…"
              className="h-(--input-height) w-full rounded-lg border border-line-strong bg-surface pr-2 pl-8 text-[13px] text-ink placeholder:text-ink-subtle focus:border-brand focus:ring-2 focus:ring-brand/15 focus:outline-none max-sm:text-base"
            />
          </label>
          <CompactButton onClick={exportVisible} disabled={visible.length === 0}><Download className="size-4" aria-hidden />Exporter</CompactButton>
        </div>
      </div>

      <div role="group" aria-label="Filtrer l’historique" className="mt-4 flex flex-wrap gap-2">
        {HISTORY_FILTERS.map(({ key, label }) => (
          <button
            key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setShown(PAGE); }}
            className={cn(
              "az-btn border focus-visible:ring-3 focus-visible:ring-brand/30 focus-visible:outline-none",
              filter === key ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface text-ink hover:bg-subtle",
            )}
          >
            {label} ({key === "tous" ? found.length : found.filter((e) => e.kind === key).length})
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-ink-muted" role="status">{visible.length} événement{visible.length > 1 ? "s" : ""}</p>

      {visible.length === 0 && (
        <p className="mt-2 rounded-lg border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-muted">
          {events.length === 0 ? "Aucun événement dans ce dossier." : "Aucun événement ne correspond à cette recherche."}
        </p>
      )}
      {visible.length > 0 && <div className="mt-3 space-y-4 rounded-xl border border-line bg-subtle/40 px-6 py-5 max-sm:px-2.5 max-sm:py-3">
      {[...months].map(([month, items]) => (
        <section key={month}>
          <h3 className="text-base! font-bold text-ink first-letter:uppercase">{formatMonthYear(items[0].at)}</h3>
          <ol className="mt-3 ml-1.5 space-y-2.5 border-l border-line-strong">
            {items.map((e) => (
              <li key={e.id} className="relative pl-[17px]">
                <span className={cn("absolute top-1/2 -left-[6px] size-[11px] -translate-y-1/2 rounded-full", KINDS[e.kind].dot)} aria-hidden />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-surface px-3 py-2 has-[details[open]]:items-start">
                  <time dateTime={e.at} className="w-24 shrink-0 text-xs text-ink"><strong className="block text-sm font-bold">{formatDateShort(e.at)}</strong>à {formatTime(e.at)}</time>
                  <span className="w-[132px] shrink-0 max-sm:w-auto"><span className={cn("rounded-lg px-2 py-1 text-[13px] font-medium", KINDS[e.kind].pill)}>{KINDS[e.kind].label}</span></span>
                  <div className="min-w-0 flex-1 max-sm:order-last max-sm:basis-full">
                    <p className="text-sm font-semibold text-ink">{e.href ? <Link href={e.href} className="hover:text-brand hover:underline">{e.title}</Link> : e.title}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">{e.detail}</p>
                    {e.body && (
                      <details className="mt-0.5 text-[13px]">
                        <summary className="w-fit cursor-pointer font-semibold text-brand max-lg:py-2">Voir le détail</summary>
                        <p className="mt-1 rounded-lg bg-subtle px-3 py-2 break-words whitespace-pre-wrap text-ink">{e.body}</p>
                      </details>
                    )}
                    {e.confirm && (
                      <div className="mt-1.5">
                        <p className="mb-1 text-[13px] font-semibold text-ink">Le message est-il parti ?</p>
                        <RequestAnswer {...e.confirm} />
                      </div>
                    )}
                  </div>
                  {e.status && <Tag tone={e.tone} className="max-w-[45%]! rounded-lg! px-2! py-0.5!">{e.status}</Tag>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
      </div>}
      {visible.length > shown && (
        <CompactButton className="mt-3 w-full" onClick={() => setShown(shown + PAGE)}>Voir {Math.min(PAGE, visible.length - shown)} événements plus anciens</CompactButton>
      )}
      </div>
    </section>
  );
}
