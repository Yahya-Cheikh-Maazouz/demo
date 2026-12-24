"use client";

// « Leçons de conduite » of the student file: one dated line per lesson, that opens on what was
// worked, the instructor's report, the schemas and the two signatures.

import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Check, ChevronDown, Clock, Download, Pencil, Plus, X } from "lucide-react";
import { compact, CompactButton, ErrorNote, useRun } from "@/features/relances/ui";
import { SCHEMA_VIEWBOX, SchemaBackground } from "@/features/schemas/schema-backgrounds";
import { SchemaStrokes } from "@/features/schemas/schema-preview";
import { cn } from "@/lib/cn";
import { dayKey, formatDate, formatDateShort, formatDuration, formatTime } from "@/lib/format";
import { appreciationOf, type LessonSheet, type LessonSignature } from "@/lib/lesson-file";
import type { FieldSchema, RemcCode } from "@/lib/types";
import { requestSignatureAction, unlinkSchemaAction } from "./lesson-actions";
import { NoteDialog, PlanDialog, ReportDialog, SchemaDialog } from "./lesson-dialogs";
import { REMC_LOOK } from "./remc-look";

const PAGE = 12;
const TOAST_MS = 4000;
const plural = (n: number, one: string) => `${n} ${one}${n > 1 ? "s" : ""}`;
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

const Chip = ({ code, large }: { code: RemcCode; large?: boolean }) => (
  <span className={cn("inline-flex items-center justify-center rounded-md text-xs font-bold", large ? "size-[34px] shrink-0" : "h-6 w-[30px]")} style={{ color: REMC_LOOK[code].color, backgroundColor: REMC_LOOK[code].soft }}>{code}</span>
);

