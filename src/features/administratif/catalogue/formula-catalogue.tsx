"use client";

import { Package, Pencil, Plus, Trash2 } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { formatVatRate, toEuros } from "@/lib/billing-amounts";
import { formatCurrency } from "@/lib/format";
import type { CatalogueFormula } from "@/lib/types";
import { draftFromLine, LinesEditor, previewTotals, type LineDraft } from "../lines-editor";
import { TotalsSummary } from "../totals";
import { INITIAL_FORMULA_STATE, type FormulaActionState } from "./action-state";
import { deleteFormulaAction, saveFormulaAction } from "./actions";

type PackageChoice = { id: string; name: string; active: boolean };

type CatalogueProps = { formulas: CatalogueFormula[]; packages: PackageChoice[]; defaultVatRate: number };

/**
 * The formulas proposed by "Ajouter une formule" on quotes and invoices: each one is a list of
 * lines (désignation, quantité, prix unitaire HT, TVA), often the detail of a package of the
 * school. Edited in place; documents already issued keep their own copy of the lines.
 */
export function FormulaCatalogue({ formulas, packages, defaultVatRate }: CatalogueProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<FormulaActionState | null>(null);
  const newButtonRef = useRef<HTMLButtonElement>(null);

  function closeEditor(result?: FormulaActionState) {
    const id = editing;
    setEditing(null);
    if (result) setNotice(result);
    // Back on the button that opened the editor ("Nouvelle formule" once a formula is deleted).
    requestAnimationFrame(() => {
      const edit = id && id !== "new" ? document.querySelector<HTMLElement>(`[data-formula="${result?.formulaId ?? id}"] [data-edit]`) : null;
      (edit ?? newButtonRef.current)?.focus();
    });
  }

  return (
    <div className="space-y-4">
      {notice?.status === "success" && <Alert tone="success">{notice.message}</Alert>}
      {notice?.status === "error" && (
        <Alert tone="danger" role="alert">
          {notice.message}
        </Alert>
      )}

      {editing === "new" ? (
        <FormulaEditor packages={packages} defaultVatRate={defaultVatRate} onDone={closeEditor} />
      ) : (
        <Button
          ref={newButtonRef}
          variant="secondary"
          icon={<Plus className="size-4" aria-hidden />}
          onClick={() => {
            setNotice(null);
            setEditing("new");
          }}
          disabled={editing !== null}
        >
          Nouvelle formule
        </Button>
      )}

      {formulas.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-muted">
          Aucune formule pour l&apos;instant. Créez-en une par forfait : elles seront proposées sur chaque devis.
        </p>
      ) : (
        <ul className="space-y-3" aria-label="Formules du catalogue">
          {formulas.map((formula) =>
            editing === formula.id ? (
              <li key={formula.id} data-formula={formula.id}>
                <FormulaEditor formula={formula} packages={packages} defaultVatRate={defaultVatRate} onDone={closeEditor} />
              </li>
            ) : (
              <li key={formula.id} data-formula={formula.id} className="rounded-2xl border border-line p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <h3 className="font-bold text-ink">{formula.name}</h3>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                      {formula.packageId && (
                        <Badge tone="brand" icon={Package}>
                          {packages.find((p) => p.id === formula.packageId)?.name ?? "Forfait"}
                        </Badge>
                      )}
                      <span>
                        {formula.lines.length} {formula.lines.length > 1 ? "lignes" : "ligne"}
                      </span>
                    </p>
                  </div>
                  <p className="text-right">
                    <span className="block text-lg font-extrabold text-ink tabular-nums">{formatCurrency(toEuros(formula.totals.totalTtc))}</span>
                    <span className="block text-xs text-ink-subtle tabular-nums">
                      {formatCurrency(toEuros(formula.totals.totalHt))} HT
                    </span>
                  </p>
                  <Button
                    data-edit
                    variant="ghost"
                    size="md"
                    icon={<Pencil className="size-4" aria-hidden />}
                    onClick={() => {
                      setNotice(null);
                      setEditing(formula.id);
                    }}
                    disabled={editing !== null}
                    aria-label={`Modifier la formule ${formula.name}`}
                  >
                    <span aria-hidden>Modifier</span>
                  </Button>
                </div>
                <details className="group mt-2">
                  <summary className="inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-brand">Voir les lignes</summary>
                  <ul className="mt-1 divide-y divide-line text-sm">
                    {formula.lines.map((line, i) => (
                      <li key={i} className="flex flex-wrap justify-between gap-x-4 py-2">
                        <span className="text-ink">
                          {line.quantity > 1 && <span className="font-semibold tabular-nums">{line.quantity} × </span>}
                          {line.label}
                        </span>
                        <span className="text-ink-muted tabular-nums">
                          {formatCurrency(toEuros(line.unitPriceHt))} HT · TVA {formatVatRate(line.vatRate)} ·{" "}
                          <span className="font-semibold text-ink">{formatCurrency(toEuros(line.totalTtc))}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

type EditorProps = {
  formula?: CatalogueFormula;
  packages: PackageChoice[];
  defaultVatRate: number;
  onDone: (result?: FormulaActionState) => void;
};

function FormulaEditor({ formula, packages, defaultVatRate, onDone }: EditorProps) {
  const [state, formAction] = useActionState(saveFormulaAction, INITIAL_FORMULA_STATE);
  const [deleteState, deleteAction] = useActionState(deleteFormulaAction, INITIAL_FORMULA_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  useFocusAfterError(formRef, state);
  const keySeq = useRef(0);
  const newKey = () => `f${++keySeq.current}`;
  const [name, setName] = useState(formula?.name ?? "");
  const [packageId, setPackageId] = useState(formula?.packageId ?? "");
  const [lines, setLines] = useState<LineDraft[]>(() =>
    formula ? formula.lines.map((l, i) => draftFromLine(l, `f-init-${i}`)) : [{ key: "f-init-0", label: "", quantity: "1", unit: "", vat: String(defaultVatRate) }],
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const linesId = useId();
  const titleId = useId();
  const errors = state.status === "error" ? state.fieldErrors : undefined;

  // Focus the name when the editor opens.
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.focus(), []);

  // Saved or deleted: close the editor and show the result in the list.
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (state.status === "success") done.current(state);
  }, [state]);
  useEffect(() => {
    if (deleteState.status === "success") done.current(deleteState);
  }, [deleteState]);

  return (
    <>
      <form
        ref={formRef}
        key={state.attempt ?? 0}
        action={formAction}
        noValidate
        aria-labelledby={titleId}
        className="space-y-4 rounded-2xl border border-brand/30 bg-brand-soft/40 p-4 sm:p-5"
      >
        <h3 id={titleId} className="font-bold text-ink">
          {formula ? `Modifier « ${formula.name} »` : "Nouvelle formule"}
        </h3>
        {formula && <input type="hidden" name="id" value={formula.id} />}
        {state.status === "error" && (
          <Alert tone="danger" role="alert">
            {state.message}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            ref={nameRef}
            label="Nom de la formule"
            name="name"
            required
            maxLength={80}
            autoComplete="off"
            placeholder="Formule B AAC manuelle 20 h"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={errors?.name}
          />
          <Field label="Forfait correspondant" error={errors?.packageId} hint="Facultatif : le forfait de l'élève que cette formule détaille.">
            {({ id, describedBy, invalid }) => (
              <select
                id={id}
                name="packageId"
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                value={packageId}
                onChange={(e) => setPackageId(e.target.value)}
                className={inputStyles}
              >
                <option value="">Aucun</option>
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.active ? "" : " (plus proposé)"}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <div>
          <h4 id={linesId} className="mb-2 text-sm font-semibold text-ink">
            Lignes
          </h4>
          {errors?.lines && (
            <p className="mb-2 text-sm font-medium text-danger" role="alert">
              {errors.lines}
            </p>
          )}
          <LinesEditor lines={lines} onChange={setLines} newKey={newKey} defaultVatRate={defaultVatRate} errors={errors} labelledBy={linesId} />
        </div>
        <TotalsSummary totals={previewTotals(lines)} emphasis={false} className="rounded-xl bg-surface p-3 sm:ml-auto sm:max-w-xs" />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          {formula && (
            <Button variant="danger-ghost" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setConfirmDelete(true)} className="sm:mr-auto">
              Supprimer
            </Button>
          )}
          <Button variant="ghost" onClick={() => onDone()} className={formula ? undefined : "sm:ml-auto"}>
            Annuler
          </Button>
          <SubmitButton pendingLabel="Enregistrement…">{formula ? "Enregistrer la formule" : "Ajouter au catalogue"}</SubmitButton>
        </div>
      </form>

      {formula && (
        <Dialog
          open={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          title={`Supprimer « ${formula.name} » ?`}
          description="Elle ne sera plus proposée sur les nouveaux devis. Les devis et factures déjà émis gardent leurs lignes."
        >
          {/* Its own form: the editor's form stays untouched (and its save button does not spin). */}
          <form action={deleteAction} className="space-y-4">
            <input type="hidden" name="id" value={formula.id} />
            {deleteState.status === "error" && (
              <Alert tone="danger" role="alert">
                {deleteState.message}
              </Alert>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                Garder
              </Button>
              <SubmitButton variant="danger" pendingLabel="Suppression…">
                Supprimer la formule
              </SubmitButton>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
