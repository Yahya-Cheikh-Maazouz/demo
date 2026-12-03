"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Building2, Lock, MapPin, Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import type { MeetingPlace, MeetingPlaceInput, PlanningPlace } from "@/lib/types";
import { saveMeetingPlacesAction } from "./permissions-actions";
import { INITIAL_MEETING_PLACES_STATE, type MeetingPlacesState } from "./permissions-state";

const LABEL_MAX = 80;
const ADDRESS_MAX = 160;
const PLACES_MAX = 30;

/** A row of the form: `key` is the saved id, or a local one for a new place. */
type Row = { key: string; id?: string; label: string; address: string; office: string };

const rowsOf = (places: MeetingPlace[]): Row[] =>
  places.map((p) => ({ key: p.id, id: p.id, label: p.label, address: p.address ?? "", office: p.office ?? "" }));

const inputOf = (rows: Row[]): MeetingPlaceInput[] =>
  rows.map((r) => ({ ...(r.id ? { id: r.id } : {}), label: r.label.trim(), address: r.address.trim() || null, office: r.office || null }));

const sameRows = (a: Row[], b: Row[]) => JSON.stringify(inputOf(a)) === JSON.stringify(inputOf(b));

/** The checks the API makes, made first (same keys: "places.<i>.label"…). */
function checkRows(rows: Row[], agencies: PlanningPlace[]): Record<string, string> {
  const errors: Record<string, string> = {};
  const taken = new Set(agencies.map((a) => a.label.toLowerCase()));
  rows.forEach((row, i) => {
    const label = row.label.replace(/\s+/g, " ").trim();
    if (!label) errors[`places.${i}.label`] = "Indiquez le nom du lieu.";
    else if (label.length > LABEL_MAX) errors[`places.${i}.label`] = `Le nom fait ${LABEL_MAX} caractères au plus.`;
    else if (taken.has(label.toLowerCase())) errors[`places.${i}.label`] = "Ce lieu existe déjà.";
    taken.add(label.toLowerCase());
    if (row.address.trim().length > ADDRESS_MAX) errors[`places.${i}.address`] = `L'adresse fait ${ADDRESS_MAX} caractères au plus.`;
  });
  return errors;
}

/**
 * Réglages → Lieux de rendez-vous (V-6, R07): the agency of each office, the default place, never
 * deletable; then the school's saved places (a station, a car park…) with add / edit / remove and
 * « Enregistrer » (the whole list). A removed place: the lessons already booked keep it. A renamed
 * place stays the same place: the lessons to come and the unavailabilities' « Lieu autorisé » follow
 * the new name (settings.ts writeMeetingPlaces); a removed one leaves those conditions.
 */
