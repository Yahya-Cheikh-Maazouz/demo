"use client";

// The seven sections of the quote editor. Each one reads and writes the same draft; the amounts, the
// schedule and what is left to settle come from `reading` (lib/quote-rules, the rules of the server).

import { ArrowRight, CalendarPlus, ChevronRight, CircleCheck, ClipboardCheck, ExternalLink, FileDown, FilePen, FileText, Plus, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink, buttonStyles } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { centsToInput, computeLines, formatVatRate, parseEuros, parseQuantity, QUOTE_LICENCE_LABELS, QUOTE_VALIDITY_MIN_DAYS, toEuros, VAT_RATES } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import {
  CONTRACT_PAYMENT_METHOD_LABELS,
  CONTRACT_PAYMENT_METHODS,
  CONTRACT_SPLITS,
  EVALUATION_SUPPORT_LABELS,
  EVALUATION_SUPPORTS,
  SPLIT_LABELS,
} from "@/lib/contract-rules";
import { formatCurrency, formatDateShort, formatHours } from "@/lib/format";
import { EVALUATOR_ROLE_LABELS } from "@/lib/paper-evaluation";
import {
  catalogueOf,
  categoryOf,
  customisedLines,
  drivingDetail,
  evaluatedClients,
  studentsToEvaluate,
  evaluationDraft,
  formulaFits,
  freeLine,
  hasQualiopi,
  isMinorDraft,
  lineFieldId,
  matchingFormulas,
  minimumHoursOf,
  needsCompanion,
  NO_COMPANY,
  QUOTE_CATEGORY_LABELS,
  QUOTE_CHECK_GROUPS,
  QUOTE_FUNDING_LABELS,
  QUOTE_SIGNER_LABELS,
  quoteSignersOf,
  trainingLabel,
  withClient,
  withFormula,
  withHours,
  withOption,
  withTotal,
  type QuoteCheck,
  type QuoteReading,
} from "@/lib/quote-rules";
import { PAPER_EVALUATION_KEY, PAPER_EVALUATION_LABEL, studentFileHref } from "@/lib/student-dossier";
import { FileActions } from "@/features/eleves/file-actions";
import { PaperEvaluationForm } from "@/features/eleves/paper-evaluation-form";
import { evaluationForQuoteHref } from "@/features/evaluation/staff/meta";
import { pauseAction, situationAction } from "@/features/relances/actions";
import { useRun } from "@/features/relances/ui";
import type { BillingClientChoice, BillingFormOptions, CatalogueFormula, QuoteDraft, QuoteDraftLine, QuoteLineCategory, QuoteStudentFile } from "@/lib/types";
import { ClientPicker } from "../client-picker";
import { STATUS_META, staffDocumentHref } from "./meta";

export type SectionProps = {
  draft: QuoteDraft;
  setDraft: (next: QuoteDraft) => void;
  reading: QuoteReading;
  options: BillingFormOptions;
  /** Message under a control, once the person asked to create the quote. */
  errorOf: (fieldId: string) => string | undefined;
  /** What just changed besides what was typed. */
  say: (message: string) => void;
  /** Another training or evaluation: the formula follows. `savedFor`: the student whose file already holds it. */
  setTraining: (patch: Partial<QuoteDraft>, savedFor?: string) => void;
  /** Saved in the student's file from here, without reading the page again. */
  onFile: (patch: Partial<QuoteStudentFile>) => void;
};

const euros = (cents: number) => formatCurrency(toEuros(cents));
const day = (value: string) => formatDateShort(`${value}T12:00:00Z`);
const choiceStyles =
  "flex min-h-(--button-height) cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm font-semibold text-ink has-checked:border-brand has-checked:bg-brand-soft has-disabled:cursor-not-allowed has-disabled:opacity-60";
const boxStyles = "size-4 shrink-0 accent-brand";

export const chosenClient = ({ draft, options }: Pick<SectionProps, "draft" | "options">): BillingClientChoice | null =>
  options.clients.find((c) => c.kind === draft.clientKind && c.id === draft.clientRef) ?? null;

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-ink-muted">{children}</p>;
}

/** Open at first when something in it is missing; then it stays as the person leaves it. */
function Fold({ open: initially = false, summary, children }: { open?: boolean; summary: ReactNode; children: ReactNode }) {
  const [open] = useState(initially);
  return (
    <details open={open} className="group rounded-xl border border-line">
      <summary className="flex min-h-(--button-height) cursor-pointer list-none items-center gap-2 px-3 py-1.5 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 text-ink-subtle transition-transform group-open:rotate-90" aria-hidden />
        <span className="min-w-0 flex-1">{summary}</span>
      </summary>
      <div className="space-y-2.5 border-t border-line p-3">{children}</div>
    </details>
  );
}

