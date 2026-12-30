"use client";

// Dialogs of a lesson of the student file: its report, its preparation, a note added after the
// signature, the choice of a schema. A refusal keeps the dialog open with everything typed.

import { useId, useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { DictationField } from "@/features/moniteur/dictation-field";
import { inputStyles } from "@/components/ui/field";
import { CompactButton, DialogFooter, ErrorNote, ModuleDialog, useRun } from "@/features/relances/ui";
import { SCHEMA_VIEWBOX, SchemaBackground } from "@/features/schemas/schema-backgrounds";
import { SchemaStrokes } from "@/features/schemas/schema-preview";
import { cn } from "@/lib/cn";
import { LESSON_LIMITS, SCHEMA_LIBRARY, type LessonSheet, type LessonSkill } from "@/lib/lesson-file";
import { REMC_COMPETENCES, SCHEMA_LIMITS } from "@/lib/pedagogy";
import type { FieldSchema, RemcCode } from "@/lib/types";
import { addNoteAction, linkSchemaAction, savePlanAction, saveReportAction } from "./lesson-actions";

const INPUT = inputStyles;
const AREA = cn(inputStyles, "h-auto! py-2");
const LABEL = "block text-[13px] font-semibold text-ink";

type SkillRow = { key: number; code: RemcCode; label: string; percent: string };
type Done = (message: string) => void;

function SkillRows({ rows, setRows, assessed }: { rows: SkillRow[]; setRows: (rows: SkillRow[]) => void; assessed: boolean }) {
  const id = useId();
  const change = (key: number, patch: Partial<SkillRow>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  return (
    <fieldset>
      <legend className={LABEL}>{assessed ? "Compétences travaillées" : "Compétence préparée"}</legend>
      {REMC_COMPETENCES.map((c) => <datalist key={c.code} id={`${id}-${c.code}`}>{c.skills.map((s) => <option key={s.id} value={s.label} />)}</datalist>)}
      <ul className="mt-1.5 space-y-1.5">
        {rows.map((r, i) => (
          <li key={r.key} className="flex items-center gap-1.5">
            <select value={r.code} onChange={(e) => change(r.key, { code: e.target.value as RemcCode })} aria-label={`Compétence ${i + 1} : groupe REMC`} className={cn(INPUT, "w-[70px]! shrink-0")}>
              {REMC_COMPETENCES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
            </select>
            <input value={r.label} onChange={(e) => change(r.key, { label: e.target.value })} list={`${id}-${r.code}`} maxLength={LESSON_LIMITS.label} placeholder="Adapter son allure" aria-label={`Compétence ${i + 1} : intitulé`} className={cn(INPUT, "min-w-0 flex-1")} />
            {assessed && <span className="flex shrink-0 items-center gap-1 text-[13px] text-ink-muted"><input type="number" min={0} max={100} step={1} inputMode="numeric" value={r.percent} onChange={(e) => change(r.key, { percent: e.target.value })} aria-label={`Compétence ${i + 1} : pourcentage`} className={cn(INPUT, "w-[68px]!")} />%</span>}
            <CompactButton aria-label={`Retirer la compétence ${i + 1}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><X className="size-4" aria-hidden /></CompactButton>
          </li>
        ))}
      </ul>
      {rows.length < LESSON_LIMITS.skills && <CompactButton className="mt-1.5" onClick={() => setRows([...rows, { key: Math.max(0, ...rows.map((r) => r.key)) + 1, code: "C1", label: "", percent: "" }])}><Plus className="size-3.5" aria-hidden />Ajouter une compétence</CompactButton>}
    </fieldset>
  );
}

const rowsOf = (skills: LessonSkill[]): SkillRow[] => (skills.length ? skills : [{ code: "C1" as const, label: "", percent: null }]).map((s, key) => ({ key, code: s.code, label: s.label, percent: s.percent === null ? "" : String(s.percent) }));
/** An untouched empty row is not a mistake. */
const filled = (rows: SkillRow[]) => rows.filter((r) => r.label.trim() || r.percent.trim());

function Area({ label, hint, dictate, ...props }: { label: string; hint?: string; /** Takes a dictated text too. */ dictate?: (value: string) => void } & React.ComponentProps<"textarea">) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>{label}{hint && <span className="ml-1 font-normal text-ink-muted">{hint}</span>}</label>
      <textarea id={id} className={cn(AREA, "mt-1.5")} {...props} />
      {dictate && <DictationField targetId={id} field="Bilan" value={String(props.value ?? "")} maxLength={props.maxLength ?? LESSON_LIMITS.comment} onChange={dictate} />}
    </div>
  );
}

function Footer({ pending, submit, onClose }: { pending: boolean; submit: string; onClose: () => void }) {
  return <DialogFooter><CompactButton onClick={onClose}>Annuler</CompactButton><CompactButton type="submit" tone="green" disabled={pending}>{pending ? "Enregistrement…" : submit}</CompactButton></DialogFooter>;
}

function Form({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  return <form className="space-y-3.5" noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}</form>;
}

export function ReportDialog({ sheet, save = saveReportAction, onClose, onDone }: { sheet: LessonSheet; save?: typeof saveReportAction; onClose: () => void; onDone: Done }) {
  const { pending, error, run } = useRun();
  const [rows, setRows] = useState(() => rowsOf(sheet.skills));
  const [comment, setComment] = useState(sheet.comment);
  const [nextGoal, setNextGoal] = useState(sheet.nextGoal);
  const skills = () => filled(rows).map((r) => ({ code: r.code, label: r.label, percent: r.percent.trim() === "" ? null : Number(r.percent) }));
  return (
    <ModuleDialog title="Bilan du moniteur" description={`${sheet.title} · modifiable jusqu’à la première signature`} onClose={onClose}>
      <Form onSubmit={() => run(() => save(sheet.id, { skills: skills(), comment, nextGoal }), () => onDone("Bilan enregistré"))}>
        <SkillRows rows={rows} setRows={setRows} assessed />
        <Area label="Commentaire pédagogique" dictate={setComment} rows={4} maxLength={LESSON_LIMITS.comment} value={comment} onChange={(e) => setComment(e.target.value)} />
        <Area label="Objectif de la prochaine leçon" hint="facultatif" rows={2} maxLength={LESSON_LIMITS.nextGoal} value={nextGoal} onChange={(e) => setNextGoal(e.target.value)} />
        <ErrorNote>{error}</ErrorNote>
        <Footer pending={pending} submit="Enregistrer le bilan" onClose={onClose} />
      </Form>
    </ModuleDialog>
  );
}

export function PlanDialog({ sheet, onClose, onDone }: { sheet: LessonSheet; onClose: () => void; onDone: Done }) {
  const { pending, error, run } = useRun();
  const [rows, setRows] = useState(() => rowsOf(sheet.skills));
  const [instruction, setInstruction] = useState(sheet.instruction);
  return (
    <ModuleDialog title="Préparer la leçon" description={sheet.title} onClose={onClose}>
      <Form onSubmit={() => run(() => savePlanAction(sheet.id, { skills: filled(rows).map(({ code, label }) => ({ code, label })), instruction }), () => onDone("Leçon préparée"))}>
        <SkillRows rows={rows} setRows={setRows} assessed={false} />
        <Area label="Consigne pédagogique" rows={3} maxLength={LESSON_LIMITS.instruction} value={instruction} onChange={(e) => setInstruction(e.target.value)} />
        <ErrorNote>{error}</ErrorNote>
        <Footer pending={pending} submit="Enregistrer" onClose={onClose} />
      </Form>
    </ModuleDialog>
  );
}

export function NoteDialog({ sheet, onClose, onDone }: { sheet: LessonSheet; onClose: () => void; onDone: Done }) {
  const { pending, error, run } = useRun();
  const [text, setText] = useState("");
  return (
    <ModuleDialog title="Ajouter un complément" description="Le bilan signé ne change pas : le complément est daté et affiché à part." onClose={onClose}>
      <Form onSubmit={() => run(() => addNoteAction(sheet.id, text), () => onDone("Complément ajouté"))}>
        <Area label="Complément" rows={4} maxLength={LESSON_LIMITS.addition} value={text} onChange={(e) => setText(e.target.value)} />
        <ErrorNote>{error}</ErrorNote>
        <Footer pending={pending} submit="Ajouter" onClose={onClose} />
      </Form>
    </ModuleDialog>
  );
}

/** « Choisir un schéma »: the templates, then the student's drawings that are on no lesson yet. */
export function SchemaDialog({ sheet, drawings, onClose, onDone }: { sheet: LessonSheet; drawings: FieldSchema[]; onClose: () => void; onDone: Done }) {
  const { pending, error, run } = useRun();
  const used = new Set(sheet.schemas.filter((s) => s.source === "bureau" && s.strokes.length === 0).map((s) => s.templateId));
  const choices = [
    ...SCHEMA_LIBRARY.map((s) => ({ key: s.id as string, label: s.label, caption: s.caption, title: s.title, templateId: s.id, strokes: [] as FieldSchema["strokes"], disabled: used.has(s.id), link: { templateId: s.id as string } as { templateId?: string; schemaId?: string } })),
    ...drawings.map((d) => ({ key: d.id, label: d.title, caption: `Dessin de ${d.author}`, title: d.title, templateId: d.templateId, strokes: d.strokes, disabled: false, link: { schemaId: d.id } as { templateId?: string; schemaId?: string } })),
  ];
  const [chosen, setChosen] = useState(() => choices.find((c) => !c.disabled));
  const [title, setTitle] = useState(chosen?.title ?? "");
  const id = useId();
  return (
    <ModuleDialog
      className="sm:max-w-[720px]!" onClose={onClose}
      title={<><span className="mb-1 block text-xs font-bold tracking-[0.1em] text-ink-muted uppercase">Bibliothèque pédagogique AUTOZEN</span>Choisir un schéma</>}
      description="Ces supports sont déjà enregistrés dans AUTOZEN. Sélectionnez simplement celui à associer à la leçon."
    >
      <Form onSubmit={() => chosen && run(() => linkSchemaAction(sheet.id, { ...chosen.link, title }), () => onDone("Schéma AUTOZEN associé à la leçon"))}>
        <fieldset>
          <legend className={LABEL}>Schémas disponibles</legend>
          <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {choices.map((c) => (
              <label key={c.key} className={cn("rounded-xl border p-2.5 transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-brand/30", c.disabled ? "cursor-not-allowed border-line opacity-60" : chosen?.key === c.key ? "cursor-pointer border-brand bg-brand-soft/60" : "cursor-pointer border-line-strong hover:bg-subtle")}>
                <input type="radio" name={id} checked={chosen?.key === c.key} disabled={c.disabled} onChange={() => { setChosen(c); setTitle(c.title); }} className="sr-only" />
                <svg viewBox={SCHEMA_VIEWBOX} aria-hidden="true" className="aspect-[8/5] w-full rounded-lg border border-line bg-subtle"><SchemaBackground templateId={c.templateId} /><SchemaStrokes strokes={c.strokes} /></svg>
                <span className="mt-2 block text-[13px] font-bold text-ink">{c.label}</span>
                <span className="block text-xs text-ink-muted">{c.disabled ? "Déjà associé à cette leçon" : c.caption}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor={`${id}-titre`} className={LABEL}>Titre visible dans le bilan</label>
          <input id={`${id}-titre`} value={title} maxLength={SCHEMA_LIMITS.titleMax} onChange={(e) => setTitle(e.target.value)} className={cn(INPUT, "mt-1.5")} />
        </div>
        <p className="rounded-lg bg-brand-soft/60 px-3 py-2 text-[13px] text-ink-muted">Le support reste dans la bibliothèque AUTOZEN : aucun fichier n’est importé ou téléchargé.</p>
        <ErrorNote>{error}</ErrorNote>
        <DialogFooter><CompactButton onClick={onClose}>Annuler</CompactButton><CompactButton type="submit" tone="green" disabled={pending || !chosen}>{pending ? "Association…" : "Associer à la leçon"}</CompactButton></DialogFooter>
      </Form>
    </ModuleDialog>
  );
}