export function MeetingPlacesForm({ places, agencies }: { places: MeetingPlace[]; agencies: PlanningPlace[] }) {
  const offices = agencies.map((a) => a.office).filter((o): o is string => Boolean(o));
  const [rows, setRows] = useState<Row[]>(() => rowsOf(places));
  const nextKey = useRef(0);
  /** Attempt of the last change: the server's field errors of that attempt no longer match the rows. */
  const [changedAt, setChangedAt] = useState<number | null>(null);

  const [state, formAction] = useActionState(async (previous: MeetingPlacesState, formData: FormData) => {
    const attempt = (previous.attempt ?? 0) + 1;
    let submitted: MeetingPlaceInput[] = [];
    try {
      submitted = JSON.parse(String(formData.get("places") ?? "[]")) as MeetingPlaceInput[];
    } catch {
      submitted = [];
    }
    const errors = checkRows(
      submitted.map((p, i) => ({ key: String(i), label: p.label, address: p.address ?? "", office: p.office ?? "" })),
      agencies,
    );
    if (Object.keys(errors).length > 0) return { status: "error" as const, code: "invalide", message: "Vérifiez les lieux signalés.", fieldErrors: errors, attempt };
    const next = await saveMeetingPlacesAction(previous, formData);
    if (next.status === "success" && next.places) setRows(rowsOf(next.places));
    return next;
  }, INITIAL_MEETING_PLACES_STATE);
  const attempt = state.attempt ?? 0;
  const saved = state.status === "success" && state.places ? state.places : places;
  const dirty = !sameRows(rows, rowsOf(saved));
  const fresh = changedAt !== attempt;
  const fieldErrors = state.status === "error" && fresh ? state.fieldErrors : undefined;
  const rowErrors = Object.keys(fieldErrors ?? {}).some((key) => key.startsWith("places."));
  const generalError = state.status === "error" && fresh && !rowErrors ? (fieldErrors?.places ?? state.message ?? null) : null;

  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const focusRow = useRef<string | null>(null);
  useEffect(() => {
    if (state.status !== "error") return;
    const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (invalid ?? alertRef.current)?.focus();
  }, [state]);
  // After « Ajouter un lieu », the new row's name field takes the focus.
  useEffect(() => {
    if (!focusRow.current) return;
    formRef.current?.querySelector<HTMLInputElement>(`[data-row="${focusRow.current}"]`)?.focus();
    focusRow.current = null;
  }, [rows]);

  const ids = { status: useId(), list: useId() };

  function change(index: number, patch: Partial<Row>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    setChangedAt(attempt);
  }

  function add() {
    nextKey.current += 1;
    const key = `nouveau-${nextKey.current}`;
    focusRow.current = key;
    setRows((current) => [...current, { key, label: "", address: "", office: "" }]);
    setChangedAt(attempt);
  }

  function remove(index: number) {
    setRows((current) => current.filter((_, i) => i !== index));
    setChangedAt(attempt);
    addRef.current?.focus();
  }

  return (
    <form ref={formRef} key={attempt} action={formAction} noValidate className="space-y-6">
      <input type="hidden" name="places" value={JSON.stringify(inputOf(rows))} />

      {state.status === "success" && !dirty && <Alert tone="success">{state.message ?? "Lieux de rendez-vous enregistrés."}</Alert>}
      {generalError && (
        <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert tone="danger" role="alert" title="Les lieux n'ont pas été enregistrés.">
            {generalError}
          </Alert>
        </div>
      )}

      {/* The agencies: default place, not deletable. */}
      <div>
        <h3 className="text-sm font-bold text-ink">Lieu par défaut</h3>
        <p className="mt-0.5 text-sm text-ink-muted">Chaque rendez-vous part de l&apos;agence de l&apos;élève, sauf si un autre lieu est choisi.</p>
        <ul className="mt-3 space-y-2">
          {agencies.map((agency) => (
            <li key={agency.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-subtle/60 px-3.5 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Building2 className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{agency.label}</p>
                {agency.office && <p className="text-sm text-ink-muted">Agence {agency.office}</p>}
              </div>
              <Badge tone="brand">Par défaut</Badge>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-subtle">
                <Lock className="size-3.5" aria-hidden />
                Non supprimable
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* The saved places. */}
      <div>
        <h3 id={ids.list} className="text-sm font-bold text-ink">
          Lieux enregistrés ({rows.length})
        </h3>
        <p className="mt-0.5 text-sm text-ink-muted">
          Proposés dans « Lieu de rendez-vous » du planning et dans les conditions d&apos;une indisponibilité. Renommer un lieu met à jour
          les rendez-vous à venir et les indisponibilités qui l&apos;autorisent. Retirer un lieu ne change pas les rendez-vous déjà
          enregistrés (ils gardent leur lieu), mais les indisponibilités ne l&apos;autorisent plus.
        </p>

        {rows.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line-strong px-4 py-5 text-sm text-ink-muted">
            Aucun lieu enregistré. Ajoutez une gare, une station de métro ou un parking d&apos;où partent souvent vos leçons.
          </p>
        ) : (
          <ul aria-labelledby={ids.list} className="mt-3 space-y-3">
            {rows.map((row, index) => (
              <li key={row.key} className="rounded-2xl border border-line p-3.5 sm:p-4">
                <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:gap-3">
                  <span className="mt-[1.9rem] hidden size-9 shrink-0 items-center justify-center rounded-xl bg-subtle text-ink-subtle lg:flex">
                    <MapPin className="size-4" aria-hidden />
                  </span>
                  <div className={cn("grid min-w-0 flex-1 gap-3", offices.length > 1 ? "lg:grid-cols-[1fr_1fr_12rem]" : "lg:grid-cols-2")}>
                    <Field label="Nom du lieu" required error={fieldErrors?.[`places.${index}.label`]}>
                      {({ id, describedBy, invalid, required }) => (
                        <input
                          id={id}
                          data-row={row.key}
                          value={row.label}
                          onChange={(event) => change(index, { label: event.target.value })}
                          maxLength={LABEL_MAX + 10}
                          placeholder="Ex. Gare de Vincennes, parvis nord"
                          autoComplete="off"
                          aria-describedby={describedBy}
                          aria-invalid={invalid || undefined}
                          aria-required={required || undefined}
                          className={inputStyles}
                        />
                      )}
                    </Field>
                    <Field label="Adresse (facultative)" error={fieldErrors?.[`places.${index}.address`]}>
                      {({ id, describedBy, invalid }) => (
                        <input
                          id={id}
                          value={row.address}
                          onChange={(event) => change(index, { address: event.target.value })}
                          maxLength={ADDRESS_MAX + 10}
                          autoComplete="off"
                          aria-describedby={describedBy}
                          aria-invalid={invalid || undefined}
                          className={inputStyles}
                        />
                      )}
                    </Field>
                    {offices.length > 1 && (
                      <Field label="Agence" error={fieldErrors?.[`places.${index}.office`]}>
                        {({ id, describedBy, invalid }) => (
                          <select
                            id={id}
                            value={row.office}
                            onChange={(event) => change(index, { office: event.target.value })}
                            aria-describedby={describedBy}
                            aria-invalid={invalid || undefined}
                            className={inputStyles}
                          >
                            <option value="">Toutes les agences</option>
                            {offices.map((office) => (
                              <option key={office} value={office}>
                                {office}
                              </option>
                            ))}
                          </select>
                        )}
                      </Field>
                    )}
                  </div>
                  <div className="flex justify-end lg:mt-7">
                    <Button variant="danger-ghost" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => remove(index)}>
                      Retirer<span className="sr-only"> le lieu {row.label.trim() || "sans nom"}</span>
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3">
          <Button ref={addRef} variant="secondary" icon={<Plus className="size-4" aria-hidden />} onClick={add} disabled={rows.length >= PLACES_MAX}>
            Ajouter un lieu
          </Button>
          {rows.length >= PLACES_MAX && <p className="mt-1.5 text-sm text-ink-muted">{PLACES_MAX} lieux au plus.</p>}
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p id={ids.status} aria-live="polite" className={cn("text-sm", dirty ? "font-semibold text-warning" : "text-ink-muted")}>
          {dirty ? "Modifications non enregistrées." : "L'agence reste le lieu par défaut."}
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {dirty && (
            <Button
              variant="ghost"
              onClick={() => {
                setRows(rowsOf(saved));
                setChangedAt(attempt);
              }}
            >
              Annuler les modifications
            </Button>
          )}
          <SubmitButton pendingLabel="Enregistrement…" aria-describedby={ids.status}>
            Enregistrer
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