function Rows({ rows }: { rows: Array<[string, ReactNode] | false | null | undefined> }) {
  return (
    <dl className="grid gap-x-3 gap-y-1.5 text-sm wrap-anywhere @[18rem]:grid-cols-2">
      {rows.map(
        (row) =>
          row && (
            <div key={row[0]} className="min-w-0">
              <dt className="text-xs text-ink-muted">{row[0]}</dt>
              <dd className="font-semibold break-words text-ink">{row[1]}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

// ---------------------------------------------------------------------------
// 3. Formule et volume: opened by the evaluation, which decides the hours

export function FormulaSection(props: SectionProps) {
  const { draft, setDraft, reading, options, errorOf, say } = props;
  const [asked, setAsked] = useState<CatalogueFormula | null>(null);
  const catalogue = catalogueOf(options);
  const current = catalogue.find((f) => f.id === draft.formulaId);
  const evaluated = reading.evaluation?.hours ?? 0;
  const matches = matchingFormulas(draft, options.formulas);
  const fitting = options.formulas.filter((f) => f.tracks.length > 0 && formulaFits(f, draft));
  const fullest = fitting.toSorted((a, b) => b.drivingHours - a.drivingHours)[0];
  const covered = reading.training && reading.drivingHours >= evaluated;
  const groups = [
    { label: `Couvrent les ${formatHours(evaluated)} évaluées`, formulas: fitting.filter((f) => f.drivingHours >= evaluated) },
    { label: "Moins d'heures que l'évaluation", formulas: fitting.filter((f) => f.drivingHours < evaluated) },
    { label: "Hors formation initiale", formulas: options.formulas.filter((f) => f.tracks.length === 0) },
    { label: "Forfaits et packs d'heures", formulas: options.pricingFormulas },
    { label: "Ne convient pas à cet élève", formulas: current && !formulaFits(current, draft) ? [current] : [] },
  ];
  const driving = draft.lines.find((l) => l.category === "conduite");
  const gap = Math.round((reading.drivingHours - evaluated) * 100) / 100;
  const detail = drivingDetail(reading.lines);
  const custom = draft.title.trim() !== "" && draft.title !== current?.name;
  const lost = [...customisedLines(draft, current), ...(custom ? [`Intitulé « ${draft.title} »`] : [])];

  function apply(formula: CatalogueFormula) {
    setDraft(withFormula(draft, formula));
    setAsked(null);
    if (current) say(`« ${formula.name} » remplace « ${current.name} » : intitulé, lignes, heures, total et échéances suivent.`);
  }
  function ask(id: string) {
    const formula = catalogue.find((f) => f.id === id);
    if (!formula) return;
    if (lost.length > 0) setAsked(formula);
    else apply(formula);
  }

  return (
    <div className="space-y-3">
      <Rows
        rows={[
          ["Permis envisagé", trainingLabel(draft)],
          ["Évaluation de départ", formatHours(evaluated)],
          ["Conduite du devis, reprise au contrat", detail === formatHours(reading.drivingHours) ? detail : `${detail} = ${formatHours(reading.drivingHours)}`],
          ["Écart avec l'évaluation", draft.lines.length === 0 ? "—" : gap === 0 ? "Aucun" : `${gap > 0 ? "+" : "−"} ${formatHours(Math.abs(gap))}`],
          current && current.tracks.length > 0 && ["Minimum réglementaire", formatHours(minimumHoursOf(current, draft))],
        ]}
      />
      {!covered && matches.length === 0 && (
        <Alert
          tone="warning"
          title={`Aucune formule du catalogue ne couvre ${formatHours(evaluated)} pour ce permis`}
          action={
            fullest && (
              <Button
                variant="secondary"
                onClick={() => {
                  setDraft(withHours(withFormula(draft, fullest), evaluated));
                  say(`« ${fullest.name} » adaptée à ${formatHours(evaluated)} : le prix suit le tarif de la leçon.`);
                }}
              >
                Adapter « {fullest.name} » à {formatHours(evaluated)}
              </Button>
            )
          }
        >
          {fullest ? `La plus complète compte ${formatHours(fullest.drivingHours)}.` : "Ajoutez cette formation au catalogue, ou composez le devis avec des lignes libres."}
        </Alert>
      )}
      {matches.length > 0 && !matches.some((f) => f.id === draft.formulaId) && (
        <div className="space-y-2 rounded-xl bg-brand-soft/60 px-3 py-2 text-sm text-ink">
          <p>{matches.length > 1 ? `${matches.length} formules couvrent les ${formatHours(evaluated)} évaluées : choisissez.` : `La plus petite formule qui couvre les ${formatHours(evaluated)} évaluées :`}</p>
          <div className="flex flex-wrap gap-2">
            {matches.map((f) => (
              <Button key={f.id} variant="secondary" onClick={() => ask(f.id)}>
                {f.name} · {euros(f.totals.totalTtc)}
              </Button>
            ))}
          </div>
        </div>
      )}
      <Field id="devis-formule" label={current ? "Changer de formule" : "Formule"} error={errorOf("devis-formule")} hint="Seules les formules du permis envisagé sont proposées.">
        {({ id, describedBy, invalid }) => (
          <select id={id} value={draft.formulaId} onChange={(e) => ask(e.target.value)} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputStyles}>
            <option value="">Choisir une formule…</option>
            {groups
              .filter((g) => g.formulas.length > 0)
              .map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.formulas.map((f) => (
                    <option key={f.id} value={f.id}>{`${f.name} · ${euros(f.totals.totalTtc)}`}</option>
                  ))}
                </optgroup>
              ))}
          </select>
        )}
      </Field>
      <TextField
        id="devis-heures"
        label="Leçons de conduite (heures)"
        inputMode="decimal"
        autoComplete="off"
        disabled={!driving}
        value={driving?.quantity ?? ""}
        onChange={(e) => setDraft({ ...draft, lines: draft.lines.map((l) => (l === driving ? { ...l, quantity: e.target.value } : l)) })}
        error={errorOf("devis-heures")}
        hint={driving ? "Pour adapter la formule : le prix et les échéances suivent, l'évaluation ne change pas." : "Aucune ligne de conduite : choisissez une formule ou ajoutez une ligne de ce type."}
      />
      {(current || draft.lines.length > 0) && (
        <Fold
          key={draft.formulaId}
          open={custom || !draft.title.trim()}
          summary={
            <>
              Intitulé du devis : {draft.title || "à renseigner"} <span className="font-normal text-ink-muted">· Personnaliser</span>
            </>
          }
        >
          <TextField id="devis-titre" label="Intitulé du devis" value={draft.title} maxLength={120} autoComplete="off" onChange={(e) => setDraft({ ...draft, title: e.target.value })} error={errorOf("devis-titre")} hint="Imprimé en haut du devis. Il suit la formule tant que vous ne le changez pas." />
        </Fold>
      )}
      <Lines {...props} />
      <Dialog
        open={asked !== null}
        onClose={() => setAsked(null)}
        title={`Remplacer par « ${asked?.name ?? ""} » ?`}
        description="Ce que vous avez modifié à la main sera remplacé :"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAsked(null)}>
              Garder ma formule
            </Button>
            <Button onClick={() => asked && apply(asked)}>Remplacer</Button>
          </>
        }
      >
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
          {lost.map((label, i) => (
            <li key={i}>{label}</li>
          ))}
        </ul>
        {draft.lines.some((l) => l.added) && <p className="mt-3 text-sm text-ink-muted">Les lignes ajoutées restent, sauf celles que la nouvelle formule comprend déjà.</p>}
      </Dialog>
    </div>
  );
}

const CELLS = ["label", "quantity", "unit", "category"] as const;

