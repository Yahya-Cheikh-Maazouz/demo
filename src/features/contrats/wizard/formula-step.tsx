"use client";

// Step 3 « Formule & prix »: a formula of the catalogue compatible with the student's track and
// gearbox (the others stay visible with the reason), or the custom formula; its lines copied into
// the contract and editable (unit, « Conduite »), the totals HT / TVA / TTC, the alert when the
// driving hours are below the evaluated hours (two ways out), the unit prices outside the package
// and the cancellation rule.

import { useActionState, useId, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { CircleCheck, Loader2, PencilRuler, Plus, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { TotalsSummary } from "@/features/administratif/totals";
import { centsToInput, formatVatRate, parseEuros, parseQuantity, quantityToInput, toEuros, VAT_RATES } from "@/lib/billing-amounts";
import { cancellationText, contractLines, drivingHoursOf, LINE_UNIT_LABELS, LINE_UNITS, UNIT_PRICE_KINDS, UNIT_PRICE_LABELS } from "@/lib/contract-rules";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDate, formatHours, formatTime } from "@/lib/format";
import type { ContractDetail, ContractFormulaChoice, LineUnit, TrainingContract, UnitPriceKind } from "@/lib/types";
import { INITIAL_CONTRACT_STATE } from "../action-state";
import { chooseFormulaAction, resolveHoursGapAction, saveFormulaStepAction } from "../actions";
import { rubricAnchor } from "../meta";
import { ActionMessage, StepActions, useFocusOnError } from "./form-bits";
import { SubSection } from "./step-frame";

type FormulaStepProps = {
  contract: TrainingContract;
  choices: ContractFormulaChoice[];
  defaults: ContractDetail["defaults"];
  editable: boolean;
  previousHref: string | null;
};

export function FormulaStep({ contract, choices, defaults, editable, previousHref }: FormulaStepProps) {
  const rubric = contract.completeness.rubrics.find((r) => r.id === "formule");
  return (
    <div className="space-y-8">
      {rubric && !rubric.complete && contract.status === "brouillon" && (
        <Alert tone="warning" title="À compléter pour le contrat">
          <ul className="list-disc space-y-0.5 pl-5">
            {rubric.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Alert>
      )}
      <FormulaChoices contract={contract} choices={choices} editable={editable} />
      {contract.hoursGap && <HoursGap contract={contract} editable={editable} />}
      {contract.formula ? (
        // Fresh lines when the server changed them: another formula, or the complement of the hours alert.
        <LinesForm key={linesRevision(contract)} contract={contract} defaults={defaults} editable={editable} previousHref={previousHref} />
      ) : (
        <Alert tone="info" title="Choisissez une formule pour continuer">
          Ses prestations seront copiées dans le contrat : vous pourrez les ajuster pour cet élève sans changer le catalogue.
        </Alert>
      )}
    </div>
  );
}

/**
 * Changes when the API changed the lines on its own (formula retained, complement added), not when
 * the office saved them from this form: the form keeps its state and its confirmation then.
 */
function linesRevision(contract: TrainingContract): string {
  const formula = contract.formula!;
  const complements = formula.lines.filter((l) => l.label.startsWith("Heures de conduite complémentaires")).length;
  return `${formula.formulaId ?? "personnalisee"}-${complements}`;
}

// ---------------------------------------------------------------------------
// Formula cards

function FormulaCardButton({ value, selected, disabled, children }: { value: string; selected: boolean; disabled: boolean; children: ReactNode }) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get("formulaId") === value;
  return (
    <button
      type="submit"
      name="formulaId"
      value={value}
      disabled={disabled || pending}
      aria-busy={mine || undefined}
      className={cn(
        "group relative flex h-full w-full flex-col items-start gap-2 rounded-2xl border p-4 text-left transition-[border-color,background-color,box-shadow]",
        selected ? "border-brand bg-brand-soft/60 ring-2 ring-brand" : "border-line-strong bg-surface hover:border-brand/50 hover:bg-subtle",
        "disabled:cursor-not-allowed",
        disabled && !selected && "opacity-60",
      )}
    >
      {mine && <Loader2 className="absolute top-4 right-4 size-4 animate-spin text-brand" aria-hidden />}
      {children}
    </button>
  );
}

function FormulaChoices({ contract, choices, editable }: { contract: TrainingContract; choices: ContractFormulaChoice[]; editable: boolean }) {
  const [state, formAction] = useActionState(chooseFormulaAction, INITIAL_CONTRACT_STATE);
  const { formRef, alertRef } = useFocusOnError(state);
  const compatible = choices.filter((c) => c.compatible);
  const others = choices.filter((c) => !c.compatible && c.formula.tracks.length > 0);
  const selectedId = contract.formula ? (contract.formula.formulaId ?? "personnalisee") : null;
  const evaluated = contract.evaluation?.hours ?? null;
  const headingId = useId();

  return (
    <SubSection
      id={rubricAnchor("formule")}
      title="Choisir la formule"
      description={
        <>
          Formules actives du catalogue pour la {contract.training.profile === "B" ? "formation B traditionnelle" : contract.training.profile === "AAC" ? "conduite accompagnée (AAC)" : "conduite supervisée (CS)"}, boîte{" "}
          {contract.training.gearbox}.{contract.formula && " Choisir une autre formule remplace les prestations du contrat."}
        </>
      }
    >
      <form ref={formRef} action={formAction} aria-labelledby={headingId}>
        <span id={headingId} className="sr-only">
          Formules proposées
        </span>
        <input type="hidden" name="contractId" value={contract.id} />
        <ActionMessage state={state} alertRef={alertRef} className="mb-4" />
        <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {compatible.map(({ formula, cheapest, belowEvaluation }) => {
            const selected = selectedId === formula.id;
            return (
              <li key={formula.id}>
                <FormulaCardButton value={formula.id} selected={selected} disabled={!editable || selected}>
                  <span className="flex w-full flex-wrap items-center gap-1.5 pr-5">
                    {formula.code && (
                      <span className="rounded-md bg-ink px-1.5 py-0.5 text-[0.6875rem] font-bold tracking-wider text-surface uppercase">{formula.code}</span>
                    )}
                    {selected && (
                      <Badge tone="brand" icon={CircleCheck}>
                        Retenue
                      </Badge>
                    )}
                    {cheapest && (
                      <Badge tone="info" icon={Sparkles}>
                        La moins chère
                      </Badge>
                    )}
                  </span>
                  <span className="font-bold text-ink">{formula.name}</span>
                  {formula.description && <span className="text-sm text-ink-muted">{formula.description}</span>}
                  <span className="mt-auto flex w-full flex-wrap items-end justify-between gap-2 pt-1">
                    <span className="text-sm font-semibold text-ink-muted tabular-nums">{formatHours(formula.drivingHours)} de conduite</span>
                    <span className="text-xl font-extrabold tracking-[-0.02em] text-ink tabular-nums">{formatCurrency(toEuros(formula.totals.totalTtc))}</span>
                  </span>
                  {belowEvaluation && evaluated !== null && (
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-warning">
                      <TriangleAlert className="size-4 shrink-0" aria-hidden />
                      Moins que les {formatHours(evaluated)} évaluées
                    </span>
                  )}
                </FormulaCardButton>
              </li>
            );
          })}
          <li>
            <FormulaCardButton value="personnalisee" selected={selectedId === "personnalisee"} disabled={!editable || selectedId === "personnalisee"}>
              <span className="flex flex-wrap items-center gap-1.5 pr-5">
                <PencilRuler className="size-4 text-brand" aria-hidden />
                {selectedId === "personnalisee" && (
                  <Badge tone="brand" icon={CircleCheck}>
                    Retenue
                  </Badge>
                )}
              </span>
              <span className="font-bold text-ink">Formule personnalisée</span>
              <span className="text-sm text-ink-muted">Saisir les prestations et les tarifs à la main, pour un cas particulier.</span>
            </FormulaCardButton>
          </li>
        </ul>
        {compatible.length === 0 && (
          <Alert tone="warning" className="mt-3" title="Aucune formule active ne correspond à cette formation">
            Créez-en une dans le catalogue (Réglages, Offres et tarifs), ou utilisez la formule personnalisée.
          </Alert>
        )}
      </form>

      {others.length > 0 && (
        <details className="group rounded-2xl border border-line bg-subtle/40">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-ink">
            <span>
              Autres formules du catalogue ({others.length}) : non compatibles avec la formation de l&apos;élève
            </span>
            <span aria-hidden className="text-ink-subtle transition-transform group-open:rotate-90">
              ›
            </span>
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            {others.map(({ formula, reason }) => (
              <li key={formula.id} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <span className="font-semibold text-ink-muted">
                  {formula.name}
                  {formula.code && <span className="ml-1.5 text-xs font-bold text-ink-subtle">{formula.code}</span>}
                </span>
                <span className="text-sm text-ink-subtle sm:text-right">{reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </SubSection>
  );
}

// ---------------------------------------------------------------------------
// Hours alert

function HoursGap({ contract, editable }: { contract: TrainingContract; editable: boolean }) {
  const gap = contract.hoursGap!;
  const [state, formAction] = useActionState(resolveHoursGapAction, INITIAL_CONTRACT_STATE);
  const { formRef, alertRef } = useFocusOnError(state);
  const [ack, setAck] = useState(false);
  const ackId = useId();
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};

  if (gap.resolved && gap.acknowledgement) {
    return (
      <Alert tone="info" icon={TriangleAlert} title="Formule gardée malgré l'écart d'heures">
        {gap.message} Confirmé par {gap.acknowledgement.by} le {formatDate(gap.acknowledgement.at)} à {formatTime(gap.acknowledgement.at)}. Rappelé à l&apos;étape 5.
      </Alert>
    );
  }
  return (
    <section aria-labelledby={`${ackId}-titre`} className="rounded-2xl border border-warning/30 bg-warning-soft p-4 sm:p-5">
      <div className="flex gap-3">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h3 id={`${ackId}-titre`} className="font-bold text-ink">
              La formule couvre moins d&apos;heures que l&apos;évaluation
            </h3>
            <p className="mt-0.5 text-sm text-ink-muted">{gap.message}</p>
          </div>
          <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-3">
            <input type="hidden" name="contractId" value={contract.id} />
            <ActionMessage state={state} alertRef={alertRef} />
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface p-3.5">
                <p className="text-sm font-semibold text-ink">Ajouter le complément</p>
                <p className="mt-0.5 text-sm text-ink-muted">
                  Une ligne de {formatHours(gap.complement.hours)} au tarif de l&apos;heure supplémentaire, soit {formatCurrency(toEuros(gap.complement.totalTtc))} TTC.
                </p>
                <SubmitButton name="decision" value="complement" className="mt-3 w-full sm:w-auto" disabled={!editable} icon={<Plus className="size-4" aria-hidden />}>
                  Ajouter un complément de {formatHours(gap.missingHours)}
                </SubmitButton>
              </div>
              <div className="rounded-xl border border-line bg-surface p-3.5">
                <p className="text-sm font-semibold text-ink">Garder la formule</p>
                <label htmlFor={ackId} className="mt-1 flex cursor-pointer items-start gap-2.5 text-sm text-ink-muted">
                  <input
                    id={ackId}
                    type="checkbox"
                    name="ack"
                    value="1"
                    checked={ack}
                    onChange={(e) => setAck(e.target.checked)}
                    disabled={!editable}
                    aria-invalid={errors.ack ? true : undefined}
                    aria-describedby={errors.ack ? `${ackId}-erreur` : undefined}
                    className="mt-0.5 size-5 shrink-0 accent-brand"
                  />
                  Je confirme garder une formule inférieure aux heures évaluées : l&apos;élève en est informé. Votre nom et la date sont enregistrés.
                </label>
                {errors.ack && (
                  <p id={`${ackId}-erreur`} className="mt-1 text-sm font-semibold text-danger">
                    {errors.ack}
                  </p>
                )}
                <SubmitButton name="decision" value="garder" variant="secondary" className="mt-3 w-full sm:w-auto" disabled={!editable || !ack}>
                  Garder la formule
                </SubmitButton>
              </div>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Lines, unit prices, cancellation

type LineDraft = { key: string; label: string; quantity: string; unit: LineUnit; price: string; vat: string; driving: boolean };

const cellInput = cn(inputStyles, "h-11 px-3 text-base sm:text-sm");

function LinesForm({
  contract,
  defaults,
  editable,
  previousHref,
}: {
  contract: TrainingContract;
  defaults: ContractDetail["defaults"];
  editable: boolean;
  previousHref: string | null;
}) {
  const [state, formAction] = useActionState(saveFormulaStepAction, INITIAL_CONTRACT_STATE);
  const { formRef, alertRef } = useFocusOnError(state);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const formula = contract.formula!;
  const custom = formula.formulaId === null;
  const counter = useRef(0);
  const newKey = () => `l${++counter.current}`;

  const [name, setName] = useState(formula.name);
  const [lines, setLines] = useState<LineDraft[]>(() =>
    formula.lines.map((l, index) => ({
      key: `initiale-${index}`,
      label: l.label,
      quantity: quantityToInput(l.quantity),
      unit: l.unit,
      price: centsToInput(l.unitPriceHt),
      vat: String(l.vatRate),
      driving: l.driving,
    })),
  );
  const [prices, setPrices] = useState<Record<UnitPriceKind, string>>(() => {
    const out = {} as Record<UnitPriceKind, string>;
    for (const kind of UNIT_PRICE_KINDS) {
      const value = contract.unitPrices.find((u) => u.kind === kind) ?? defaults.unitPrices.find((u) => u.kind === kind);
      out[kind] = value ? centsToInput(value.priceTtc) : "";
    }
    return out;
  });
  const [notice, setNotice] = useState(String(contract.cancellationRule.noticeHours));
  const [text, setText] = useState(contract.cancellationRule.text);
  const listId = useId();

  const preview = contractLines(
    lines.map((l) => ({
      label: l.label,
      quantity: parseQuantity(l.quantity) ?? 0,
      unit: l.unit,
      unitPriceHt: parseEuros(l.price) ?? 0,
      vatRate: Number(l.vat) || 0,
      driving: l.driving,
    })),
  );
  const driving = drivingHoursOf(lines.map((l) => ({ quantity: parseQuantity(l.quantity) ?? 0, driving: l.driving })));
  const evaluated = contract.evaluation?.hours ?? null;
  const update = (key: string, patch: Partial<LineDraft>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const payload = JSON.stringify({
    ...(custom ? { name } : {}),
    lines: lines.map((l) => ({ label: l.label, quantity: l.quantity, unit: l.unit, unitPriceHt: l.price, vatRate: l.vat, driving: l.driving })),
    unitPrices: UNIT_PRICE_KINDS.map((kind) => ({ kind, priceTtc: prices[kind] })),
    cancellationRule: { noticeHours: notice, text },
  });

  return (
    <form ref={formRef} key={state.attempt ?? 0} action={formAction} className="space-y-8" noValidate>
      <input type="hidden" name="contractId" value={contract.id} />
      <input type="hidden" name="payload" value={payload} />
      <ActionMessage state={state} alertRef={alertRef} />

      <SubSection
        title="Prestations du contrat"
        description="Copie propre au contrat : modifier le catalogue ne la change pas. Les heures de conduite sont la somme des lignes cochées « Conduite »."
      >
        {custom && (
          <Field label="Nom de la formule" error={errors.name} required className="max-w-xl">
            {({ id, describedBy, invalid }) => (
              <input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} disabled={!editable} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputStyles} />
            )}
          </Field>
        )}
        <p id={listId} className="sr-only">
          Lignes du contrat
        </p>
        {lines.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-muted">Aucune prestation : ajoutez-en une.</p>
        ) : (
          <ol aria-labelledby={listId} className="space-y-3">
            {lines.map((line, i) => {
              const err = (field: string) => errors[`lines.${i}.${field}`];
              const n = i + 1;
              const ttc = preview.lines[i]?.totalTtc ?? 0;
              return (
                <li key={line.key} className="rounded-2xl border border-line bg-subtle/40 p-3.5 sm:p-4">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <label htmlFor={`${line.key}-label`} className="mb-1 block text-xs font-semibold text-ink-muted">
                        Article 3.{n} · Désignation
                      </label>
                      <input
                        id={`${line.key}-label`}
                        value={line.label}
                        onChange={(e) => update(line.key, { label: e.target.value })}
                        maxLength={120}
                        disabled={!editable}
                        aria-invalid={err("label") ? true : undefined}
                        aria-describedby={err("label") ? `${line.key}-label-err` : undefined}
                        placeholder="Leçons de conduite"
                        className={cellInput}
                      />
                      {err("label") && (
                        <p id={`${line.key}-label-err`} className="mt-1 text-xs font-semibold text-danger">
                          {err("label")}
                        </p>
                      )}
                    </div>
                    {editable && (
                      <Button
                        variant="danger-ghost"
                        size="md"
                        className="mt-5 shrink-0 px-3"
                        onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}
                        icon={<Trash2 className="size-4" aria-hidden />}
                      >
                        <span className="sr-only sm:not-sr-only">Retirer</span>
                        <span className="sr-only"> la ligne {n}</span>
                      </Button>
                    )}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3 xl:grid-cols-[5.5rem_8.5rem_7rem_6rem_minmax(0,1fr)]">
                    <div>
                      <label htmlFor={`${line.key}-qty`} className="mb-1 block text-xs font-semibold text-ink-muted">
                        Quantité
                      </label>
                      <input
                        id={`${line.key}-qty`}
                        value={line.quantity}
                        onChange={(e) => update(line.key, { quantity: e.target.value })}
                        inputMode="decimal"
                        disabled={!editable}
                        aria-invalid={err("quantity") ? true : undefined}
                        aria-describedby={err("quantity") ? `${line.key}-qty-err` : undefined}
                        className={cn(cellInput, "tabular-nums")}
                      />
                      {err("quantity") && (
                        <p id={`${line.key}-qty-err`} className="mt-1 text-xs font-semibold text-danger">
                          {err("quantity")}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor={`${line.key}-unit`} className="mb-1 block text-xs font-semibold text-ink-muted">
                        Unité
                      </label>
                      <select
                        id={`${line.key}-unit`}
                        value={line.unit}
                        onChange={(e) => update(line.key, { unit: e.target.value as LineUnit, driving: e.target.value === "heure" ? line.driving : false })}
                        disabled={!editable}
                        aria-invalid={err("unit") ? true : undefined}
                        aria-describedby={err("unit") ? `${line.key}-unit-err` : undefined}
                        className={cn(cellInput, "pr-7")}
                      >
                        {LINE_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {LINE_UNIT_LABELS[u]}
                          </option>
                        ))}
                      </select>
                      {err("unit") && (
                        <p id={`${line.key}-unit-err`} className="mt-1 text-xs font-semibold text-danger">
                          {err("unit")}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor={`${line.key}-price`} className="mb-1 block text-xs font-semibold text-ink-muted">
                        Prix unit. HT (€)
                      </label>
                      <input
                        id={`${line.key}-price`}
                        value={line.price}
                        onChange={(e) => update(line.key, { price: e.target.value })}
                        inputMode="decimal"
                        placeholder="45,00"
                        disabled={!editable}
                        aria-invalid={err("unitPriceHt") ? true : undefined}
                        aria-describedby={err("unitPriceHt") ? `${line.key}-price-err` : undefined}
                        className={cn(cellInput, "tabular-nums")}
                      />
                      {err("unitPriceHt") && (
                        <p id={`${line.key}-price-err`} className="mt-1 text-xs font-semibold text-danger">
                          {err("unitPriceHt")}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor={`${line.key}-vat`} className="mb-1 block text-xs font-semibold text-ink-muted">
                        TVA
                      </label>
                      <select
                        id={`${line.key}-vat`}
                        value={line.vat}
                        onChange={(e) => update(line.key, { vat: e.target.value })}
                        disabled={!editable}
                        aria-invalid={err("vatRate") ? true : undefined}
                        className={cn(cellInput, "pr-7")}
                      >
                        {VAT_RATES.map((rate) => (
                          <option key={rate} value={rate}>
                            {formatVatRate(rate)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2 flex flex-wrap items-end justify-between gap-3 sm:col-span-2 xl:col-span-1">
                      <label
                        className={cn(
                          "flex h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold",
                          line.driving ? "border-brand/40 bg-brand-soft/60 text-ink" : "border-line-strong bg-surface text-ink-muted",
                          line.unit !== "heure" ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={line.driving}
                          onChange={(e) => update(line.key, { driving: e.target.checked })}
                          disabled={!editable || line.unit !== "heure"}
                          className="size-4.5 accent-brand"
                        />
                        Conduite
                        <span className="sr-only">, ligne {n}</span>
                      </label>
                      <p className="text-right text-sm text-ink-muted">
                        <span className="block text-xs font-semibold">Total TTC</span>
                        <span className="text-base font-bold text-ink tabular-nums">{formatCurrency(toEuros(ttc))}</span>
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {editable && (
          <Button
            variant="secondary"
            icon={<Plus className="size-4" aria-hidden />}
            onClick={() => setLines((all) => [...all, { key: newKey(), label: "", quantity: "1", unit: "prestation", price: "", vat: "2000", driving: false }])}
          >
            Ajouter une prestation
          </Button>
        )}

        <div className="grid gap-4 rounded-2xl border border-line p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:p-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Heures de conduite du contrat</p>
            <p className="text-3xl font-extrabold tracking-[-0.03em] text-ink tabular-nums">{formatHours(driving)}</p>
            {evaluated !== null && (
              <p className={cn("flex items-center gap-1.5 text-sm font-semibold", driving < evaluated ? "text-warning" : "text-success")}>
                {driving < evaluated ? <TriangleAlert className="size-4" aria-hidden /> : <CircleCheck className="size-4" aria-hidden />}
                {driving < evaluated ? `${formatHours(evaluated - driving)} de moins que l'évaluation (${formatHours(evaluated)})` : `Couvre les ${formatHours(evaluated)} évaluées`}
              </p>
            )}
          </div>
          <TotalsSummary totals={preview.totals} />
        </div>
      </SubSection>

      <SubSection
        title="Tarifs unitaires hors forfait"
        description="Prix TTC appliqués au-delà du forfait, repris des réglages et modifiables pour ce contrat."
        aside={
          <Link href="/gestion/reglages#tarifs-hors-forfait" className="inline-flex h-11 items-center rounded-xl px-3 text-sm font-semibold text-brand hover:bg-brand-soft">
            Tarifs par défaut
          </Link>
        }
      >
        <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
          {UNIT_PRICE_KINDS.map((kind) => (
            <Field key={kind} label={UNIT_PRICE_LABELS[kind]} hint="En euros TTC." error={errors[`unitPrices.${kind}`]} required>
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  value={prices[kind]}
                  onChange={(e) => setPrices({ ...prices, [kind]: e.target.value })}
                  inputMode="decimal"
                  disabled={!editable}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={cn(inputStyles, "tabular-nums")}
                />
              )}
            </Field>
          ))}
        </div>
      </SubSection>

      <SubSection title="Annulation et absence" description="Préremplies depuis les règles de réservation (article 5.1 du contrat).">
        <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
          <Field label="Délai de prévenance (h)" error={errors["cancellationRule.noticeHours"]} required>
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                type="number"
                min={0}
                max={168}
                value={notice}
                onChange={(e) => setNotice(e.target.value)}
                disabled={!editable}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={cn(inputStyles, "tabular-nums")}
              />
            )}
          </Field>
          <Field
            label="Conditions de facturation"
            error={errors["cancellationRule.text"]}
            required
            labelAside={
              editable && /^\d{1,3}$/.test(notice) ? (
                <button type="button" onClick={() => setText(cancellationText(Number(notice)))} className="text-sm font-semibold text-brand hover:underline">
                  Reprendre le texte type
                </button>
              ) : undefined
            }
            hint={`Règle de l'auto-école : annulation gratuite jusqu'à ${defaults.cancellationRule.noticeHours} h avant.`}
          >
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={5}
                maxLength={1500}
                disabled={!editable}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                className={cn(inputStyles, "h-auto min-h-32 py-3 leading-relaxed")}
              />
            )}
          </Field>
        </div>
      </SubSection>

      {editable && <StepActions previousHref={previousHref} next="paiement" />}
    </form>
  );
}
