"use client";

import { Car, ChevronLeft, ChevronRight, CircleCheck, CirclePause, Cog, Copy, GraduationCap, Package, Pencil, Plus, Power, PowerOff, Search, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { formatVatRate, toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { quantityLabel } from "@/lib/contract-rules";
import { formatCurrency, formatHours } from "@/lib/format";
import type { CatalogueFormula, TrainingGearbox, TrainingProfile } from "@/lib/types";
import { previewTotals } from "../lines-editor";
import { TotalsSummary } from "../totals";
import { INITIAL_FORMULA_STATE, type FormulaActionState } from "./action-state";
import { deleteFormulaAction, formulaRowAction, saveFormulaAction } from "./actions";
import { emptyFormulaLine, FormulaLinesEditor, formulaDraftFromLine, previewDrivingHours, type FormulaLineDraft } from "./formula-lines-editor";

type PackageChoice = { id: string; name: string; active: boolean };

type CatalogueProps = { formulas: CatalogueFormula[]; packages: PackageChoice[]; defaultVatRate: number };

const TRACKS: Array<{ value: TrainingProfile; label: string; short: string }> = [
  { value: "B", label: "B traditionnelle", short: "B" },
  { value: "AAC", label: "AAC (conduite accompagnée)", short: "AAC" },
  { value: "CS", label: "CS (conduite supervisée)", short: "CS" },
];

const GEARBOX_LABELS: Record<TrainingGearbox, string> = { manuelle: "Manuelle", automatique: "Automatique" };

type TrackFilter = "toutes" | TrainingProfile | "hors_formation";
type StateFilter = "toutes" | "actives" | "inactives";
const PAGE_SIZE = 6;

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

function matches(formula: CatalogueFormula, query: string, track: TrackFilter, state: StateFilter): boolean {
  if (state === "actives" && !formula.active) return false;
  if (state === "inactives" && formula.active) return false;
  if (track === "hors_formation" && formula.tracks.length > 0) return false;
  if (track !== "toutes" && track !== "hors_formation" && !formula.tracks.includes(track)) return false;
  const q = normalize(query.trim());
  return !q || normalize(`${formula.name} ${formula.code} ${formula.description}`).includes(q);
}

/** « 31 formules », « 1 formule ». */
const formulasLabel = (n: number) => `${n} ${n > 1 ? "formules" : "formule"}`;

/**
 * The formula catalogue (« Offres & tarifs »): each formula has a code, the tracks and gearbox it
 * is sold for, an active flag and lines with their unit and « Conduite » flag; its driving hours
 * are the sum of those lines. Active formulas are proposed on new quotes and contracts. Edited in
 * place, duplicated, deactivated; documents and contracts already created keep their own copy.
 */
export function FormulaCatalogue({ formulas, packages, defaultVatRate }: CatalogueProps) {
  const [editingId, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<FormulaActionState | null>(null);
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const [track, setTrack] = useState<TrackFilter>("toutes");
  const [stateFilter, setStateFilter] = useState<StateFilter>("toutes");
  const [page, setPage] = useState(1);
  const filtersId = useId();

  // Duplicate / deactivate / reactivate, from the list. A copy opens in the editor.
  const [rowState, rowAction] = useActionState(formulaRowAction, INITIAL_FORMULA_STATE);
  const [handledRow, setHandledRow] = useState(rowState);
  if (rowState !== handledRow) {
    setHandledRow(rowState);
    setNotice(rowState);
    if (rowState.status === "success" && rowState.code === "duplique" && rowState.formulaId) setEditing(rowState.formulaId);
  }

  // « Supprimer » (from the editor). Handled here: the deleted formula leaves the list, and its
  // editor with it, in the same render as the result.
  const [deleteState, deleteAction] = useActionState(deleteFormulaAction, INITIAL_FORMULA_STATE);
  const [handledDelete, setHandledDelete] = useState(deleteState);
  if (deleteState !== handledDelete) {
    setHandledDelete(deleteState);
    if (deleteState.status === "success") {
      setNotice(deleteState);
      setEditing(null);
    }
  }
  useEffect(() => {
    if (deleteState.status === "success") newButtonRef.current?.focus();
  }, [deleteState]);

  // A formula deleted meanwhile (another tab) no longer holds the editor.
  const editing = editingId === "new" || formulas.some((f) => f.id === editingId) ? editingId : null;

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

  const active = formulas.filter((f) => f.active).length;
  const training = formulas.filter((f) => f.tracks.length > 0).length;
  const shown = formulas.filter((f) => f.id === editing || matches(f, query, track, stateFilter));
  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const editingPosition = editing && editing !== "new" ? shown.findIndex((f) => f.id === editing) : -1;
  const currentPage = editingPosition >= 0 ? Math.floor(editingPosition / PAGE_SIZE) + 1 : Math.min(page, pageCount);
  const pageShown = shown.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const filtered = query.trim() !== "" || track !== "toutes" || stateFilter !== "toutes";

  return (
    <div className="space-y-4">
      {notice?.status === "success" && <Alert tone="success">{notice.message}</Alert>}
      {notice?.status === "error" && (
        <Alert tone="danger" role="alert">
          {notice.message}
        </Alert>
      )}

      <dl className="grid grid-cols-3 gap-2 sm:max-w-lg">
        {[
          { label: "Formules", value: formulas.length },
          { label: "Actives", value: active },
          { label: "De formation", value: training },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl bg-subtle/70 px-3 py-2.5">
            <dt className="text-xs font-semibold text-ink-muted">{stat.label}</dt>
            <dd className="text-xl font-extrabold text-ink tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        {editing === "new" ? null : (
          <Button
            ref={newButtonRef}
            variant="secondary"
            icon={<Plus className="size-4" aria-hidden />}
            onClick={() => {
              setNotice(null);
              setEditing("new");
            }}
            disabled={editing !== null}
            className="shrink-0 self-start lg:order-last lg:ml-auto lg:self-end"
          >
            Nouvelle formule
          </Button>
        )}
        <div role="search" aria-labelledby={filtersId} className="grid flex-1 gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_10rem] lg:max-w-3xl">
          <h3 id={filtersId} className="sr-only">
            Filtrer le catalogue
          </h3>
          <Field label="Rechercher une formule">
            {({ id, describedBy }) => (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
                <input
                  id={id}
                  type="search"
                  aria-describedby={describedBy}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Nom ou code, par exemple B20"
                  autoComplete="off"
                  className={cn(inputStyles, "pl-10")}
                />
              </div>
            )}
          </Field>
          <Field label="Filière">
            {({ id }) => (
            <select id={id} value={track} onChange={(e) => { setTrack(e.target.value as TrackFilter); setPage(1); }} className={inputStyles}>
                <option value="toutes">Toutes</option>
                {TRACKS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
                <option value="hors_formation">Hors formation</option>
              </select>
            )}
          </Field>
          <Field label="État">
            {({ id }) => (
            <select id={id} value={stateFilter} onChange={(e) => { setStateFilter(e.target.value as StateFilter); setPage(1); }} className={inputStyles}>
                <option value="toutes">Toutes</option>
                <option value="actives">Actives</option>
                <option value="inactives">Inactives</option>
              </select>
            )}
          </Field>
        </div>
      </div>

      {editing === "new" && <FormulaEditor packages={packages} defaultVatRate={defaultVatRate} onDone={closeEditor} deleteAction={deleteAction} deleteState={deleteState} />}

      <p role="status" className="text-sm text-ink-muted">
        {filtered ? `${formulasLabel(shown.length)} sur ${formulas.length}` : `${formulasLabel(formulas.length)}, dont ${active} ${active > 1 ? "actives" : "active"}`}
        {" · "}les formules actives sont proposées sur les nouveaux devis et contrats.
      </p>

      {formulas.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-muted">
          Aucune formule pour l&apos;instant. Créez-en une par forfait : elles seront proposées sur chaque devis et chaque contrat.
        </p>
      ) : shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-muted">
          Aucune formule ne correspond à ces filtres.
        </p>
      ) : (
        <ul className="space-y-3" aria-label="Formules du catalogue">
          {pageShown.map((formula) =>
            editing === formula.id ? (
              <li key={formula.id} data-formula={formula.id}>
                <FormulaEditor
                  formula={formula}
                  packages={packages}
                  defaultVatRate={defaultVatRate}
                  onDone={closeEditor}
                  deleteAction={deleteAction}
                  deleteState={deleteState}
                />
              </li>
            ) : (
              <FormulaItem
                key={formula.id}
                formula={formula}
                packageName={formula.packageId ? (packages.find((p) => p.id === formula.packageId)?.name ?? "Forfait") : null}
                locked={editing !== null}
                rowAction={rowAction}
                onEdit={() => {
                  setNotice(null);
                  setEditing(formula.id);
                }}
              />
            ),
          )}
        </ul>
      )}

      {shown.length > PAGE_SIZE && (
        <nav aria-label="Pagination du catalogue" className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <p aria-live="polite" className="text-sm font-medium text-ink-muted">
            Page {currentPage} sur {pageCount}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage(currentPage - 1)}
              disabled={currentPage === 1 || editing !== null}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line-strong px-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ChevronLeft className="size-4" aria-hidden />
              Précédente
            </button>
            <button
              type="button"
              onClick={() => setPage(currentPage + 1)}
              disabled={currentPage === pageCount || editing !== null}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line-strong px-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Suivante
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        </nav>
      )}

      <p className="flex items-start gap-2.5 rounded-2xl border border-line bg-subtle/60 p-4 text-sm text-ink-muted">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
        <span>
          <strong className="font-semibold text-ink">Historique protégé.</strong> Modifier, désactiver ou supprimer une formule ne change pas les devis,
          factures et contrats déjà créés : ils gardent leur copie des lignes et des prix.
        </span>
      </p>
    </div>
  );
}

function FormulaItem({
  formula,
  packageName,
  locked,
  rowAction,
  onEdit,
}: {
  formula: CatalogueFormula;
  packageName: string | null;
  locked: boolean;
  rowAction: (formData: FormData) => void;
  onEdit: () => void;
}) {
  const titleId = useId();
  return (
    <li data-formula={formula.id} aria-labelledby={titleId} className={cn("rounded-2xl border border-line p-4", !formula.active && "bg-subtle/50")}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {formula.code && (
              <span className="rounded-md border border-line-strong px-1.5 py-0.5 text-xs font-bold tracking-wide text-ink-muted tabular-nums">
                <span className="sr-only">Code </span>
                {formula.code}
              </span>
            )}
            <h3 id={titleId} className={cn("font-bold", formula.active ? "text-ink" : "text-ink-muted")}>
              {formula.name}
            </h3>
          </div>
          {formula.description && <p className="mt-1 text-sm text-ink-muted">{formula.description}</p>}
          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
            {formula.active ? (
              <Badge tone="success" icon={CircleCheck}>
                Active
              </Badge>
            ) : (
              <Badge tone="neutral" icon={CirclePause}>
                Inactive
              </Badge>
            )}
            {formula.tracks.length > 0 ? (
              <Badge tone="brand" icon={GraduationCap}>
                {formula.tracks.join(" · ")}
              </Badge>
            ) : (
              <Badge tone="neutral">Hors formation</Badge>
            )}
            {formula.gearbox && (
              <Badge tone="neutral" icon={Cog}>
                {GEARBOX_LABELS[formula.gearbox]}
              </Badge>
            )}
            {formula.drivingHours > 0 && (
              <Badge tone="info" icon={Car}>
                {formatHours(formula.drivingHours)} de conduite
              </Badge>
            )}
            {packageName && (
              <Badge tone="brand" icon={Package}>
                {packageName}
              </Badge>
            )}
            <span className="px-1">
              {formula.lines.length} {formula.lines.length > 1 ? "lignes" : "ligne"}
            </span>
          </p>
        </div>
        <p className="text-right">
          <span className="block text-lg font-extrabold text-ink tabular-nums">{formatCurrency(toEuros(formula.totals.totalTtc))}</span>
          <span className="block text-xs text-ink-subtle tabular-nums">{formatCurrency(toEuros(formula.totals.totalHt))} HT</span>
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            data-edit
            variant="secondary"
            icon={<Pencil className="size-4" aria-hidden />}
            onClick={onEdit}
            disabled={locked}
            aria-label={`Modifier la formule ${formula.name}`}
          >
            <span aria-hidden>Modifier</span>
          </Button>
          <form action={rowAction} className="contents">
            <input type="hidden" name="id" value={formula.id} />
            <SubmitButton
              name="intent"
              value="dupliquer"
              variant="ghost"
              icon={<Copy className="size-4" aria-hidden />}
              pendingLabel="Copie…"
              {...(locked ? { disabled: true } : {})}
              aria-label={`Dupliquer la formule ${formula.name}`}
            >
              <span aria-hidden>Dupliquer</span>
            </SubmitButton>
            <SubmitButton
              name="intent"
              value={formula.active ? "desactiver" : "reactiver"}
              variant="ghost"
              icon={formula.active ? <PowerOff className="size-4" aria-hidden /> : <Power className="size-4" aria-hidden />}
              pendingLabel="Enregistrement…"
              {...(locked ? { disabled: true } : {})}
              aria-label={`${formula.active ? "Désactiver" : "Réactiver"} la formule ${formula.name}`}
            >
              <span aria-hidden>{formula.active ? "Désactiver" : "Réactiver"}</span>
            </SubmitButton>
          </form>
        </div>
        <details className="group ml-auto open:ml-0 open:basis-full">
          <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-lg text-sm font-semibold text-brand">Voir les lignes</summary>
          <ul className="mt-1 divide-y divide-line text-sm">
            {formula.lines.map((line, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                <span className="flex flex-wrap items-center gap-2 text-ink">
                  <span>{line.label}</span>
                  <span className="text-ink-muted tabular-nums">· {quantityLabel(line.quantity, line.unit)}</span>
                  {line.driving && (
                    <Badge tone="info" icon={Car}>
                      Conduite
                    </Badge>
                  )}
                </span>
                <span className="text-ink-muted tabular-nums">
                  {formatCurrency(toEuros(line.unitPriceHt))} HT · TVA {formatVatRate(line.vatRate)} ·{" "}
                  <span className="font-semibold text-ink">{formatCurrency(toEuros(line.totalTtc))}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </li>
  );
}

type EditorProps = {
  formula?: CatalogueFormula;
  packages: PackageChoice[];
  defaultVatRate: number;
  onDone: (result?: FormulaActionState) => void;
  /** Owned by the catalogue (see FormulaCatalogue). */
  deleteAction: (formData: FormData) => void;
  deleteState: FormulaActionState;
};

function FormulaEditor({ formula, packages, defaultVatRate, onDone, deleteAction, deleteState }: EditorProps) {
  const [state, formAction] = useActionState(saveFormulaAction, INITIAL_FORMULA_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  useFocusAfterError(formRef, state);
  const keySeq = useRef(0);
  const newKey = () => `f${++keySeq.current}`;
  const [name, setName] = useState(formula?.name ?? "");
  const [code, setCode] = useState(formula?.code ?? "");
  const [description, setDescription] = useState(formula?.description ?? "");
  const [tracks, setTracks] = useState<TrainingProfile[]>(formula?.tracks ?? []);
  const [gearbox, setGearbox] = useState<string>(formula?.gearbox ?? "");
  const [active, setActive] = useState(formula?.active ?? true);
  const [packageId, setPackageId] = useState(formula?.packageId ?? "");
  const [lines, setLines] = useState<FormulaLineDraft[]>(() =>
    formula ? formula.lines.map((l, i) => formulaDraftFromLine(l, `f-init-${i}`)) : [emptyFormulaLine("f-init-0", defaultVatRate)],
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const linesId = useId();
  const titleId = useId();
  const tracksId = useId();
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const drivingHours = previewDrivingHours(lines);
  const missingDriving = tracks.length > 0 && drivingHours <= 0;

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

  return (
    <>
      <form
        ref={formRef}
        key={state.attempt ?? 0}
        action={formAction}
        noValidate
        aria-labelledby={titleId}
        className="space-y-5 rounded-2xl border border-brand/30 bg-brand-soft/40 p-4 sm:p-5"
      >
        <div>
          <p className="eyebrow">Catalogue</p>
          <h3 id={titleId} className="mt-1 font-bold text-ink">
            {formula ? `Modifier « ${formula.name} »` : "Nouvelle formule"}
          </h3>
          <p className="mt-0.5 text-sm text-ink-muted">Ses lignes alimentent les prochains devis et contrats.</p>
        </div>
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
          <TextField
            label="Code interne"
            name="code"
            maxLength={12}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="B20"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            error={errors?.code}
            hint="Court et unique : lettres, chiffres ou tirets."
          />
          <TextField
            label="Description"
            name="description"
            maxLength={160}
            autoComplete="off"
            placeholder="Code, dossier, évaluation et 20 heures de conduite"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            error={errors?.description}
            hint="Affichée sous le nom, ici et au choix de la formule d'un contrat."
            className="sm:col-span-2"
          />
          <fieldset aria-describedby={`${tracksId}-hint${errors?.tracks ? ` ${tracksId}-error` : ""}`} className="sm:col-span-2">
            <legend className="mb-1.5 text-sm font-semibold text-ink">Filières</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {TRACKS.map((t) => (
                <label
                  key={t.value}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm font-semibold text-ink has-checked:border-brand has-checked:bg-brand-soft"
                >
                  <input
                    type="checkbox"
                    name="tracks"
                    value={t.value}
                    checked={tracks.includes(t.value)}
                    onChange={(e) => setTracks((list) => (e.target.checked ? [...list, t.value] : list.filter((x) => x !== t.value)))}
                    className="size-4.5 shrink-0 accent-brand"
                  />
                  {t.label}
                </label>
              ))}
            </div>
            {errors?.tracks && (
              <p id={`${tracksId}-error`} className="mt-1.5 text-sm font-medium text-danger">
                {errors.tracks}
              </p>
            )}
            <p id={`${tracksId}-hint`} className="mt-1.5 text-sm text-ink-subtle">
              {tracks.length > 0
                ? "Proposée au contrat d'un élève de ces filières, si la boîte de vitesses correspond."
                : "Aucune : une prestation hors formation (heure supplémentaire, frais…), jamais proposée comme formule d'un contrat."}
            </p>
          </fieldset>
          <Field label="Boîte de vitesses" error={errors?.gearbox} hint="« Toutes » pour une formule sans conduite ou valable dans les deux boîtes.">
            {({ id, describedBy, invalid }) => (
              <select
                id={id}
                name="gearbox"
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                value={gearbox}
                onChange={(e) => setGearbox(e.target.value)}
                className={inputStyles}
              >
                <option value="">Toutes</option>
                <option value="manuelle">Manuelle</option>
                <option value="automatique">Automatique (B78)</option>
              </select>
            )}
          </Field>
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
          <label className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-line-strong bg-surface px-3 py-3 has-checked:border-brand has-checked:bg-brand-soft sm:col-span-2">
            <input
              type="checkbox"
              name="active"
              value="oui"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ink">Formule active</span>
              <span className="mt-0.5 block text-sm text-ink-muted">
                Proposée sur les nouveaux devis et contrats. Inactive, elle reste au catalogue sans être proposée.
              </span>
            </span>
          </label>
        </div>

        <div>
          <h4 id={linesId} className="mb-2 text-sm font-semibold text-ink">
            Prestations
          </h4>
          {errors?.lines && (
            <p className="mb-2 text-sm font-medium text-danger" role="alert">
              {errors.lines}
            </p>
          )}
          <FormulaLinesEditor lines={lines} onChange={setLines} newKey={newKey} defaultVatRate={defaultVatRate} errors={errors} labelledBy={linesId} />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
              <Car className="size-4 shrink-0 text-brand" aria-hidden />
              Heures de conduite : <strong className="text-base font-extrabold text-ink tabular-nums">{formatHours(drivingHours)}</strong>
              <span className="text-ink-subtle">(somme des lignes « Conduite »)</span>
            </p>
            {missingDriving && (
              <p className="flex items-start gap-1.5 text-sm font-medium text-warning">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                Une formule de formation compte au moins une ligne « Conduite ».
              </p>
            )}
          </div>
          <TotalsSummary totals={previewTotals(lines)} emphasis={false} className="rounded-xl bg-surface p-3 sm:w-72 sm:shrink-0" />
        </div>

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
          description="Elle ne sera plus proposée sur les nouveaux devis et contrats. Les devis, factures et contrats déjà créés gardent leurs lignes. Pour la garder au catalogue sans la proposer, désactivez-la plutôt."
        >
          {/* Its own form: the editor's form stays untouched (and its save button does not spin). */}
          <form action={deleteAction} className="space-y-4">
            <input type="hidden" name="id" value={formula.id} />
            {deleteState.status === "error" && deleteState.formulaId === formula.id && (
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