function Lines({ draft, setDraft, errorOf, options }: SectionProps) {
  const update = (key: string, patch: Partial<QuoteDraftLine>) => setDraft({ ...draft, lines: draft.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) });
  function add() {
    const line = freeLine(draft, { vatRate: options.defaultVatRate });
    setDraft({ ...draft, lines: [...draft.lines, line] });
    requestAnimationFrame(() => document.getElementById(lineFieldId(line.key, "label"))?.focus());
  }
  return (
    <section aria-labelledby="devis-lignes">
      <h3 id="devis-lignes" className="mb-1.5 text-sm font-bold text-ink">
        Prestations <span className="font-normal text-ink-subtle">({draft.lines.length})</span>
      </h3>
      <ol className="@container space-y-2">
        {draft.lines.map((line, i) => {
          const errors = CELLS.map((c) => errorOf(lineFieldId(line.key, c))).filter(Boolean);
          const errorsId = `${lineFieldId(line.key, "label")}-erreurs`;
          const cell = (name: (typeof CELLS)[number]) => ({
            id: lineFieldId(line.key, name),
            "aria-invalid": errorOf(lineFieldId(line.key, name)) ? true : undefined,
            "aria-describedby": errors.length > 0 ? errorsId : undefined,
          });
          const quantity = parseQuantity(line.quantity);
          const unit = line.offered ? 0 : parseEuros(line.unit);
          const amounts = quantity !== null && unit !== null ? computeLines([{ label: "", quantity, unitPriceHt: unit, vatRate: Number(line.vat) || 0 }]).totals : null;
          return (
            <li key={line.key} data-line={line.key} className="rounded-xl border border-line bg-subtle/40 p-2">
              <div className="flex items-center gap-1.5">
                <input
                  {...cell("label")}
                  aria-label={`Désignation, ligne ${i + 1}`}
                  placeholder="Désignation"
                  value={line.label}
                  maxLength={120}
                  autoComplete="off"
                  onChange={(e) => update(line.key, { label: e.target.value })}
                  // Classified once, when the wording is finished; a later rewording keeps the type.
                  onBlur={() => {
                    const category = line.category ? null : categoryOf(line.label);
                    if (category) update(line.key, { category });
                  }}
                  className={inputStyles}
                />
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, lines: draft.lines.filter((l) => l.key !== line.key) })}
                  aria-label={`Retirer la ligne ${i + 1}${line.label ? ` « ${line.label} »` : ""}`}
                  className="az-btn-icon shrink-0 text-ink-subtle hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
              <div className="mt-1.5 grid grid-cols-[4.5rem_minmax(0,1fr)_5.5rem] gap-1.5 @[33rem]:grid-cols-[4rem_5.5rem_5.25rem_minmax(0,1fr)]">
                <label className="text-xs font-semibold text-ink-muted">
                  Quantité
                  <input {...cell("quantity")} inputMode="decimal" autoComplete="off" value={line.quantity} onChange={(e) => update(line.key, { quantity: e.target.value })} className={cn(inputStyles, "mt-0.5 tabular-nums")} />
                </label>
                <label className="text-xs font-semibold text-ink-muted">
                  PU HT (€)
                  <input
                    {...cell("unit")}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0,00"
                    disabled={line.offered}
                    value={line.offered ? "" : line.unit}
                    onChange={(e) => update(line.key, { unit: e.target.value })}
                    className={cn(inputStyles, "mt-0.5 tabular-nums")}
                  />
                </label>
                <label className="text-xs font-semibold text-ink-muted">
                  TVA
                  <select value={line.vat} onChange={(e) => update(line.key, { vat: e.target.value })} className={cn(inputStyles, "mt-0.5 overflow-hidden px-2.5 whitespace-nowrap")}>
                    {VAT_RATES.map((rate) => (
                      <option key={rate} value={rate}>
                        {formatVatRate(rate)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="col-span-3 text-xs font-semibold text-ink-muted @[33rem]:col-span-1">
                  Type de prestation
                  <select {...cell("category")} value={line.category} onChange={(e) => update(line.key, { category: e.target.value as QuoteLineCategory | "" })} className={cn(inputStyles, "mt-0.5 overflow-hidden px-2.5 whitespace-nowrap")}>
                    <option value="">À préciser…</option>
                    {Object.entries(QUOTE_CATEGORY_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-ink-muted">
                <span className="flex items-center gap-3">
                  <Badge tone={line.added ? "info" : "neutral"}>{line.added ? "Ajoutée" : "Formule"}</Badge>
                  <label className="flex cursor-pointer items-center gap-1.5 font-semibold">
                    <input type="checkbox" checked={line.offered} onChange={(e) => update(line.key, { offered: e.target.checked })} className={boxStyles} />
                    Offert
                  </label>
                </span>
                <span className="tabular-nums">
                  {amounts ? (
                    <>
                      {euros(amounts.totalHt)} HT · {euros(amounts.vat)} TVA · <strong className="text-ink">{euros(amounts.totalTtc)} TTC</strong>
                    </>
                  ) : (
                    "Prix à vérifier"
                  )}
                </span>
              </div>
              {errors.length > 0 && (
                <p id={errorsId} className="mt-1 text-sm font-medium text-danger">
                  {errors.join(" ")}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <Button variant="ghost" onClick={add} disabled={draft.lines.length >= 30} icon={<Plus className="size-4" aria-hidden />} className="mt-1 -ml-2">
        Ajouter une ligne libre
      </Button>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 1. Élève

const FILE_FIELDS = [
  ["name", "Nom"],
  ["address", "Adresse"],
  ["birthDate", "Date de naissance"],
  ["phone", "Téléphone"],
  ["email", "E-mail"],
  ["licence", "Permis envisagé"],
  ["neph", "NEPH"],
  ["guardianName", "Représentant légal"],
  ["guardianPhone", "Téléphone du représentant"],
  ["companion", "Accompagnateur"],
] as const;

type TextKey = "name" | "email" | "phone" | "neph" | "guardianName" | "guardianPhone" | "companion";

type FileFollowUp = Pick<QuoteStudentFile, "lodged" | "remindersPaused">;

/** « Hébergement et relances »: saved in the student's file at once, whatever becomes of the quote. */
function HousingAndReminders({ studentId, value, canEdit, onChange }: { studentId: string; value: FileFollowUp; canEdit: boolean; onChange: (next: Partial<FileFollowUp>) => void }) {
  const { pending, error, run } = useRun();
  const choices = (legend: string, name: string, options: Array<{ label: string; checked: boolean; choose: () => void }>) => (
    <fieldset disabled={!canEdit || pending} className="min-w-0">
      <legend className="mb-1 text-sm font-semibold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.label} className={choiceStyles}>
            <input type="radio" name={name} checked={o.checked} onChange={o.choose} className={boxStyles} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
  const lodge = (lodged: boolean) => () => run(() => situationAction(studentId, "lodged", lodged, false), () => onChange({ lodged }));
  const pause = (remindersPaused: boolean) => () => run(() => pauseAction(studentId, remindersPaused, false), () => onChange({ remindersPaused }));
  return (
    <Fold summary={<>Hébergement et relances <span className="font-normal text-ink-muted">· {value.lodged === null ? "logement à préciser" : value.lodged ? "hébergé chez un tiers" : "non hébergé"}, relances {value.remindersPaused ? "suspendues" : "actives"}</span></>}>
      <div className="grid gap-3 @sm:grid-cols-2">
        {choices("Logement de l'élève", "devis-hebergement", [
          { label: "Non hébergé", checked: value.lodged === false, choose: lodge(false) },
          { label: "Hébergé chez un tiers", checked: value.lodged === true, choose: lodge(true) },
        ])}
        {choices("Relances", "devis-relances", [
          { label: "Actives", checked: !value.remindersPaused, choose: pause(false) },
          { label: "Suspendues", checked: value.remindersPaused, choose: pause(true) },
        ])}
      </div>
      <Hint>{value.lodged ? "L'attestation d'hébergement est demandée à l'élève. " : ""}Enregistré tout de suite dans la fiche de l&apos;élève.</Hint>
      {error && <Alert tone="danger" role="alert" title={error} />}
    </Fold>
  );
}

export function StudentSection({ draft, setDraft, reading, options, errorOf, say, setTraining, onFile, onChoose, onEvaluate, canEditFile }: SectionProps & { onEvaluate?: (student: BillingClientChoice) => void; /** Somebody else, or nobody: another quote starts. */ onChoose: (choice: BillingClientChoice | null) => void; canEditFile: boolean }) {
  const [compared, setCompared] = useState<QuoteDraft | null>(null);
  const [picking, setPicking] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const client = chosenClient({ draft, options });
  const minor = isMinorDraft(draft, options.today);
  const set = (patch: Partial<QuoteDraft>) => setDraft({ ...draft, ...patch });
  const text = (field: TextKey, id: string, label: string, more: Partial<Parameters<typeof TextField>[0]> = {}) => (
    <TextField id={id} label={label} autoComplete="off" maxLength={120} value={draft[field]} onChange={(e) => set({ [field]: e.target.value })} error={errorOf(id)} {...more} />
  );
  const shown = (field: (typeof FILE_FIELDS)[number][0], value: string) =>
    field === "birthDate" ? day(value) : field === "licence" ? QUOTE_LICENCE_LABELS[value as keyof typeof QUOTE_LICENCE_LABELS] : value.replace("\n", ", ");
  const conflicts = (file: QuoteDraft) => FILE_FIELDS.filter(([f]) => draft[f] && file[f] && draft[f] !== file[f]);

  /** `overwrite`: the file wins; else only the empty boxes are filled in. */
  function takeBack(file: QuoteDraft, overwrite: boolean) {
    setTraining(Object.fromEntries(FILE_FIELDS.map(([f]) => [f, file[f] && (overwrite || !draft[f]) ? file[f] : draft[f]])));
    setCompared(null);
    say(overwrite ? "Fiche reprise dans le devis." : "Cases vides complétées depuis la fiche ; vos saisies sont gardées.");
  }
  function compare() {
    const file = withClient(draft, client);
    if (FILE_FIELDS.every(([f]) => !file[f] || file[f] === draft[f])) say("Le devis reprend déjà toute la fiche.");
    else if (conflicts(file).length > 0) setCompared(file);
    else takeBack(file, false);
  }

  const signers =
    minor === null
      ? "connus dès que la date de naissance est renseignée"
      : quoteSignersOf(draft, options.today)
          .map((s) => `${s.name || "à renseigner"} (${QUOTE_SIGNER_LABELS[s.role].toLocaleLowerCase("fr")})`)
          .join(", ");
  const missing = <span className="text-warning">À compléter</span>;
  const summary = client && (
    <div className="space-y-2.5 rounded-xl border border-brand/25 bg-brand-soft/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 basis-48">
          <span className="block font-bold text-ink">{draft.name}</span>
          <span className="block text-sm text-ink-muted">{client.kind === "eleve" ? "Élève inscrit" : "Prospect, pas encore inscrit"}</span>
        </p>
        <Button
          variant="secondary"
          onClick={() => {
            setPicking(true);
            requestAnimationFrame(() => picker.current?.querySelector<HTMLInputElement>("[role=combobox]")?.focus());
          }}
        >
          Changer d&apos;élève
        </Button>
      </div>
      <Rows
        rows={[
          ["Date de naissance", minor === null ? missing : `${day(draft.birthDate)} · ${minor ? "mineur" : "majeur"}`],
          ["Permis envisagé", trainingLabel(draft) || missing],
          ["Adresse", draft.address.replace(/\n/g, ", ") || missing],
          ["Téléphone", draft.phone || "Non renseigné"],
          ["E-mail", draft.email || "Non renseigné"],
          ["NEPH", draft.neph || "Non renseigné · démarche ANTS"],
          client.file && ["Financeur", client.file.financer],
          client.file && ["Bureau", client.file.office],
          minor && ["Représentant légal", [draft.guardianName, draft.guardianPhone].filter(Boolean).join(" · ") || missing],
          needsCompanion(draft) && ["Accompagnateur", draft.companion || missing],
          ["Signataires", signers],
        ]}
      />
    </div>
  );
  const fields = (
    <>
      <div className="grid gap-2.5 @sm:grid-cols-2">
        {text("name", "devis-nom", "Nom et prénom")}
        <TextField
          id="devis-naissance"
          label="Date de naissance"
          type="date"
          max={options.today}
          value={draft.birthDate}
          onChange={(e) => set({ birthDate: e.target.value })}
          error={errorOf("devis-naissance")}
          hint={minor === null ? undefined : minor ? "Mineur : le représentant légal signe aussi." : "Majeur."}
        />
        <Field id="devis-adresse" label="Adresse" error={errorOf("devis-adresse")} className="@sm:col-span-2">
          {({ id, describedBy, invalid }) => (
            <textarea id={id} rows={2} maxLength={300} value={draft.address} onChange={(e) => set({ address: e.target.value })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn(inputStyles, "h-auto py-2")} />
          )}
        </Field>
        {text("phone", "devis-telephone", "Téléphone", { type: "tel", inputMode: "tel" })}
        {text("email", "devis-email", "E-mail", { type: "email", inputMode: "email" })}
        <Field id="devis-permis" label="Permis envisagé" error={errorOf("devis-permis")} className="@sm:col-span-2">
          {({ id, describedBy, invalid }) => (
            <select id={id} value={draft.licence} onChange={(e) => setTraining({ licence: e.target.value as QuoteDraft["licence"] })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputStyles}>
              <option value="">À choisir…</option>
              {Object.entries(QUOTE_LICENCE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        {text("neph", "devis-neph", "NEPH (dossier ANTS)", { inputMode: "numeric", placeholder: "12 chiffres", hint: draft.neph.trim() ? undefined : "Vide : démarche ANTS à faire." })}
        {minor && text("guardianName", "devis-representant", "Représentant légal")}
        {minor && text("guardianPhone", "devis-representant-telephone", "Téléphone du représentant", { type: "tel", inputMode: "tel" })}
        {needsCompanion(draft) && text("companion", "devis-accompagnateur", "Accompagnateur", { hint: "Il signe comme accompagnateur, jamais à la place du représentant légal." })}
      </div>
    </>
  );

  return (
    <div className="space-y-3">
      {summary && !picking ? (
        summary
      ) : (
        <div ref={picker} className="space-y-2">
          <ClientPicker
            clients={evaluatedClients(options.clients)}
            toEvaluate={studentsToEvaluate(options.clients)}
            onEvaluate={onEvaluate}
            empty="Aucun élève trouvé. Tapez un autre nom, ou remplissez les cases ci-dessous."
            selected={null}
            onSelect={(choice) => {
              setPicking(false);
              if (choice && choice !== client) onChoose(choice);
            }}
          />
          {client ? (
            <Button variant="ghost" onClick={() => setPicking(false)}>
              Garder {draft.name}
            </Button>
          ) : (
            <Hint>Sans évaluation de départ, pas de devis : faites-la d&apos;abord depuis la liste. Une personne pas encore inscrite ? Remplissez les cases ci-dessous.</Hint>
          )}
        </div>
      )}
      {client ? (
        <Fold key={client.id} open={reading.checks.some((c) => c.section === "eleve" && c.blocking)} summary="Compléter ou corriger pour ce devis">
          {fields}
          <Button variant="secondary" onClick={compare} icon={<FileDown className="size-4" aria-hidden />}>
            Reprendre la fiche
          </Button>
        </Fold>
      ) : (
        <>
          {fields}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => onChoose(null)}>
              Vider les cases
            </Button>
            <Hint>Signataires : {signers}.</Hint>
          </div>
        </>
      )}
      {client?.file && <HousingAndReminders key={`suivi-${client.id}`} studentId={client.id} value={client.file} canEdit={canEditFile} onChange={onFile} />}
      {(client?.file?.quotes.length ?? 0) > 0 && (
        <section aria-labelledby="devis-historique">
          <h3 id="devis-historique" className="mb-1 text-sm font-bold text-ink">
            Devis déjà faits pour cet élève
          </h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {client!.file!.quotes.slice(0, 5).map((q) => (
              <li key={q.number}>
                <Link href={staffDocumentHref(q.number)} className="flex min-h-(--button-height) items-center justify-between gap-2 px-3 py-1 text-sm hover:bg-subtle">
                  <span className="min-w-0 truncate">
                    <span className="font-semibold tabular-nums">{q.number}</span> · {q.title}
                  </span>
                  <Badge tone={STATUS_META[q.status].tone} icon={STATUS_META[q.status].icon}>
                    {STATUS_META[q.status].label}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Dialog
        open={compared !== null}
        onClose={() => setCompared(null)}
        title="La fiche et votre saisie diffèrent"
        footer={
          <>
            <Button variant="secondary" onClick={() => compared && takeBack(compared, false)}>
              Garder ma saisie
            </Button>
            <Button onClick={() => compared && takeBack(compared, true)}>Reprendre la fiche</Button>
          </>
        }
      >
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-ink-muted">
              <th scope="col" className="py-1 pr-2">
                Champ
              </th>
              <th scope="col" className="py-1 pr-2">
                Dans le devis
              </th>
              <th scope="col" className="py-1">
                Dans la fiche
              </th>
            </tr>
          </thead>
          <tbody>
            {compared &&
              conflicts(compared).map(([f, label]) => (
                <tr key={f} className="border-t border-line align-top">
                  <th scope="row" className="py-1.5 pr-2 font-semibold">
                    {label}
                  </th>
                  <td className="py-1.5 pr-2">{shown(f, draft[f])}</td>
                  <td className="py-1.5">{shown(f, compared[f])}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Évaluation de départ: done, or nothing after it opens

type EvaluationSectionProps = SectionProps & {
  /** The draft being resumed: the grid comes back to it. */
  number: string | null;
  canEvaluate: boolean;
  canPlan: boolean;
};

export function EvaluationSection({ draft, reading, options, number, canEvaluate, canPlan, setDraft, setTraining, onFile }: EvaluationSectionProps) {
  const [copying, setCopying] = useState(false);
  const file = chosenClient({ draft, options })?.file;
  const studentId = draft.clientKind === "eleve" ? draft.clientRef : null;
  const typed = draft.evaluation;
  const e = reading.evaluation;
  const grid = studentId && canEvaluate ? evaluationForQuoteHref(studentId, number) : null;
  const copy = file?.evaluationCopy ?? null;
  const mayCopy = studentId === null || canEvaluate;
  return (
    <div id="devis-evaluation" tabIndex={-1} className="space-y-3 outline-none">
      {e ? (
        <section aria-label="Évaluation retenue" className="space-y-2.5 rounded-xl border border-success/30 bg-success-soft/50 p-3">
          <p className="flex items-center gap-2 font-bold text-ink">
            <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />
            {formatHours(e.hours)} {e.estimated ? "estimées" : "retenues"}
          </p>
          <Rows
            rows={[
              ["Date", day(e.date)],
              ["Évaluateur", [e.evaluator || "Non précisé", e.role && EVALUATOR_ROLE_LABELS[e.role]].filter(Boolean).join(" · ")],
              ["Moyen utilisé", e.support ? EVALUATION_SUPPORT_LABELS[e.support] : "Non précisé"],
              e.gearbox && ["Boîte évaluée", e.gearbox === "manuelle" ? "Manuelle" : "Automatique"],
              ["Document", e.source === "fiche" ? "Fiche de l'application" : studentId ? "Compte rendu papier, reporté au dossier" : "Compte rendu papier, reporté dans ce devis"],
            ]}
          />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {file?.sheet && (
              <ButtonLink href={file.sheet.href} target="_blank" variant="secondary" icon={<FileText className="size-4" aria-hidden />}>
                Voir la fiche complète
              </ButtonLink>
            )}
            {file?.sheet?.pdf && (
              <a href={file.sheet.pdf} download data-ui-button="" className={buttonStyles({ variant: "secondary" })}>
                <FileDown className="size-4" aria-hidden />
                Télécharger
              </a>
            )}
            {e.source === "papier" && mayCopy && !copying && (
              <Button variant="secondary" onClick={() => setCopying(true)} icon={<FilePen className="size-4" aria-hidden />}>
                Corriger le compte rendu
              </Button>
            )}
            {e.source === "papier" && studentId && mayCopy && !copying && (
              <>
                <span className="min-w-0 break-words text-ink-muted">{copy?.fileName ?? "Aucun fichier joint"}</span>
                <FileActions
                  studentId={studentId}
                  documentId={PAPER_EVALUATION_KEY}
                  label={PAPER_EVALUATION_LABEL}
                  current={copy?.id ?? null}
                  download={copy && { href: studentFileHref(studentId, PAPER_EVALUATION_KEY), name: copy.fileName }}
                  locked={null}
                  why="Aucun fichier joint."
                  onSent={(evaluationCopy) => onFile({ evaluationCopy })}
                />
              </>
            )}
          </div>
          {e.source === "fiche" && !file?.evaluation?.support && <Support value={typed.support} onChange={(support) => setDraft({ ...draft, evaluation: { ...typed, support } })} />}
          {e.estimated && grid && (
            <ButtonLink href={grid} variant="secondary" icon={<ClipboardCheck className="size-4" aria-hidden />}>
              Valider le volume dans la grille
            </ButtonLink>
          )}
          <Hint>Ce volume décide de la formule. L&apos;heure d&apos;évaluation ne compte pas dans la conduite.</Hint>
        </section>
      ) : (
        <Alert
          tone="warning"
          title="Évaluation de départ à faire avant le devis"
          action={
            <>
              {grid && (
                <ButtonLink href={grid} icon={<ClipboardCheck className="size-4" aria-hidden />}>
                  Faire l&apos;évaluation
                </ButtonLink>
              )}
              {studentId && canPlan && (
                <ButtonLink href={`/gestion/planning?${new URLSearchParams({ vue: "semaine", nouveau: "1", motif: "evaluation", eleve: studentId })}`} variant="secondary" icon={<CalendarPlus className="size-4" aria-hidden />}>
                  Planifier l&apos;évaluation
                </ButtonLink>
              )}
              {mayCopy && !copying && (
                <Button variant="secondary" onClick={() => setCopying(true)} icon={<FilePen className="size-4" aria-hidden />}>
                  Reporter un compte rendu papier
                </Button>
              )}
            </>
          }
        >
          Elle décide des heures, donc du prix : la formule, le montant et la création s&apos;ouvrent ensuite. Un rendez-vous planifié ne suffit pas.
          {!studentId && " Cette personne n'est pas inscrite : reportez son compte rendu papier, ou inscrivez-la pour faire l'évaluation dans l'application."}
          {!mayCopy && " Votre compte ne permet pas de l'enregistrer : demandez au gérant."}
        </Alert>
      )}
      {copying && (
        <div className="@container -mx-3">
          <PaperEvaluationForm
            studentId={studentId}
            paper={{
              report: typed.confirmed ? { date: typed.date, hours: parseQuantity(typed.hours) ?? undefined, evaluator: typed.evaluator || undefined, role: typed.role || undefined, support: typed.support || undefined } : null,
              copy,
              evaluators: { moniteur: file?.instructor ?? "", gerant: options.manager },
              today: options.today,
            }}
            onClose={() => setCopying(false)}
            onCopy={(evaluationCopy) => onFile({ evaluationCopy })}
            onSaved={(report) => {
              const evaluation = { source: "papier" as const, ...report, estimated: false };
              if (studentId) onFile({ evaluation });
              setTraining({ evaluation: evaluationDraft(evaluation) }, studentId ?? undefined);
            }}
          />
        </div>
      )}
    </div>
  );
}

function Support({ value, onChange }: { value: QuoteDraft["evaluation"]["support"]; onChange: (value: QuoteDraft["evaluation"]["support"]) => void }) {
  return (
    <Field label="Moyen utilisé">
      {({ id }) => (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value as typeof value)} className={inputStyles}>
          <option value="">Non précisé</option>
          {EVALUATION_SUPPORTS.map((s) => (
            <option key={s} value={s}>
              {EVALUATION_SUPPORT_LABELS[s]}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

// ---------------------------------------------------------------------------
// 4. Options

const OPTION_CATEGORIES = ["evaluation", "code", "accompagnement", "rendez_vous", "examen_blanc"] as const;

export function OptionsSection({ draft, setDraft, reading, options }: SectionProps) {
  const qualiopi = hasQualiopi(options.issuer);
  return (
    <div className="space-y-3">
      <ul className="space-y-1.5">
        {OPTION_CATEGORIES.map((category) => {
          const lines = draft.lines.filter((l) => l.category === category);
          const priced = lines.every((l) => l.offered || (parseEuros(l.unit) ?? 0) > 0);
          const total = reading.lines.filter((l) => l.category === category).reduce((sum, l) => sum + l.totalTtc, 0);
          return (
            <li key={category}>
              <label className={choiceStyles}>
                <input type="checkbox" checked={lines.length > 0} onChange={(e) => setDraft(withOption(draft, category, e.target.checked, options.formulas))} className={boxStyles} />
                <span className="min-w-0 flex-1">
                  {QUOTE_CATEGORY_LABELS[category]}
                  {category === "evaluation" && " (1 h, hors conduite)"}
                  {category === "examen_blanc" && " (1 h de conduite)"}
                </span>
                {lines.length > 0 && <span className={cn("text-sm tabular-nums", priced ? "text-ink-muted" : "text-danger")}>{!priced ? "tarif à préciser" : total === 0 ? "offert" : `${euros(total)} TTC`}</span>}
              </label>
            </li>
          );
        })}
      </ul>
      <Hint>Cocher une option ajoute sa ligne au devis, la décocher la retire. Conduite du devis : {drivingDetail(reading.lines)}.</Hint>
      <label className={choiceStyles}>
        <input type="checkbox" checked={draft.remoteSale} onChange={(e) => setDraft({ ...draft, remoteSale: e.target.checked })} className={boxStyles} />
        <span>
          Vente à distance <span className="font-normal text-ink-muted">· simple indication, le mode de conclusion se choisit au contrat</span>
        </span>
      </label>
      <label className={choiceStyles}>
        <input type="checkbox" disabled={!qualiopi} checked={qualiopi && draft.qualiopi} onChange={(e) => setDraft({ ...draft, qualiopi: e.target.checked })} className={boxStyles} />
        <span>
          Badge Qualiopi sur le devis {!qualiopi && <span className="font-normal text-ink-muted">· certification absente des réglages</span>}
        </span>
      </label>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Échéancier

export function ScheduleSection({ draft, setDraft, reading, errorOf }: SectionProps) {
  const [asked, setAsked] = useState<string | null>(null);
  const { payment } = reading;
  const typed = draft.instalments;
  const setRow = (index: number, patch: Partial<{ dueDate: string; amount: string }>) => setDraft({ ...draft, instalments: typed!.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  const setSplit = (split: string) => setDraft({ ...draft, split, instalments: null });
  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="mb-1 text-sm font-semibold text-ink">Règlement</legend>
        <div className="grid grid-cols-2 gap-2">
          {CONTRACT_SPLITS.map((split) => (
            <label key={split} className={choiceStyles}>
              <input type="radio" name="echeances" checked={draft.split === String(split)} onChange={() => (typed ? setAsked(String(split)) : setSplit(String(split)))} className={boxStyles} />
              {SPLIT_LABELS[split]}
            </label>
          ))}
        </div>
      </fieldset>
      <div id="devis-echeancier" tabIndex={-1} className="rounded-xl border border-line outline-none">
        <table className="w-full text-sm">
          <caption className="sr-only">Échéances du devis</caption>
          <thead>
            <tr className="text-left text-xs text-ink-muted">
              <th scope="col" className="px-3 py-1.5">
                Échéance
              </th>
              <th scope="col" className="px-3 py-1.5">
                Date prévue
              </th>
              <th scope="col" className="px-3 py-1.5 text-right">
                Montant TTC
              </th>
            </tr>
          </thead>
          <tbody>
            {payment.instalments.map((row, i) => (
              <tr key={i} className="border-t border-line">
                <th scope="row" className="px-3 py-1.5 text-left font-semibold">
                  {i === 0 ? "À la signature" : `Échéance ${i + 1}`}
                </th>
                <td className="px-3 py-1.5">
                  {typed ? <input type="date" aria-label={`Date de l'échéance ${i + 1}`} value={typed[i].dueDate} onChange={(e) => setRow(i, { dueDate: e.target.value })} className={inputStyles} /> : day(row.dueDate)}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">
                  {typed ? (
                    <input inputMode="decimal" aria-label={`Montant de l'échéance ${i + 1} (€)`} value={typed[i].amount} onChange={(e) => setRow(i, { amount: e.target.value })} className={cn(inputStyles, "text-right")} />
                  ) : (
                    euros(row.amount)
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {errorOf("devis-echeancier") && <p className="text-sm font-medium text-danger">{errorOf("devis-echeancier")}</p>}
      {typed ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setDraft(withTotal(draft, reading.totals.totalTtc))} icon={<RefreshCw className="size-4" aria-hidden />}>
            Recalculer les montants, garder mes dates
          </Button>
          <Button variant="ghost" onClick={() => setDraft({ ...draft, instalments: null })}>
            Reprendre les dates automatiques
          </Button>
        </div>
      ) : (
        <Button variant="secondary" onClick={() => setDraft({ ...draft, instalments: payment.instalments.map((r) => ({ dueDate: r.dueDate, amount: centsToInput(r.amount) })) })}>
          Modifier les dates et les montants
        </Button>
      )}
      <Hint>Une échéance tous les 30 jours à compter de l&apos;émission. L&apos;arrondi au centime va à la dernière.</Hint>
      <Field label="Moyen de paiement prévu">
        {({ id }) => (
          <select id={id} value={draft.method} onChange={(e) => setDraft({ ...draft, method: e.target.value as QuoteDraft["method"] })} className={inputStyles}>
            <option value="">Non précisé</option>
            {CONTRACT_PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {CONTRACT_PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Dialog
        open={asked !== null}
        onClose={() => setAsked(null)}
        title="Recalculer les échéances ?"
        description="Vous avez modifié des dates ou des montants à la main. Changer le nombre d'échéances les recalcule depuis le total."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAsked(null)}>
              Garder mes échéances
            </Button>
            <Button
              onClick={() => {
                setSplit(asked!);
                setAsked(null);
              }}
            >
              Recalculer
            </Button>
          </>
        }
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Financement et conditions

/** Same wording as the contract's step 2. */
const DISCOUNTS: Array<[QuoteDraft["discount"], string]> = [
  ["", "Aucune"],
  ["dossier", "Frais de dossier offerts"],
  ["parrainage", "Remise parrainage"],
];

export function FundingSection({ draft, setDraft, options, errorOf, canDiscount }: SectionProps & { canDiscount: boolean }) {
  const set = (patch: Partial<QuoteDraft>) => setDraft({ ...draft, ...patch });
  const company = draft.funding === "entreprise";
  const named = company || draft.funding === "opco" || draft.funding === "aide_locale" || draft.funding === "autre";
  const companyField = (name: keyof QuoteDraft["company"], id: string, label: string, extra: object = {}) => (
    <TextField id={id} label={label} autoComplete="off" maxLength={300} value={draft.company[name]} onChange={(e) => set({ company: { ...draft.company, [name]: e.target.value } })} error={errorOf(id)} {...extra} />
  );
  return (
    <div className="grid gap-2.5 @sm:grid-cols-2">
      <Field label="Financement" className={named ? undefined : "@sm:col-span-2"}>
        {({ id }) => (
          <select id={id} value={draft.funding} onChange={(e) => set({ funding: e.target.value as QuoteDraft["funding"], funder: "", company: NO_COMPANY })} className={inputStyles}>
            {Object.entries(QUOTE_FUNDING_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </Field>
      {named && <TextField id="devis-financeur" label={company ? "Raison sociale" : "Nom du financeur"} autoComplete="off" maxLength={120} value={draft.funder} onChange={(e) => set({ funder: e.target.value })} error={errorOf("devis-financeur")} />}
      {company && (
        <>
          {companyField("siret", "devis-entreprise-siret", "SIRET", { inputMode: "numeric", maxLength: 20, placeholder: "14 chiffres" })}
          {companyField("contact", "devis-entreprise-representant", "Signataire pour l'entreprise", { maxLength: 120 })}
          {companyField("address", "devis-entreprise-adresse", "Adresse de l'entreprise", { className: "@sm:col-span-2" })}
        </>
      )}
      {draft.funding !== "sans_tiers" && (
        <p className="text-sm text-ink-muted @sm:col-span-2">
          {company ? "L'entreprise signe aussi le devis, sur place. L'élève reste le bénéficiaire." : "Le financeur ne signe pas le devis : son accord se suit à part."}
        </p>
      )}
      <TextField id="devis-emission" label="Date d'émission" type="date" max={options.today} value={draft.issuedOn} onChange={(e) => set({ issuedOn: e.target.value })} error={errorOf("devis-emission")} />
      <TextField id="devis-validite" label="Validité (jours)" inputMode="numeric" autoComplete="off" value={draft.validity} onChange={(e) => set({ validity: e.target.value })} error={errorOf("devis-validite")} hint={`${QUOTE_VALIDITY_MIN_DAYS} jours au moins.`} />
      <Field id="devis-remise" label="Remise" error={errorOf("devis-remise")} hint={canDiscount ? undefined : "Accordée par le gérant."} className="@sm:col-span-2">
        {({ id, describedBy, invalid }) => (
          <select id={id} disabled={!canDiscount} value={draft.discount} onChange={(e) => set({ discount: e.target.value as QuoteDraft["discount"] })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputStyles}>
            {DISCOUNTS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field id="devis-note" label="Note imprimée" error={errorOf("devis-note")} className="@sm:col-span-2">
        {({ id, describedBy, invalid }) => (
          <textarea id={id} rows={3} maxLength={1000} value={draft.note} onChange={(e) => set({ note: e.target.value })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn(inputStyles, "h-auto py-2")} />
        )}
      </Field>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Contrôle avant création

/** Id of the box that confirms a warning. */
export const confirmId = (check: QuoteCheck) => `devis-confirme-${check.id}`;

export function CheckSection({ draft, setDraft, reading, goTo, canEditIdentity }: SectionProps & { goTo: (check: QuoteCheck) => void; canEditIdentity: boolean }) {
  const confirm = (key: string, on: boolean) => setDraft({ ...draft, confirmed: on ? [...draft.confirmed, key] : draft.confirmed.filter((k) => k !== key) });
  return (
    <div id="devis-controle" tabIndex={-1} className="space-y-3 outline-none">
      {reading.ready && <Alert tone="success" title="Tout est prêt : vous pouvez créer le devis." />}
      <ul className="space-y-2">
        {QUOTE_CHECK_GROUPS.map((group) => {
          const checks = reading.checks.filter((c) => c.group === group);
          const open = checks.filter((c) => c.blocking || !draft.confirmed.includes(c.key));
          const blocked = open.some((c) => c.blocking);
          return (
            <li key={group} className="rounded-xl border border-line">
              <h3 className="flex items-center gap-2 px-3 py-2 text-sm font-bold text-ink">
                {open.length === 0 ? <CircleCheck className="size-4 shrink-0 text-success" aria-hidden /> : <TriangleAlert className={cn("size-4 shrink-0", blocked ? "text-danger" : "text-warning")} aria-hidden />}
                {group}
                <span className="ml-auto text-xs font-semibold text-ink-muted">{open.length === 0 ? "Conforme" : blocked ? "À corriger" : "À confirmer"}</span>
              </h3>
              {checks.map((check) => (
                <div key={check.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3 py-1.5 text-sm">
                  {check.blocking ? (
                    <span className="min-w-0 flex-1 basis-48 text-danger">{check.message}</span>
                  ) : (
                    <label className="flex min-w-0 flex-1 basis-48 cursor-pointer items-start gap-2 text-ink">
                      <input id={confirmId(check)} type="checkbox" checked={draft.confirmed.includes(check.key)} onChange={(e) => confirm(check.key, e.target.checked)} className={cn(boxStyles, "mt-0.5")} />
                      <span>
                        {check.message} {check.id !== "ants" && <span className="text-ink-muted">Je confirme.</span>}
                      </span>
                    </label>
                  )}
                  {check.id !== "identite" ? (
                    <Button variant="ghost" onClick={() => goTo(check)} className="text-brand" icon={<ArrowRight className="size-4" aria-hidden />}>
                      {check.blocking ? "Corriger" : "Voir"}
                    </Button>
                  ) : (
                    canEditIdentity && (
                      <Link href="/gestion/reglages#identite" className="az-btn text-brand hover:bg-brand-soft">
                        <ExternalLink className="size-4" aria-hidden />
                        Réglages
                      </Link>
                    )
                  )}
                </div>
              ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