function Section({ number, eyebrow, title, badge, initiallyOpen, children }: { number: string; eyebrow: string; title: string; badge: string; initiallyOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initiallyOpen);
  const id = useId();
  return (
    <section className="overflow-hidden rounded-xl border border-brand/20 bg-surface shadow-[0_6px_14px_-6px_rgb(20_50_45/0.24)]">
      <h4>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-[66px] w-full items-center gap-4 px-3.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:px-6">
          <span aria-hidden className="text-[13px] font-bold text-brand">{number}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold tracking-[0.06em] text-ink-muted uppercase">{eyebrow}</span>
            <span className="block text-sm font-bold text-ink">{title}</span>
          </span>
          <span className="shrink-0 rounded-full border border-brand/25 px-2.5 py-1 text-xs font-bold text-brand">{badge}</span>
          <ChevronDown className={cn("size-4 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
        </button>
      </h4>
      <div id={id} hidden={!open} className="border-t border-line px-3.5 py-3.5">{children}</div>
    </section>
  );
}

function Skills({ sheet }: { sheet: LessonSheet }) {
  if (sheet.skills.length === 0) return <p className="text-[13px] text-ink-muted">{sheet.done ? "Aucune compétence notée pour cette leçon." : "Aucune compétence préparée."}</p>;
  return (
    <ul className={cn("grid gap-2.5", sheet.skills.length > 1 && "sm:grid-cols-2", sheet.skills.length > 2 && "xl:grid-cols-3")}>
      {sheet.skills.map((s) => (
        <li key={`${s.code}-${s.label}`} className="flex min-h-[62px] items-center gap-2.5 rounded-[10px] border border-brand/25 px-3 py-2">
          <Chip code={s.code} large />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold text-ink">{s.label}</span>
            <span className="block text-xs text-ink-muted">{!sheet.done ? "Objectif de la séance" : s.percent === null ? "Travaillée, sans note" : appreciationOf(s.percent).label}</span>
          </span>
          <span className="text-[15px] font-semibold tabular-nums" style={{ color: REMC_LOOK[s.code].color }}>{s.percent === null || !sheet.done ? "—" : `${s.percent} %`}</span>
        </li>
      ))}
    </ul>
  );
}

const Quote = ({ children }: { children: ReactNode }) => <p className="rounded-[10px] border border-brand/25 px-3.5 py-3 text-sm whitespace-pre-line text-ink-muted">{children}</p>;

function Signature({ label, who, waiting }: { label: string; who: LessonSignature | null; waiting: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span aria-hidden className={cn("flex size-6 shrink-0 items-center justify-center rounded-full", who ? "bg-success-soft text-brand" : "bg-warning-soft text-warning")}>{who ? <Check className="size-3.5" /> : <Clock className="size-3.5" />}</span>
      <p className="min-w-0 text-xs">
        <span className="block font-semibold text-ink">{label}</span>
        <span className="block text-ink-muted">{who ? `${who.name} · ${formatDateShort(who.at)} à ${formatTime(who.at)}` : waiting}</span>
      </p>
    </div>
  );
}

function SignatureStrip({ sheet, canManage, onDone }: { sheet: LessonSheet; canManage: boolean; onDone: (message: string) => void }) {
  const { pending, error, run } = useRun();
  const { instructor, student } = sheet.signatures;
  return (
    <div className="rounded-xl border border-brand/20 bg-surface px-3.5 py-3 shadow-[0_6px_14px_-6px_rgb(20_50_45/0.24)]">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <Signature label="Moniteur signataire" who={instructor} waiting="Signature attendue dans son espace" />
        <Signature label={student?.role === "Représentant légal" ? "Représentant signataire" : "Élève signataire"} who={student} waiting={sheet.requestedAt ? `Demandée le ${formatDateShort(sheet.requestedAt)} à ${formatTime(sheet.requestedAt)}` : "Pas encore signé"} />
        {sheet.publishedAt
          ? <p className="flex max-w-44 items-center gap-1.5 text-xs font-bold text-brand"><Check className="size-3.5 shrink-0" aria-hidden />Bilan et schémas publiés automatiquement</p>
          : <p className="max-w-52 text-xs text-ink-muted">Bilan et schémas publiés dès que les deux signatures sont là.</p>}
        {sheet.publishedAt
          ? <a href={`/gestion/eleves/${sheet.studentId}/lecons/${sheet.id}/bilan`} className={compact("white", false, "min-h-9 px-4")}><Download className="size-3.5" aria-hidden />Télécharger le bilan</a>
          : canManage && !student && !sheet.requestedAt && <CompactButton disabled={pending || !sheet.comment} title={sheet.comment ? undefined : "Rédigez d’abord le bilan"} onClick={() => run(() => requestSignatureAction(sheet.id), () => onDone("Demande envoyée dans l’espace de l’élève"))}>Demander la signature</CompactButton>}
      </div>
      {sheet.tabletPending && !sheet.publishedAt && <p className="mt-2 text-xs text-warning">La tablette du moniteur a encore des saisies à envoyer : une signature peut arriver à son retour.</p>}
      {sheet.underReview && <p className="mt-2 text-xs text-warning">Une saisie de tablette contredit ce dossier. <Link href="/gestion" className="font-semibold underline">Arbitrer dans « À traiter »</Link></p>}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

function Schemas({ sheet, canManage, onChoose, onDone }: { sheet: LessonSheet; canManage: boolean; onChoose: () => void; onDone: (message: string) => void }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[15px] font-bold text-ink">{sheet.done ? "Ajouter un repère visuel" : "Préparer un repère visuel"}</p>
        {canManage && <CompactButton aria-haspopup="dialog" className="min-h-10 px-4" onClick={onChoose}><Plus className="size-4" aria-hidden />Choisir dans la bibliothèque</CompactButton>}
      </div>
      {sheet.schemas.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2.5">
          {sheet.schemas.map((s) => (
            <li key={s.id} className="relative w-[172px] rounded-[10px] border border-line p-1.5">
              <svg viewBox={SCHEMA_VIEWBOX} aria-hidden="true" className="aspect-[8/5] w-full rounded-md border border-line bg-subtle"><SchemaBackground templateId={s.templateId} /><SchemaStrokes strokes={s.strokes} /></svg>
              <p className="px-1 pt-2 pb-1 text-xs font-medium text-ink">{s.title}{sheet.publishedAt && s.afterSignature && <span className="block text-ink-muted">Ajouté après la signature</span>}</p>
              {canManage && (!sheet.publishedAt || s.afterSignature) && (
                <button type="button" disabled={pending} aria-label={`Retirer « ${s.title} » de la leçon`} onClick={() => run(() => unlinkSchemaAction(sheet.id, s.id), () => onDone("Schéma retiré de la leçon : il reste dans la bibliothèque"))}
                  className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-sm hover:bg-danger-soft hover:text-danger focus-visible:outline-2 focus-visible:outline-brand max-lg:size-10"><X className="size-3.5" aria-hidden /></button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2.5 text-[13px] text-ink-muted">Bibliothèque intégrée AUTOZEN — aucun téléchargement nécessaire.</p>
      <ErrorNote>{error}</ErrorNote>
    </>
  );
}

type Dialog = "report" | "plan" | "note" | "schema";

function LessonBody({ sheet, drawings, canManage, onDone }: { sheet: LessonSheet; drawings: FieldSchema[]; canManage: boolean; onDone: (message: string) => void }) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  const done = (message: string) => { close(); onDone(message); };
  const edit = (what: Dialog, label: string) => canManage && <CompactButton small className="mt-3" aria-haspopup="dialog" onClick={() => setDialog(what)}><Pencil className="size-3" aria-hidden />{label}</CompactButton>;
  const supports = sheet.schemas.length ? plural(sheet.schemas.length, "support") : "Aucun support";
  return (
    <div className="space-y-2.5 p-3.5 max-sm:p-2">
      {sheet.done ? (
        <>
          <Section number="01" eyebrow="Progression REMC" title="Compétences travaillées pendant la séance" badge={sheet.skills.length ? plural(sheet.skills.length, "compétence") : "À noter"} initiallyOpen>
            <Skills sheet={sheet} />
            {!sheet.locked && edit("report", "Noter les compétences")}
          </Section>
          <Section number="02" eyebrow="Bilan du moniteur" title="Commentaire et objectif de la prochaine leçon" badge={sheet.comment ? "Renseigné" : "À renseigner"} initiallyOpen={!sheet.comment}>
            {sheet.comment ? <Quote>{sheet.comment}</Quote> : <p className="text-[13px] text-ink-muted">Le bilan de cette leçon n’est pas encore rédigé.</p>}
            {sheet.comment && <p className="mt-2 text-[13px] text-ink"><strong>Prochain objectif :</strong> {sheet.nextGoal || "non précisé"}{sheet.author && <span className="text-ink-muted"> · bilan de {sheet.author}</span>}</p>}
            {sheet.additions.map((a) => <p key={`${a.at}-${a.by}`} className="mt-2 rounded-lg bg-subtle px-3 py-2 text-[13px] whitespace-pre-line text-ink"><strong>Complément du {formatDateShort(a.at)}, {a.by} :</strong> {a.text}</p>)}
            {sheet.locked ? edit("note", "Ajouter un complément") : edit("report", sheet.comment ? "Modifier le bilan" : "Rédiger le bilan")}
          </Section>
          <Section number="03" eyebrow="Bibliothèque AUTOZEN" title="Schémas pédagogiques associés à la leçon" badge={supports} initiallyOpen={false}>
            <Schemas sheet={sheet} canManage={canManage} onChoose={() => setDialog("schema")} onDone={onDone} />
          </Section>
          <SignatureStrip sheet={sheet} canManage={canManage} onDone={onDone} />
        </>
      ) : (
        <>
          <Section number="01" eyebrow="Objectif REMC" title="Compétence préparée" badge="À venir" initiallyOpen>
            <Skills sheet={sheet} />
            {edit("plan", "Préparer la leçon")}
          </Section>
          <Section number="02" eyebrow="Préparation du moniteur" title="Consigne pédagogique" badge={sheet.instruction ? "Préparée" : "À préparer"} initiallyOpen={false}>
            {sheet.instruction ? <Quote>{sheet.instruction}</Quote> : <p className="text-[13px] text-ink-muted">Aucune consigne pour cette leçon.</p>}
            {edit("plan", sheet.instruction ? "Modifier la consigne" : "Écrire la consigne")}
          </Section>
          <Section number="03" eyebrow="Bibliothèque AUTOZEN" title="Schémas pédagogiques" badge={supports} initiallyOpen={false}>
            <Schemas sheet={sheet} canManage={canManage} onChoose={() => setDialog("schema")} onDone={onDone} />
          </Section>
        </>
      )}
      {dialog === "report" && <ReportDialog sheet={sheet} onClose={close} onDone={done} />}
      {dialog === "plan" && <PlanDialog sheet={sheet} onClose={close} onDone={done} />}
      {dialog === "note" && <NoteDialog sheet={sheet} onClose={close} onDone={done} />}
      {dialog === "schema" && <SchemaDialog sheet={sheet} drawings={drawings} onClose={close} onDone={done} />}
    </div>
  );
}

export function LessonAccordion({ sheets, drawings, canManage, initialOpen }: { sheets: LessonSheet[]; drawings: FieldSchema[]; canManage: boolean; initialOpen: string | null }) {
  const [open, setOpen] = useState(initialOpen);
  const [day, setDay] = useState("");
  // The lesson asked for by the address is always in the list, however old.
  const [shown, setShown] = useState(() => Math.max(PAGE, sheets.findIndex((s) => s.id === initialOpen) + 1));
  const [toast, setToast] = useState<{ text: string } | null>(null);
  const dayId = useId();
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const total = (done: boolean) => formatDuration(sheets.filter((s) => s.done === done).reduce((sum, s) => sum + s.durationHours, 0));
  const found = day ? sheets.filter((s) => dayKey(s.start) === day) : sheets;
  return (
    <section aria-labelledby="lecons-titre" className="rounded-xl border border-line bg-surface shadow-[0_6px_14px_-6px_rgb(20_50_45/0.24)]">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-t-xl border-b border-line bg-subtle px-5 py-2.5 max-sm:px-3">
        <h3 id="lecons-titre" className="text-[15px] font-bold tracking-[0.06em] text-ink-muted uppercase">Leçons de conduite</h3>
        <div className="flex flex-wrap items-center gap-3 text-[13px] font-semibold text-ink-muted">
          <label htmlFor={dayId} className="flex items-center gap-1.5 font-medium">Leçon du
            <input id={dayId} type="date" value={day} onChange={(e) => { setDay(e.target.value); const only = sheets.filter((s) => dayKey(s.start) === e.target.value); if (only.length === 1) setOpen(only[0].id); }} className="h-7 rounded-md border border-line-strong bg-surface px-1.5 text-[13px] text-ink focus-visible:outline-2 focus-visible:outline-brand max-lg:h-10" />
          </label>
          {day && <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setDay("")}>Toutes les dates</button>}
          <span>{total(true)} réalisées · {total(false)} planifiées</span>
        </div>
      </div>
      <div className="space-y-3 p-3 max-sm:p-2">
        {found.length === 0 && <p className="px-2 py-3 text-sm text-ink-muted">{day ? `Aucune leçon de conduite le ${formatDate(`${day}T12:00:00.000Z`)}.` : "Aucune leçon de conduite pour le moment."}</p>}
        {found.slice(0, day ? undefined : shown).map((s) => {
          const isOpen = open === s.id;
          const [, month, date] = dayKey(s.start).split("-");
          return (
            <article key={s.id} id={`lecon-${s.id}`} className={cn("scroll-mt-60 overflow-hidden rounded-[10px] border", isOpen ? "border-brand shadow-[0_6px_14px_-6px_rgb(20_50_45/0.35)]" : "border-brand/25 shadow-[0_6px_14px_-6px_rgb(20_50_45/0.24)]")}>
              <h4>
                <button
                  type="button" aria-expanded={isOpen} aria-controls={`contenu-${s.id}`} onClick={() => setOpen(isOpen ? null : s.id)}
                  className={cn("grid min-h-[70px] w-full grid-cols-[44px_minmax(0,1fr)_30px] items-center gap-x-4 gap-y-1.5 border-l-[5px] py-2.5 pr-2.5 pl-3.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand md:grid-cols-[44px_minmax(0,1fr)_96px_116px_100px_30px]", isOpen ? "border-l-brand bg-[#e4f3ee]" : "border-l-transparent hover:bg-subtle/60")}
                >
                  <span className="flex h-[47px] w-11 flex-col items-center justify-center rounded-lg border border-ink-subtle/70 bg-surface leading-tight text-ink"><strong className="text-lg leading-5 tabular-nums">{date}</strong><span className="text-xs uppercase">{MONTHS[Number(month) - 1]}</span></span>
                  <span className="min-w-0"><span className="block text-sm font-bold text-ink">{s.title}</span><span className="mt-0.5 block text-[13px] text-ink-muted">{s.instructor}{s.vehicle && ` · ${s.vehicle}`}</span></span>
                  <span className="text-[13px] font-medium text-ink tabular-nums max-md:order-1 max-md:col-start-2">{formatTime(s.start)} – {formatTime(s.end)}</span>
                  <span className="flex flex-wrap gap-1 max-md:order-1 max-md:col-start-2">{[...new Set(s.skills.map((x) => x.code))].map((code) => <Chip key={code} code={code} />)}</span>
                  <span className={cn("rounded-md px-2 py-1 text-center text-[13px] font-semibold max-md:order-1 max-md:col-start-2 max-md:justify-self-start", s.done ? "bg-success-soft text-brand" : "bg-info-soft text-[#3056b8]")}>{s.statusLabel}</span>
                  <span aria-hidden className={cn("flex size-[30px] items-center justify-center rounded-lg border max-md:col-start-3 max-md:row-start-1", isOpen ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface text-brand")}><ChevronDown className={cn("size-4", isOpen && "rotate-180")} strokeWidth={2.5} /></span>
                </button>
              </h4>
              <div id={`contenu-${s.id}`}>{isOpen && <LessonBody sheet={s} drawings={drawings} canManage={canManage} onDone={(text) => setToast({ text })} />}</div>
            </article>
          );
        })}
        {!day && sheets.length > shown && <CompactButton className="w-full" onClick={() => setShown(sheets.length)}>Afficher les {sheets.length - shown} autres leçons</CompactButton>}
      </div>
      <p role="status" className={cn("fixed right-6 bottom-6 z-50 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white shadow-lg", !toast && "sr-only")}>{toast?.text}</p>
    </section>
  );
}
