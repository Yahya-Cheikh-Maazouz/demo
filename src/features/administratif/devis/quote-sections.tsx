"use client";

// The eight sections of the quote editor. Each one reads and writes the same draft; the amounts, the
// schedule and what is left to settle come from `reading` (lib/quote-rules, the rules of the server).

import { ArrowRight, CircleCheck, ClipboardCheck, ExternalLink, FileDown, Plus, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  legalMinimumOf,
  SPLIT_LABELS,
} from "@/lib/contract-rules";
import { formatCurrency, formatDateShort, formatHours } from "@/lib/format";
import {
  catalogueOf,
  categoryOf,
  customisedLines,
  freeLine,
  hasQualiopi,
  isMinorDraft,
  lineFieldId,
  needsCompanion,
  NO_COMPANY,
  QUOTE_CATEGORY_LABELS,
  QUOTE_CHECK_GROUPS,
  QUOTE_FUNDING_LABELS,
  QUOTE_SIGNER_LABELS,
  quoteSignersOf,
  sheetOf,
  suggestFormula,
  withClient,
  withFormula,
  withOption,
  type QuoteCheck,
  type QuoteReading,
} from "@/lib/quote-rules";
import { PAPER_EVALUATION_KEY, PAPER_EVALUATION_LABEL, studentFileHref } from "@/lib/student-dossier";
import { FileActions } from "@/features/eleves/file-actions";
import { pauseAction, situationAction } from "@/features/relances/actions";
import { useRun } from "@/features/relances/ui";
import type { BillingClientChoice, BillingFormOptions, CatalogueFormula, QuoteDraft, QuoteDraftLine, QuoteLineCategory } from "@/lib/types";
import { ClientPicker } from "../client-picker";
import { STATUS_META, staffDocumentHref } from "./meta";

export type SectionProps = {
  draft: QuoteDraft;
  setDraft: (next: QuoteDraft) => void;
  reading: QuoteReading;
  options: BillingFormOptions;
  /** Message under a control, once the person asked to create the quote. */
  errorOf: (fieldId: string) => string | undefined;
  /** What just changed besides what was typed (« règlement en 4 fois conservé »). */
  say: (message: string) => void;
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

// ---------------------------------------------------------------------------
// 1. Formule

export function FormulaSection(props: SectionProps) {
  const { draft, setDraft, reading, options, errorOf, say } = props;
  const [asked, setAsked] = useState<CatalogueFormula | null>(null);
  const catalogue = catalogueOf(options);
  const current = catalogue.find((f) => f.id === draft.formulaId);
  const suggested = suggestFormula(draft, options.formulas);
  const estimated = draft.evaluation.source ? (parseQuantity(draft.evaluation.hours) ?? 0) : 0;
  const training = options.formulas.filter((f) => f.tracks.length > 0);
  const groups = [
    { label: estimated ? "Formations qui couvrent l'évaluation" : "Formations", formulas: training.filter((f) => f.drivingHours >= estimated) },
    { label: "Autres formations", formulas: training.filter((f) => f.drivingHours < estimated) },
    { label: "Hors formation initiale", formulas: options.formulas.filter((f) => f.tracks.length === 0) },
    { label: "Forfaits et packs d'heures", formulas: options.pricingFormulas },
  ];

  function apply(formula: CatalogueFormula) {
    // Amounts typed by hand no longer fit the new total: they follow it again, the split stays.
    setDraft({ ...withFormula(draft, formula, current), instalments: null });
    setAsked(null);
    if (current) say(`Formule remplacée. ${SPLIT_LABELS[reading.payment.split]} conservé : les échéances suivent le nouveau total.`);
  }
  function ask(id: string) {
    const formula = catalogue.find((f) => f.id === id);
    if (!formula) return;
    if (customisedLines(draft, current).length > 0) setAsked(formula);
    else apply(formula);
  }

  return (
    <div className="space-y-3">
      <Field id="devis-formule" label={current ? "Changer de formule" : "Formule"} error={errorOf("devis-formule")} hint="L'élève, l'évaluation, le financement, le nombre d'échéances et vos lignes ajoutées sont gardés.">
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
      {suggested && suggested.id !== draft.formulaId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-soft/60 px-3 py-2 text-sm text-ink">
          <span className="min-w-0 flex-1 basis-56">
            L&apos;évaluation estime {formatHours(estimated)} : <strong>{suggested.name}</strong> ({euros(suggested.totals.totalTtc)}) est la plus petite formule qui les couvre.
          </span>
          <Button variant="secondary" onClick={() => ask(suggested.id)}>
            Choisir cette formule
          </Button>
        </div>
      )}
      <TextField id="devis-titre" label="Titre imprimé" value={draft.title} maxLength={120} autoComplete="off" onChange={(e) => setDraft({ ...draft, title: e.target.value })} error={errorOf("devis-titre")} />
      <Lines {...props} />
      <Dialog
        open={asked !== null}
        onClose={() => setAsked(null)}
        title={`Remplacer par « ${asked?.name ?? ""} » ?`}
        description="Ces lignes de la formule actuelle ont été modifiées à la main et seront remplacées :"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAsked(null)}>
              Garder ma formule
            </Button>
            <Button onClick={() => asked && apply(asked)}>Remplacer ces lignes</Button>
          </>
        }
      >
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
          {customisedLines(draft, current).map((label, i) => (
            <li key={i}>{label}</li>
          ))}
        </ul>
        {draft.lines.some((l) => l.added) && <p className="mt-3 text-sm text-ink-muted">Les lignes que vous avez ajoutées restent dans le devis.</p>}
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
      <ol className="space-y-2">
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
              <div className="mt-1.5 grid grid-cols-[4.5rem_minmax(0,1fr)_5.5rem] gap-1.5 sm:grid-cols-[4rem_5.5rem_5.25rem_minmax(0,1fr)]">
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
                <label className="col-span-3 text-xs font-semibold text-ink-muted sm:col-span-1">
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
// 2. Élève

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
] as const;

