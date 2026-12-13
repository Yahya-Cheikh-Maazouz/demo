"use client";

import { useMemo, useState } from "react";
import { CalendarClock, Download, FileText, MessageSquareText, ReceiptText, Search, StickyNote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCurrency, formatDateShort, formatHours, formatTime } from "@/lib/format";
import { LESSON_TYPE_META } from "@/features/planning/lesson-meta";
import { staffLessonStatus } from "@/features/planning/staff/lesson-outcome";
import type { BillingDocument, Lesson, Message, Payment, RequiredDocument, StudentInternalNote } from "@/lib/types";
import { PAYMENT_METHOD_META } from "@/features/paiements/payment-meta";

type Kind = "lecons" | "finances" | "dossier" | "messages" | "notes";
type Item = { id: string; at: string; kind: Kind; title: string; detail: string; status?: string; tone?: "success" | "warning" | "danger" | "info" | "neutral" };

const FILTERS: Array<{ key: Kind | "tout"; label: string }> = [
  { key: "tout", label: "Tout" }, { key: "lecons", label: "Pédagogie" }, { key: "finances", label: "Finances" },
  { key: "dossier", label: "Dossier" }, { key: "messages", label: "Échanges" }, { key: "notes", label: "Notes équipe" },
];

function collectItems({ lessons, payments, documents, pieces, messages, notes }: {
  lessons: Lesson[]; payments: Payment[]; documents: BillingDocument[]; pieces: RequiredDocument[]; messages: Message[]; notes: StudentInternalNote[];
}): Item[] {
  const items: Item[] = [];
  for (const lesson of lessons) {
    const status = staffLessonStatus(lesson);
    const type = LESSON_TYPE_META[lesson.type];
    const detail = [type.label, lesson.instructor?.firstName && lesson.instructor?.lastName ? `${lesson.instructor.firstName} ${lesson.instructor.lastName}` : null, lesson.durationHours ? formatHours(lesson.durationHours) : null].filter(Boolean).join(" · ");
    const tone = status.tone === "brand" ? "info" : status.tone;
    items.push({ id: `lesson-${lesson.id}`, at: lesson.start, kind: "lecons", title: status.label, detail, status: lesson.report ? "Bilan enregistré" : undefined, tone });
    for (const event of lesson.history ?? []) items.push({ id: `lesson-history-${lesson.id}-${event.at}-${event.action}`, at: event.at, kind: "lecons", title: event.detail, detail: event.by, status: "Planning", tone: "neutral" });
    for (const regularization of lesson.regularizations ?? []) items.push({ id: `regularisation-${lesson.id}-${regularization.at}`, at: regularization.at, kind: "lecons", title: "Correction du solde d’heures", detail: `${formatHours(Math.abs(regularization.hours))} · ${regularization.reason} · ${regularization.by}`, status: regularization.hours < 0 ? "Débit" : "Crédit", tone: "info" });
  }
  for (const payment of payments) {
    const method = PAYMENT_METHOD_META[payment.method];
    items.push({ id: `payment-${payment.id}`, at: payment.date, kind: "finances", title: `Règlement reçu · ${formatCurrency(payment.amount)}`, detail: `${method.label}${payment.hours > 0 ? ` · ${formatHours(payment.hours)} créditées` : ""} · ${payment.invoiceNumber}`, status: "Encaissé", tone: "success" });
  }
  for (const document of documents) {
    const title = document.kind === "devis" ? "Devis" : document.kind === "facture" ? "Facture" : "Avoir";
    items.push({ id: `document-${document.id}`, at: document.issuedAt, kind: "finances", title: `${title} · ${document.number}`, detail: `${document.title} · ${formatCurrency(document.totals.totalTtc / 100)}`, status: document.status.replaceAll("_", " "), tone: document.status === "payee" || document.status === "signe" ? "success" : document.status === "a_payer" || document.status === "a_signer" ? "warning" : document.status === "refuse" || document.status === "annulee" ? "danger" : "neutral" });
  }
  for (const piece of pieces) if (piece.uploadedAt) {
    items.push({ id: `piece-${piece.id}`, at: piece.uploadedAt, kind: "dossier", title: `Pièce reçue · ${piece.label}`, detail: piece.fileName ?? "Fichier déposé dans le dossier", status: piece.status === "valide" ? "Validée" : piece.status === "refuse" ? "À remplacer" : "À contrôler", tone: piece.status === "valide" ? "success" : piece.status === "refuse" ? "danger" : "warning" });
  }
  for (const message of messages) {
    const fromSchool = message.direction === "recu";
    items.push({ id: `message-${message.id}`, at: message.sentAt, kind: "messages", title: message.subject, detail: `${fromSchool ? "Messagerie interne · école vers élève" : "Message reçu de l’élève"} · ${message.correspondent.name}`, status: fromSchool ? message.readAt ? "Lu par l’élève" : "Non lu par l’élève" : "Reçu", tone: fromSchool && !message.readAt ? "info" : "neutral" });
  }
  for (const note of notes) items.push({ id: `note-${note.id}`, at: note.createdAt, kind: "notes", title: "Note privée ajoutée", detail: `${note.author} · ${note.body}`, status: "Équipe", tone: "neutral" });
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

export function StudentTimeline(props: { lessons: Lesson[]; payments: Payment[]; documents: BillingDocument[]; pieces: RequiredDocument[]; messages: Message[]; notes: StudentInternalNote[] }) {
  const [filter, setFilter] = useState<Kind | "tout">("tout");
  const [search, setSearch] = useState("");
  const items = useMemo(() => collectItems(props), [props]);
  const visible = useMemo(() => {
    const query = search.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr-FR");
    return items.filter((item) => (filter === "tout" || item.kind === filter)
      && (!query || `${item.title} ${item.detail} ${item.status ?? ""} ${formatDateShort(item.at)}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr-FR").includes(query)));
  }, [filter, items, search]);
  const emptyIcon = filter === "finances" ? ReceiptText : filter === "dossier" ? FileText : filter === "messages" ? MessageSquareText : filter === "notes" ? StickyNote : CalendarClock;
  function exportVisible() {
    const columns = ["Date", "Catégorie", "Événement", "Détail", "Statut"];
    const rows = visible.map((item) => [item.at, item.kind, item.title, item.detail, item.status ?? ""]);
    const csvCell = (value: string) => {
      const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const csv = [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "historique-eleve.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="rounded-xl border border-line bg-surface p-3 shadow-card" aria-label="Historique chronologique de l’élève">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-base font-bold text-ink">Historique du dossier</h2><p className="text-xs text-ink-muted">Événements enregistrés dans Autozen, du plus récent au plus ancien.</p></div>
      <span className="rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-muted">{visible.length}{visible.length !== items.length ? ` / ${items.length}` : ""} événement{visible.length > 1 ? "s" : ""}</span>
    </div>
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
      <nav className="flex min-w-0 max-w-full gap-1.5 overflow-x-auto pb-0.5" aria-label="Filtrer l’historique">
        {FILTERS.map((item) => <button key={item.key} type="button" aria-pressed={filter === item.key} onClick={() => setFilter(item.key)} className={`h-8 shrink-0 rounded-full border px-3 text-xs font-semibold ${filter === item.key ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-muted hover:bg-subtle"}`}>{item.label}</button>)}
      </nav>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:flex-none">
        <label className="relative min-w-0 flex-1 sm:w-52 sm:flex-none">
          <span className="sr-only">Rechercher dans l’historique</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un événement" className="h-8 w-full rounded-lg border border-line-strong bg-surface pl-8 pr-2 text-xs text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15" />
        </label>
        <button type="button" onClick={exportVisible} disabled={visible.length === 0} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"><Download className="size-3.5" aria-hidden />Exporter</button>
      </div>
    </div>
    {visible.length === 0 ? <div className="py-5"><EmptyState icon={emptyIcon} title="Aucun événement enregistré" description="Les activités disponibles pour ce filtre apparaîtront ici." /></div> :
      <ol className="mt-2 divide-y divide-line">
        {visible.map((item) => <li key={item.id} className="flex gap-2.5 py-2.5 first:pt-2">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
            {item.kind === "lecons" ? <CalendarClock className="size-4" aria-hidden /> : item.kind === "finances" ? <ReceiptText className="size-4" aria-hidden /> : item.kind === "messages" ? <MessageSquareText className="size-4" aria-hidden /> : item.kind === "notes" ? <StickyNote className="size-4" aria-hidden /> : <FileText className="size-4" aria-hidden />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><p className="text-sm font-semibold text-ink">{item.title}</p>{item.status && <Badge tone={item.tone ?? "neutral"}>{item.status}</Badge>}</div>
            {item.detail && <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">{item.detail}</p>}
          </div>
          <time dateTime={item.at} className="shrink-0 text-right text-[10px] text-ink-subtle">{formatDateShort(item.at)}<span className="block">{formatTime(item.at)}</span></time>
        </li>)}
      </ol>}
  </section>;
}
