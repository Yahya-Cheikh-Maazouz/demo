"use client";

import { FilePlus2, ListPlus, NotebookPen, ReceiptText, Settings } from "lucide-react";
import Link from "next/link";
import { useActionState, useId, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { QUOTE_LICENCE_LABELS, QUOTE_VALIDITY_MIN_DAYS, toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateShort, formatHours } from "@/lib/format";
import type { BillingClientChoice, BillingFormOptions, CatalogueFormula } from "@/lib/types";
import { ClientPicker } from "../client-picker";
import { draftFromLine, LinesEditor, previewTotals, type LineDraft } from "../lines-editor";
import { TotalsSummary } from "../totals";
import { INITIAL_DOCUMENT_FORM_STATE } from "./action-state";
import { createDocumentAction } from "./actions";

type DocumentFormProps = {
  kind: "devis" | "facture";
  options: BillingFormOptions;
  /** Student opened from elsewhere (?eleve=…). */
  preselectedClientId?: string;
  /** Quote prepared from the student's signed starting evaluation (« Préparer le devis », ?depuis=evaluation). */
  evaluationPrefill?: EvaluationPrefill;
  /** Link to the identity settings when it is incomplete (the gérant only). */
  canEditIdentity: boolean;
};

/**
 * « Préparer le devis » from the student's signed starting evaluation: the catalogue formula
 * matching the package (getEvaluationQuoteSuggestion) is preselected, the staff may switch to
 * another one. Built on the server (features/evaluation/staff/quote-prefill.ts).
 */
export type EvaluationPrefill = {
  /** Licence categories of the evaluation's template ("B", "A1 / A2"…): « Formation au permis B ». */
  licence: string;
  /** "15/10/2026": the day the student took the evaluation. */
  evaluatedOn: string;
  /** " — Léa Fontaine" for a minor (like the catalogue's quotes), else "". */
  titleSuffix: string;
  /** Hours the evaluation retained: the school's validation, else the package of the signed sheet. */
  hours: number;
  /** Text of the info alert: who signed and when, the range, the package and the formula. */
  summary: string;
  /** The formula preselected; null when the catalogue has none with driving lessons. */
  formula: { id: string; hours: number; exact: boolean } | null;
  /** Catalogue formulas that fit the evaluation (licence, training, gearbox, hours from the estimate up): listed first. */
  matchingFormulaIds: string[];
  /** Catalogue formulas at the legal minimum of their licence: marked « minimum légal » in the list. */
  legalMinimumFormulaIds: string[];
  /** Without a formula: one driving-lessons line of `hours` at the catalogue's price for this gearbox. */
  gearbox: "manuelle" | "automatique" | null;
};

/** Key prefix of the lines that come from the evaluation: switching formula replaces them. */
const EVALUATION_KEY = "evaluation";

/** « Formation au permis B — forfait 35 h (évaluation de départ du 15/10/2026) ». */
function evaluationTitle(prefill: EvaluationPrefill, hours: number | null): string {
  const volume = hours !== null ? ` — forfait ${formatHours(hours)}` : "";
  return `Formation au permis ${prefill.licence}${volume} (évaluation de départ du ${prefill.evaluatedOn})${prefill.titleSuffix}`;
}

/** Driving hours of a formula: "… 35 h" in its name, else its driving-lessons lines; null without any. */
function drivingHours(formula: CatalogueFormula): number | null {
  const named = /(\d+(?:[.,]\d+)?)\s*h(?:eures?)?\b/i.exec(formula.name);
  if (named) return Number(named[1].replace(",", "."));
  const lessons = formula.lines.filter((l) => /le[cç]on de conduite/i.test(l.label));
  return lessons.length > 0 ? lessons.reduce((sum, l) => sum + l.quantity, 0) : null;
}

/** The lines of a formula, keyed as coming from the evaluation. */
function evaluationFormulaLines(formula: CatalogueFormula): LineDraft[] {
  return formula.lines.map((line, i) => draftFromLine(line, `${EVALUATION_KEY}-${formula.id}-${i}`));
}

/**
 * Without any formula with driving lessons: the catalogue's lesson line for the gearbox (its price
 * and VAT), with the retained hours. Without any lesson line at all, the price is left to type.
 */
function evaluationLine(options: BillingFormOptions, prefill: EvaluationPrefill): LineDraft {
  const gearbox = prefill.gearbox;
  const lessons = [...options.formulas, ...options.pricingFormulas].flatMap((f) => f.lines).filter((l) => /le[cç]on de conduite/i.test(l.label));
  const source = (gearbox ? lessons.find((l) => l.label.toLowerCase().includes(gearbox)) : undefined) ?? lessons[0];
  if (!source) return { key: EVALUATION_KEY, label: "Leçon de conduite", quantity: String(prefill.hours), unit: "", vat: String(options.defaultVatRate) };
  return draftFromLine({ label: source.label, quantity: prefill.hours, unitPriceHt: source.unitPriceHt, vatRate: source.vatRate }, EVALUATION_KEY);
}

/**
 * New quote or invoice: the client (a student whose details are filled in, or typed by hand),
 * the date, the lines (formulas of the catalogue and free lines), the validity of a quote and a
 * note. Totals are previewed as you type; the API computes the real amounts.
 */
export function DocumentForm({ kind, options, preselectedClientId, evaluationPrefill, canEditIdentity }: DocumentFormProps) {
  const isQuote = kind === "devis";
  const [state, formAction] = useActionState(createDocumentAction, INITIAL_DOCUMENT_FORM_STATE);
  // « Préparer le devis »: the formulas that fit the evaluation first, the others after (the
  // legal minimums marked as such); the gérant keeps the free choice.
  const matchingIds = new Set(evaluationPrefill?.matchingFormulaIds ?? []);
  const legalMinimumIds = new Set(evaluationPrefill?.legalMinimumFormulaIds ?? []);
  const evaluationGroups = [
    { label: "Correspondant à l'évaluation", formulas: options.formulas.filter((f) => matchingIds.has(f.id)) },
    { label: matchingIds.size > 0 ? "Autres formules" : "Formules détaillées", formulas: options.formulas.filter((f) => !matchingIds.has(f.id)) },
    { label: "Forfaits et packs d'heures (tarifs)", formulas: options.pricingFormulas },
  ];
  const formRef = useRef<HTMLFormElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  useFocusAfterError(formRef, state, undefined, alertRef);

  const initialClient = options.clients.find((c) => c.kind === "eleve" && c.id === preselectedClientId) ?? null;
  const [client, setClient] = useState<BillingClientChoice | null>(initialClient);
  const [name, setName] = useState(initialClient?.name ?? "");
  const [address, setAddress] = useState(initialClient?.address ?? "");
  const [email, setEmail] = useState(initialClient?.email ?? "");
  const [phone, setPhone] = useState(initialClient?.phone ?? "");
  const [birthDate, setBirthDate] = useState(initialClient?.birthDate ?? "");
  const [licence, setLicence] = useState<string>(initialClient?.licence ?? "");
  const [issuedOn, setIssuedOn] = useState(options.today);
  const catalogue = [...options.formulas, ...options.pricingFormulas];
  // « Préparer le devis »: the suggested formula's lines, or one driving-lessons line without it.
  const suggestedId = evaluationPrefill?.formula?.id ?? null;
  const suggestedFormula = suggestedId ? (catalogue.find((f) => f.id === suggestedId) ?? null) : null;
  const initialTitle = evaluationPrefill
    ? evaluationTitle(evaluationPrefill, suggestedFormula && evaluationPrefill.formula ? evaluationPrefill.formula.hours : evaluationPrefill.hours)
    : "";
  const [evaluationFormulaId, setEvaluationFormulaId] = useState(suggestedFormula?.id ?? "");
  const [evaluationAutoTitle, setEvaluationAutoTitle] = useState(initialTitle);
  const [title, setTitle] = useState(initialTitle);
  const [lines, setLines] = useState<LineDraft[]>(() =>
    evaluationPrefill ? (suggestedFormula ? evaluationFormulaLines(suggestedFormula) : [evaluationLine(options, evaluationPrefill)]) : [],
  );
  const [validity, setValidity] = useState(String(options.defaultQuoteValidityDays));
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState("");
  const [formulaId, setFormulaId] = useState("");
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const keySeq = useRef(0);
  const newKey = () => `l${++keySeq.current}`;

  const linesHeadingId = useId();
  const pickerHintId = useId();
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const totals = previewTotals(lines);

  function selectClient(choice: BillingClientChoice | null) {
    setClient(choice);
    if (choice) {
      setName(choice.name);
      setAddress(choice.address);
      setEmail(choice.email ?? "");
      setPhone(choice.phone ?? "");
      setBirthDate(choice.birthDate ?? "");
      setLicence(choice.licence ?? "");
    }
  }

  /** Another formula for the evaluation's quote: it replaces the lines of the previous one (the other lines stay). */
  function switchEvaluationFormula(id: string) {
    const formula = catalogue.find((f) => f.id === id);
    if (!formula || !evaluationPrefill) return;
    const added = evaluationFormulaLines(formula);
    setEvaluationFormulaId(formula.id);
    setLines((current) => [...added, ...current.filter((line) => !line.key.startsWith(EVALUATION_KEY))]);
    const nextTitle = evaluationTitle(evaluationPrefill, drivingHours(formula));
    // A title typed by hand is kept.
    if (!title.trim() || title === evaluationAutoTitle) setTitle(nextTitle);
    setEvaluationAutoTitle(nextTitle);
  }

  function addFormula() {
    const formula = [...options.formulas, ...options.pricingFormulas].find((f) => f.id === formulaId);
    if (!formula) return;
    const added = formula.lines.map((line) => draftFromLine(line, newKey()));
    setLines((current) => [...current, ...added]);
    setFocusKey(added[0]?.key ?? null);
    if (!title.trim()) setTitle(formula.name);
    setFormulaId("");
  }

  const minDate = isQuote ? undefined : (options.lastInvoiceDay ?? undefined);
  const blocked = !options.identityComplete;
  // Only when blocked: SubmitButton also disables the other submit buttons while one is pending.
  const blockedProps = blocked ? { disabled: true } : {};
  const fixedError = state.status === "error" && state.message && state.code !== "champs";

  return (
    <form
      ref={formRef}
      key={state.attempt ?? 0}
      action={formAction}
      noValidate
      aria-describedby={blocked ? "identite-incomplete" : undefined}
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
    >
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="clientKind" value={client ? client.kind : "manuel"} />
      <input type="hidden" name="clientRef" value={client ? client.id : ""} />
      {isQuote && evaluationPrefill && <input type="hidden" name="source" value="evaluation" />}

      <div className="grid min-w-0 items-start gap-6 2xl:grid-cols-2">
        {blocked && (
          <Alert
            tone="warning"
            className="2xl:col-span-full"
            title="L'identité de l'auto-école est incomplète"
            action={
              canEditIdentity ? (
                <Link href="/gestion/reglages#identite" className={buttonStyles({ variant: "secondary" })}>
                  <Settings className="size-4" aria-hidden />
                  Compléter l&apos;identité
                </Link>
              ) : undefined
            }
          >
            <span id="identite-incomplete">
              Raison sociale, SIRET, agrément et coordonnées sont imprimés sur chaque {isQuote ? "devis" : "facture"}.{" "}
              {canEditIdentity ? "Complétez-les une fois dans les réglages." : "Demandez au gérant de les compléter dans les réglages."}
            </span>
          </Alert>
        )}
        {fixedError && (
          <div ref={alertRef} tabIndex={-1} className="outline-none 2xl:col-span-full">
            <Alert tone="danger" role="alert">
              {state.message}
            </Alert>
          </div>
        )}
        {state.status === "error" && state.code === "champs" && (
          <Alert tone="danger" role="alert" className="2xl:col-span-full">
            {state.message}
          </Alert>
        )}

        <Card>
          <CardHeader title="Client" description="Choisissez un élève ou un prospect : son nom, son adresse, son e-mail et son téléphone sont repris." />
          <CardBody className="space-y-4">
            <ClientPicker clients={options.clients} selected={client} onSelect={selectClient} error={errors?.client} hintId={pickerHintId} />
            <p id={pickerHintId} className="-mt-2 text-sm text-ink-subtle">
              {client ? "Vous pouvez encore corriger ses coordonnées ci-dessous pour ce document." : "Personne qui n'est pas dans la liste, entreprise, financeur… : saisissez-la à la main."}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Nom du client"
                name="clientName"
                required
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
                error={errors?.["client.name"]}
                maxLength={120}
                className="sm:col-span-2"
              />
              <Field label="Adresse du client" required error={errors?.["client.address"]} hint="Rue, puis code postal et ville, sur deux lignes." className="sm:col-span-2">
                {({ id, describedBy, invalid }) => (
                  <textarea
                    id={id}
                    name="clientAddress"
                    rows={2}
                    required
                    maxLength={300}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className={cn(inputStyles, "h-auto min-h-24 py-3")}
                  />
                )}
              </Field>
              <TextField
                label="E-mail"
                name="clientEmail"
                type="email"
                inputMode="email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={errors?.["client.email"]}
              />
              <TextField
                label="Téléphone"
                name="clientPhone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                error={errors?.["client.phone"]}
              />
              {isQuote && (
                <>
                  <TextField
                    label="Date de naissance"
                    name="clientBirthDate"
                    type="date"
                    max={options.today}
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    error={errors?.["client.birthDate"]}
                  />
                  <Field label="Permis envisagé" error={errors?.["client.licence"]}>
                    {({ id, describedBy, invalid }) => (
                      <select
                        id={id}
                        name="clientLicence"
                        value={licence}
                        onChange={(e) => setLicence(e.target.value)}
                        aria-describedby={describedBy}
                        aria-invalid={invalid || undefined}
                        className={inputStyles}
                      >
                        <option value="">Non précisé</option>
                        {Object.entries(QUOTE_LICENCE_LABELS).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                </>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Détails" description="Ajoutez une formule du catalogue, puis ajustez ou complétez les lignes." />
          <CardBody className="space-y-5">
            {evaluationPrefill && (
              <>
                <Alert tone="info" title="Préparé d'après l'évaluation de départ signée par l'élève">
                  {evaluationPrefill.summary} Vérifiez les lignes et les prix avant d&apos;enregistrer, puis envoyez le devis à l&apos;élève
                  pour signature : une fois signé, vous pourrez le convertir en facture.
                </Alert>
                {catalogue.length > 0 && (
                  <div className="rounded-2xl border border-line p-4">
                    <Field
                      label="Formule du devis"
                      hint="Une seule formule parmi celles du catalogue. En changer remplace ses lignes ; les lignes ajoutées à la main sont gardées."
                    >
                      {({ id, describedBy }) => (
                        <select
                          id={id}
                          aria-describedby={describedBy}
                          value={evaluationFormulaId}
                          onChange={(e) => switchEvaluationFormula(e.target.value)}
                          className={inputStyles}
                        >
                          {evaluationFormulaId === "" && (
                            <option value="">{`Leçons de conduite seules (${formatHours(evaluationPrefill.hours)})`}</option>
                          )}
                          {evaluationGroups
                            .filter((group) => group.formulas.length > 0)
                            .map((group) => (
                              <optgroup key={group.label} label={group.label}>
                                {group.formulas.map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {`${f.name}${f.id === suggestedId ? " (suggérée par l'évaluation)" : ""}${legalMinimumIds.has(f.id) ? " (minimum légal)" : ""} · ${formatCurrency(toEuros(f.totals.totalTtc))} TTC`}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                        </select>
                      )}
                    </Field>
                  </div>
                )}
              </>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Date d'émission"
                name="issuedOn"
                type="date"
                required
                value={issuedOn}
                min={minDate}
                max={options.today}
                onChange={(e) => setIssuedOn(e.target.value)}
                error={errors?.issuedOn}
                hint={
                  !isQuote && options.lastInvoiceDay
                    ? `Au plus tôt le ${formatDateShort(`${options.lastInvoiceDay}T12:00:00Z`)}, date de la dernière facture : la numérotation suit l'ordre chronologique.`
                    : undefined
                }
              />
              <TextField
                label="Titre"
                name="title"
                required
                autoComplete="off"
                maxLength={120}
                placeholder="Formule B AAC manuelle 20 h"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                error={errors?.title}
                hint="Imprimé au-dessus des lignes. Repris de la première formule ajoutée."
              />
            </div>

            <div className="rounded-2xl bg-subtle/70 p-4">
              <Field label="Ajouter une formule" hint="Les lignes et les prix viennent du catalogue des formules et des tarifs de l'auto-école (Réglages).">
                {({ id, describedBy }) => (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      id={id}
                      aria-describedby={describedBy}
                      value={formulaId}
                      onChange={(e) => setFormulaId(e.target.value)}
                      className={cn(inputStyles, "min-w-0 sm:flex-1")}
                    >
                      <option value="">Choisir une formule…</option>
                      {[
                        { label: "Formules détaillées", formulas: options.formulas },
                        { label: "Forfaits et packs d'heures (tarifs)", formulas: options.pricingFormulas },
                      ]
                        .filter((group) => group.formulas.length > 0)
                        .map((group) => (
                          <optgroup key={group.label} label={group.label}>
                            {group.formulas.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name} · {formatCurrency(toEuros(f.totals.totalTtc))} TTC
                              </option>
                            ))}
                          </optgroup>
                        ))}
                    </select>
                    <Button variant="secondary" size="lg" onClick={addFormula} disabled={!formulaId} icon={<ListPlus className="size-4" aria-hidden />}>
                      Ajouter
                    </Button>
                  </div>
                )}
              </Field>
            </div>

            <div>
              <h3 id={linesHeadingId} className="mb-3 text-sm font-semibold text-ink">
                Lignes du {isQuote ? "devis" : "document"} <span className="font-normal text-ink-subtle">({lines.length})</span>
              </h3>
              {errors?.lines && (
                <p className="mb-3 text-sm font-medium text-danger" role="alert">
                  {errors.lines}
                </p>
              )}
              {lines.length === 0 && (
                <p className="mb-2 rounded-2xl border border-dashed border-line-strong px-4 py-5 text-center text-sm text-ink-muted">
                  Aucune ligne pour l&apos;instant : ajoutez une formule ou une ligne libre.
                </p>
              )}
              <LinesEditor
                lines={lines}
                onChange={(next) => {
                  setLines(next);
                  setFocusKey(null);
                }}
                newKey={newKey}
                defaultVatRate={options.defaultVatRate}
                errors={errors}
                labelledBy={linesHeadingId}
                focusKey={focusKey}
              />
            </div>

            {isQuote && (
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Validité du devis (jours)"
                  name="validityDays"
                  inputMode="numeric"
                  required
                  value={validity}
                  onChange={(e) => setValidity(e.target.value)}
                  error={errors?.validityDays}
                  hint={`${QUOTE_VALIDITY_MIN_DAYS} jours au moins, ${options.defaultQuoteValidityDays} par défaut (Réglages). Après, le devis passe « Expiré ».`}
                />
              </div>
            )}

            {showNote || note ? (
              <Field label="Note" error={errors?.note} hint="Imprimée sous les totaux (conditions, précisions…). 1 000 caractères au plus.">
                {({ id, describedBy, invalid }) => (
                  <textarea
                    id={id}
                    name="note"
                    rows={3}
                    maxLength={1000}
                    ref={noteRef}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className={cn(inputStyles, "h-auto min-h-24 py-3")}
                  />
                )}
              </Field>
            ) : (
              <Button
                variant="ghost"
                onClick={() => {
                  setShowNote(true);
                  // Opened to type in it: focus it once rendered.
                  requestAnimationFrame(() => noteRef.current?.focus());
                }} icon={<NotebookPen className="size-4" aria-hidden />} className="-ml-2">
                Ajouter une note
              </Button>
            )}
          </CardBody>
        </Card>
      </div>

      <aside aria-label="Récapitulatif" className="lg:sticky lg:top-8">
        <Card>
          <CardHeader
            title={isQuote ? "Récapitulatif du devis" : "Récapitulatif de la facture"}
            description={`${lines.length} ${lines.length > 1 ? "lignes" : "ligne"} · aperçu calculé ligne par ligne`}
            icon={isQuote ? <FilePlus2 className="size-5" aria-hidden /> : <ReceiptText className="size-5" aria-hidden />}
          />
          <CardBody>
            <TotalsSummary totals={totals} />
            <div className="mt-6 flex flex-col gap-2">
              {isQuote ? (
                <>
                  <SubmitButton name="intent" value="emettre" size="lg" fullWidth {...blockedProps} pendingLabel="Création…">
                    Créer le devis
                  </SubmitButton>
                  <SubmitButton name="intent" value="brouillon" variant="secondary" fullWidth {...blockedProps} pendingLabel="Enregistrement…">
                    Enregistrer en brouillon
                  </SubmitButton>
                  <p className="mt-1 text-sm text-ink-subtle">Le devis reçoit son numéro. Vous pourrez ensuite le déposer pour signature, le télécharger ou en faire un contrat.</p>
                </>
              ) : (
                <>
                  <SubmitButton name="intent" value="emettre" size="lg" fullWidth {...blockedProps} pendingLabel="Émission…">
                    Émettre la facture
                  </SubmitButton>
                  <p className="mt-1 text-sm text-ink-subtle">
                    Une facture émise reçoit le numéro suivant et ne se modifie plus : en cas d&apos;erreur, elle s&apos;annule par un avoir.
                  </p>
                </>
              )}
            </div>
          </CardBody>
        </Card>
      </aside>
    </form>
  );
}