type TextKey = "name" | "email" | "phone" | "neph" | "guardianName" | "guardianPhone" | "companion";

export type FileFollowUp = Pick<NonNullable<BillingClientChoice["file"]>, "lodged" | "remindersPaused">;

/** « Hébergement et relances »: saved in the student's file at once, whatever becomes of the quote. */
function HousingAndReminders({ studentId, value, canEdit, onChange }: { studentId: string; value: FileFollowUp; canEdit: boolean; onChange: (next: FileFollowUp) => void }) {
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
  const lodge = (lodged: boolean) => () => run(() => situationAction(studentId, "lodged", lodged, false), () => onChange({ ...value, lodged }));
  const pause = (remindersPaused: boolean) => () => run(() => pauseAction(studentId, remindersPaused, false), () => onChange({ ...value, remindersPaused }));
  return (
    <section aria-labelledby="devis-hebergement" className="space-y-2 rounded-xl border border-line p-3">
      <h3 id="devis-hebergement" className="text-sm font-bold text-ink">
        Hébergement et relances
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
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
    </section>
  );
}

export function StudentSection({ draft, setDraft, reading, options, errorOf, say, followUp, canEditFile, onFollowUp }: SectionProps & { followUp: FileFollowUp | null; canEditFile: boolean; onFollowUp: (next: FileFollowUp) => void }) {
  const [compared, setCompared] = useState<QuoteDraft | null>(null);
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
    set(Object.fromEntries(FILE_FIELDS.map(([f]) => [f, file[f] && (overwrite || !draft[f]) ? file[f] : draft[f]])));
    setCompared(null);
    say(overwrite ? "Fiche reprise dans le devis." : "Cases vides complétées depuis la fiche ; vos saisies sont gardées.");
  }
  function compare() {
    const file = withClient(draft, client);
    if (FILE_FIELDS.every(([f]) => !file[f] || file[f] === draft[f])) say("Le devis reprend déjà toute la fiche.");
    else if (conflicts(file).length > 0) setCompared(file);
    else takeBack(file, false);
  }

  return (
    <div className="space-y-3">
      <ClientPicker clients={options.clients} selected={client} onSelect={(choice) => setDraft(choice ? withClient(draft, choice) : { ...draft, clientKind: "manuel", clientRef: "" })} />
      <div className="flex flex-wrap gap-2">
        {client && (
          <Button variant="secondary" onClick={compare} icon={<FileDown className="size-4" aria-hidden />}>
            Reprendre la fiche
          </Button>
        )}
        <Button variant="ghost" onClick={() => setDraft(withClient(draft, null))}>
          Vider les cases
        </Button>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">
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
        <Field id="devis-adresse" label="Adresse" error={errorOf("devis-adresse")} className="sm:col-span-2">
          {({ id, describedBy, invalid }) => (
            <textarea id={id} rows={2} maxLength={300} value={draft.address} onChange={(e) => set({ address: e.target.value })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn(inputStyles, "h-auto py-2")} />
          )}
        </Field>
        {text("phone", "devis-telephone", "Téléphone", { type: "tel", inputMode: "tel" })}
        {text("email", "devis-email", "E-mail", { type: "email", inputMode: "email" })}
        <Field id="devis-permis" label="Permis envisagé" error={errorOf("devis-permis")}>
          {({ id, describedBy, invalid }) => (
            <select id={id} value={draft.licence} onChange={(e) => set({ licence: e.target.value as QuoteDraft["licence"] })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputStyles}>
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
      <Hint>
        {minor === null
          ? "Signataires : connus dès que la date de naissance est renseignée."
          : `Signataires du devis : ${quoteSignersOf(draft, options.today)
              .map((s) => `${s.name || "à renseigner"} (${QUOTE_SIGNER_LABELS[s.role].toLocaleLowerCase("fr")})`)
              .join(", ")}.`}
        {reading.checks.some((c) => c.id === "ants") && " La démarche ANTS sera à confirmer au contrôle."}
      </Hint>
      {client && followUp && <HousingAndReminders key={client.id} studentId={client.id} value={followUp} canEdit={canEditFile} onChange={onFollowUp} />}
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
// 3. Évaluation de départ

export type EvaluationCopy = { id: string; fileName: string };

export function EvaluationSection({ draft, setDraft, reading, options, errorOf, canEvaluate, busy, copy, onCopy }: SectionProps & { canEvaluate: boolean; busy: boolean; /** The paper report joined to the student's file. */ copy: EvaluationCopy | null; onCopy: (copy: EvaluationCopy) => void }) {
  const sheet = chosenClient({ draft, options })?.file?.evaluation ?? null;
  const e = draft.evaluation;
  const none = withClient(draft, null).evaluation;
  const set = (patch: Partial<QuoteDraft["evaluation"]>) => setDraft({ ...draft, evaluation: { ...e, ...patch } });
  return (
    <div className="space-y-3">
      <fieldset className="grid gap-2">
        <legend className="sr-only">Origine de l&apos;évaluation</legend>
        {sheet && (
          <label className={choiceStyles}>
            <input id="devis-evaluation" type="radio" name="origine" checked={e.source === "fiche"} onChange={() => setDraft({ ...draft, evaluation: sheetOf(sheet) })} className={boxStyles} />
            <span>
              Fiche de l&apos;élève · {formatHours(sheet.hours)}{" "}
              <span className="font-normal text-ink-muted">
                {sheet.estimated ? "estimées" : "validées"} le {day(sheet.date)}
                {sheet.evaluator && ` par ${sheet.evaluator}`}
              </span>
            </span>
          </label>
        )}
        <label className={choiceStyles}>
          <input id={sheet ? undefined : "devis-evaluation"} type="radio" name="origine" checked={e.source === "papier"} disabled={sheet !== null} onChange={() => setDraft({ ...draft, evaluation: { ...none, source: "papier" } })} className={boxStyles} />
          <span>
            Compte rendu papier {sheet && <span className="font-normal text-ink-muted">· l&apos;élève a signé sa fiche dans l&apos;application, le contrat la reprend</span>}
          </span>
        </label>
        <label className={choiceStyles}>
          <input type="radio" name="origine" checked={e.source === ""} onChange={() => setDraft({ ...draft, evaluation: none })} className={boxStyles} />
          <span>
            Pas encore faite <span className="font-normal text-ink-muted">· le devis reste en brouillon</span>
          </span>
        </label>
      </fieldset>
      {errorOf("devis-evaluation") && <p className="text-sm font-medium text-danger">{errorOf("devis-evaluation")}</p>}
      {e.source === "papier" && (
        <div className="grid gap-2.5 sm:grid-cols-2">
          <TextField id="devis-evaluation-date" label="Date de l'évaluation" type="date" max={options.today} value={e.date} onChange={(x) => set({ date: x.target.value })} error={errorOf("devis-evaluation-date")} />
          <TextField id="devis-evaluation-heures" label="Volume estimé (heures)" inputMode="decimal" autoComplete="off" value={e.hours} onChange={(x) => set({ hours: x.target.value })} error={errorOf("devis-evaluation-heures")} />
          <TextField id="devis-evaluation-evaluateur" label="Évaluateur" autoComplete="off" maxLength={120} value={e.evaluator} onChange={(x) => set({ evaluator: x.target.value })} error={errorOf("devis-evaluation-evaluateur")} />
          <Support value={e.support} onChange={(support) => set({ support })} />
          <label className={cn(choiceStyles, "sm:col-span-2")}>
            <input id="devis-evaluation-confirmation" type="checkbox" checked={e.confirmed} onChange={(x) => set({ confirmed: x.target.checked })} className={boxStyles} />
            J&apos;ai le compte rendu papier de cette évaluation.
          </label>
          {errorOf("devis-evaluation-confirmation") && <p className="text-sm font-medium text-danger sm:col-span-2">{errorOf("devis-evaluation-confirmation")}</p>}
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-subtle/70 px-3 py-2 text-sm sm:col-span-2">
            <p className="min-w-0 flex-1 basis-48">
              <span className="font-semibold text-ink">Justificatif</span>{" "}
              <span className="break-words text-ink-muted">
                {draft.clientKind !== "eleve" ? "· à joindre une fois l'élève inscrit" : copy ? `· ${copy.fileName}` : "· aucun fichier joint (PDF, JPG ou PNG)"}
              </span>
            </p>
            {draft.clientKind === "eleve" && canEvaluate && (
              <FileActions
                studentId={draft.clientRef}
                documentId={PAPER_EVALUATION_KEY}
                label={PAPER_EVALUATION_LABEL}
                current={copy?.id ?? null}
                download={copy && { href: studentFileHref(draft.clientRef, PAPER_EVALUATION_KEY), name: copy.fileName }}
                locked={null}
                why="Aucun fichier joint."
                onSent={onCopy}
              />
            )}
          </div>
        </div>
      )}
      {e.source === "fiche" && !sheet?.support && <Support value={e.support} onChange={(support) => set({ support })} />}
      {reading.evaluation && <Hint>Ce volume est une estimation. L&apos;heure d&apos;évaluation ne compte pas dans la conduite.</Hint>}
      {canEvaluate && draft.clientKind === "eleve" && e.source !== "fiche" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-subtle/70 px-3 py-2 text-sm text-ink-muted">
          <span className="min-w-0 flex-1 basis-56">Le devis est gardé en brouillon ; la fiche signée s&apos;y rattache au retour.</span>
          <Button type="submit" name="intent" value="evaluation" variant="secondary" disabled={busy} icon={<ClipboardCheck className="size-4" aria-hidden />}>
            Faire l&apos;évaluation
          </Button>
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
                  {category === "evaluation" && " (1 h)"}
                </span>
                {lines.length > 0 && <span className={cn("text-sm tabular-nums", priced ? "text-ink-muted" : "text-danger")}>{!priced ? "tarif à préciser" : total === 0 ? "offert" : `${euros(total)} TTC`}</span>}
              </label>
            </li>
          );
        })}
      </ul>
      <Hint>Cocher une option ajoute sa ligne au devis, la décocher la retire.</Hint>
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
        <Button variant="secondary" onClick={() => setDraft({ ...draft, instalments: null })} icon={<RefreshCw className="size-4" aria-hidden />}>
          Recalculer depuis le total
        </Button>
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
// 6. Permis et volume

export function VolumeSection({ draft, setDraft, reading, options, errorOf }: SectionProps) {
  const formula = options.formulas.find((f) => f.id === draft.formulaId);
  const minimum = formula?.tracks.length ? legalMinimumOf(formula.gearbox ?? (draft.licence === "b_auto" ? "automatique" : "manuelle")).hours : null;
  const driving = draft.lines.find((l) => l.category === "conduite");
  const estimated = reading.evaluation?.hours ?? null;
  const gap = estimated === null ? null : Math.round((reading.drivingHours - estimated) * 100) / 100;
  const rows = [
    ["Permis envisagé", draft.licence ? QUOTE_LICENCE_LABELS[draft.licence] : "À choisir (section Élève)"],
    ["Minimum réglementaire", minimum === null ? "Sans objet pour cette formule" : formatHours(minimum)],
    ["Estimé par l'évaluation", estimated === null ? "Évaluation à rattacher" : formatHours(estimated)],
    ["Conduite incluse, reprise au contrat", formatHours(reading.drivingHours)],
    ["Écart avec l'évaluation", gap === null ? "—" : gap === 0 ? "Aucun" : `${gap > 0 ? "+" : "−"} ${formatHours(Math.abs(gap))}`],
  ];
  return (
    <div className="space-y-3">
      <dl className="divide-y divide-line rounded-xl border border-line text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-4 px-3 py-2">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="font-semibold text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <TextField
        id="devis-heures"
        label="Heures de conduite du devis"
        inputMode="decimal"
        autoComplete="off"
        disabled={!driving}
        value={driving?.quantity ?? ""}
        onChange={(e) => setDraft({ ...draft, lines: draft.lines.map((l) => (l === driving ? { ...l, quantity: e.target.value } : l)) })}
        error={errorOf("devis-heures")}
        hint={driving ? `Modifie la quantité de « ${driving.label} » : le prix et les échéances suivent.` : "Aucune ligne de conduite : choisissez une formule ou ajoutez une ligne de ce type."}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Financement et conditions

/** Same wording as the contract's step 2. */
const DISCOUNTS: Array<[QuoteDraft["discount"], string]> = [
  ["", "Aucune"],
  ["dossier", "Frais de dossier offerts"],
  ["parrainage", "Remise parrainage"],
];

export function FundingSection({ draft, setDraft, options, errorOf, canDiscount }: SectionProps & { canDiscount: boolean }) {
  const set = (patch: Partial<QuoteDraft>) => setDraft({ ...draft, ...patch });
  const company = draft.funding === "entreprise";
  const named = company || draft.funding === "opco" || draft.funding === "aide_locale";
  const companyField = (name: keyof QuoteDraft["company"], id: string, label: string, extra: object = {}) => (
    <TextField id={id} label={label} autoComplete="off" maxLength={300} value={draft.company[name]} onChange={(e) => set({ company: { ...draft.company, [name]: e.target.value } })} error={errorOf(id)} {...extra} />
  );
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      <Field label="Financement" className={named ? undefined : "sm:col-span-2"}>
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
          {companyField("address", "devis-entreprise-adresse", "Adresse de l'entreprise", { className: "sm:col-span-2" })}
        </>
      )}
      {draft.funding !== "sans_tiers" && (
        <p className="text-sm text-ink-muted sm:col-span-2">
          {company ? "L'entreprise signe aussi le devis, sur place. L'élève reste le bénéficiaire." : "Le financeur ne signe pas le devis : son accord se suit à part."}
        </p>
      )}
      <TextField id="devis-emission" label="Date d'émission" type="date" max={options.today} value={draft.issuedOn} onChange={(e) => set({ issuedOn: e.target.value })} error={errorOf("devis-emission")} />
      <TextField id="devis-validite" label="Validité (jours)" inputMode="numeric" autoComplete="off" value={draft.validity} onChange={(e) => set({ validity: e.target.value })} error={errorOf("devis-validite")} hint={`${QUOTE_VALIDITY_MIN_DAYS} jours au moins.`} />
      <Field id="devis-remise" label="Remise" error={errorOf("devis-remise")} hint={canDiscount ? undefined : "Accordée par le gérant."} className="sm:col-span-2">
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
      <Field id="devis-note" label="Note imprimée" error={errorOf("devis-note")} className="sm:col-span-2">
        {({ id, describedBy, invalid }) => (
          <textarea id={id} rows={3} maxLength={1000} value={draft.note} onChange={(e) => set({ note: e.target.value })} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn(inputStyles, "h-auto py-2")} />
        )}
      </Field>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. Contrôle avant création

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
                      <input type="checkbox" checked={draft.confirmed.includes(check.key)} onChange={(e) => confirm(check.key, e.target.checked)} className={cn(boxStyles, "mt-0.5")} />
                      <span>
                        {check.message} <span className="text-ink-muted">Je confirme.</span>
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
