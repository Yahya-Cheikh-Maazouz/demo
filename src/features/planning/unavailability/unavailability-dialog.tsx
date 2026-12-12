"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, CalendarRange, ChevronRight, CircleCheck, Info, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { INVALID_CONTROL_SELECTOR } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import { dayKey } from "@/lib/format";
import {
  ISO_WEEKDAY_LABELS,
  UNAVAILABILITY_MOTIF_LABELS,
  UNAVAILABILITY_MOTIFS,
  UNAVAILABILITY_RESOURCE_LABELS,
  UNAVAILABILITY_TEMPORALITY_LABELS,
} from "@/lib/planning-motifs";
import type {
  Planning,
  ImpactedLesson,
  UnavailabilityMotif,
  UnavailabilityResource,
  UnavailabilityRule,
  UnavailabilityRuleInput,
  UnavailabilityTemporality,
} from "@/lib/types";
import { saveUnavailabilityAction } from "./actions";
import { ImpactedLessons } from "./impacted-lessons";
import { assignedVehicleOf, checkRuleInput, instructorName, isoWeekday, nextOccurrenceDay, officeLabel, unsharedVehicleOf } from "./rule-format";
import { INITIAL_UNAVAILABILITY_STATE, type UnavailabilityActionState } from "./unavailability-state";
import { useRulePreview } from "./use-rule-preview";

/** 36px fields from `lg`: the whole form holds in a laptop screen, without scrolling the dialog. */
const fieldStyles = cn(inputStyles, "lg:h-9");

type UnavailabilityDialogProps = {
  open: boolean;
  onClose: () => void;
  initialImpacted?: ImpactedLesson[];
  readOnly?: boolean;
  canReplace?: boolean;
  /** Edit this rule; null or absent: a new one. */
  rule?: UnavailabilityRule | null;
  planning: Planning;
  /** The instructor selected on the board (prefills « Moniteur »). */
  defaultInstructorId?: string | null;
  /** The day shown on the board ("YYYY-MM-DD"), prefills the date. */
  defaultDate?: string;
  /**
   * Saved: the toast, the day where the rule takes effect (its first displaced lesson, else its next
   * occurrence from the API's today: the board jumps to its week) and how many lessons became « À replanifier ».
   */
  onSaved: (result: { message: string; firstDayKey: string; displaced: number }) => void;
};

const RESOURCES: UnavailabilityResource[] = ["moniteur", "vehicule", "moniteur_vehicule", "agence"];
const TEMPORALITIES: UnavailabilityTemporality[] = ["ponctuelle", "periode", "hebdomadaire"];
/** The motif proposed for each resource until the person picks one. */
const DEFAULT_MOTIF: Record<UnavailabilityResource, UnavailabilityMotif> = {
  moniteur: "conges",
  vehicule: "entretien",
  moniteur_vehicule: "examens",
  agence: "fermeture",
};
const WEEKDAY_CHIPS = [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, short: `${ISO_WEEKDAY_LABELS[day].slice(0, 3)}.` }));

const pad = (n: number) => String(n).padStart(2, "0");
const timeOf = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
/** Quarter hours: starts 00:00 → 23:45, ends 00:15 → 24:00. */
const START_TIMES = Array.from({ length: 96 }, (_, i) => timeOf(i * 15));
const END_TIMES = Array.from({ length: 96 }, (_, i) => timeOf((i + 1) * 15));
const DETAIL_MAX = 200;

type Values = {
  resource: UnavailabilityResource;
  motif: UnavailabilityMotif;
  detail: string;
  instructorId: string;
  vehicleId: string;
  office: string;
  blockAssignedVehicle: boolean;
  temporality: UnavailabilityTemporality;
  from: string;
  /** Période: last day; hebdomadaire: optional end ("" = none). */
  to: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  weekdays: number[];
  places: string[];
  categories: string[];
};

function initialValues(rule: UnavailabilityRule | null, planning: Planning, defaultInstructorId: string | null, defaultDate: string | undefined): Values {
  if (rule) {
    return {
      resource: rule.resource,
      motif: rule.motif,
      detail: rule.detail ?? "",
      instructorId: rule.instructorId ?? planning.instructors[0]?.id ?? "",
      vehicleId: rule.vehicleId ?? assignedVehicleOf(rule.instructorId, planning.vehicles)?.id ?? planning.vehicles[0]?.id ?? "",
      office: rule.office ?? planning.offices[0] ?? "",
      blockAssignedVehicle: rule.blockAssignedVehicle,
      temporality: rule.temporality,
      from: rule.from,
      to: rule.temporality === "ponctuelle" ? rule.from : (rule.to ?? ""),
      allDay: rule.allDay,
      startTime: rule.allDay ? "14:00" : rule.startTime,
      endTime: rule.allDay ? "16:00" : rule.endTime,
      weekdays: rule.weekdays.length > 0 ? rule.weekdays : [isoWeekday(rule.from)],
      places: rule.exceptions?.places ?? [],
      categories: rule.exceptions?.categories ?? [],
    };
  }
  const instructorId =
    defaultInstructorId && planning.instructors.some((i) => i.id === defaultInstructorId) ? defaultInstructorId : (planning.instructors[0]?.id ?? "");
  const from = defaultDate ?? dayKey(planning.now);
  return {
    resource: "moniteur",
    motif: DEFAULT_MOTIF.moniteur,
    detail: "",
    instructorId,
    vehicleId: assignedVehicleOf(instructorId, planning.vehicles)?.id ?? planning.vehicles[0]?.id ?? "",
    office: planning.offices[0] ?? "",
    blockAssignedVehicle: false,
    temporality: "ponctuelle",
    from,
    to: from,
    allDay: false,
    startTime: "14:00",
    endTime: "16:00",
    weekdays: [isoWeekday(from)],
    places: [],
    categories: [],
  };
}

/** What the API receives: only the fields of the chosen resource and temporality. */
function toInput(v: Values, id: string | undefined): UnavailabilityRuleInput {
  const needsInstructor = v.resource === "moniteur" || v.resource === "moniteur_vehicule";
  const needsVehicle = v.resource === "vehicule" || v.resource === "moniteur_vehicule";
  return {
    ...(id ? { id } : {}),
    resource: v.resource,
    instructorId: needsInstructor ? v.instructorId || null : null,
    vehicleId: needsVehicle ? v.vehicleId || null : null,
    office: v.resource === "agence" ? v.office || null : null,
    blockAssignedVehicle: v.resource === "moniteur" && v.blockAssignedVehicle,
    motif: v.motif,
    detail: v.detail.trim() || null,
    temporality: v.temporality,
    from: v.from,
    to: v.temporality === "ponctuelle" ? v.from : v.to || null,
    allDay: v.allDay,
    startTime: v.allDay ? "00:00" : v.startTime,
    endTime: v.allDay ? "24:00" : v.endTime,
    weekdays: v.temporality === "hebdomadaire" ? [...v.weekdays].sort((a, b) => a - b) : [],
    exceptions: v.places.length > 0 || v.categories.length > 0 ? { places: v.places, categories: v.categories } : null,
  };
}

function parseInput(raw: FormDataEntryValue | null): UnavailabilityRuleInput | null {
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw) as UnavailabilityRuleInput;
  } catch {
    return null;
  }
}

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

/**
 * « + Indisponibilité » / « Modifier l'indisponibilité » (I01–I03, V-13, V-14, F-8): resource, motif
 * and its precision, the resource pickers, temporality (ponctuelle, période continue, répétition
 * hebdomadaire with weekday chips and an optional end), « Toute la journée », hours, and the
 * optional « Lieu autorisé » / « Permis autorisé » conditions. Bounds are checked as the person
 * types; a one-sentence summary from the API comes before saving. When the rule hits future
 * lessons, the server lists them and the person confirms « Confirmer et passer N RDV à
 * replanifier ». Done and cancelled lessons are never part of it.
 */
export function UnavailabilityDialog({ open, onClose, rule = null, planning, defaultInstructorId = null, defaultDate, onSaved, initialImpacted, readOnly = false, canReplace = false }: UnavailabilityDialogProps) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(() => initialValues(rule, planning, defaultInstructorId, defaultDate));
  const [motifChosen, setMotifChosen] = useState(rule !== null);
  const [weekdaysChosen, setWeekdaysChosen] = useState(rule !== null);
  const [limitsOpen, setLimitsOpen] = useState(Boolean(rule?.exceptions));
  /** Attempt of the last change: the server's answer to that attempt is then out of date. */
  const [changedAt, setChangedAt] = useState<number | null>(null);
  /** Attempt whose confirmation step the person left (« Revenir au formulaire »). */
  const [replaced, setReplaced] = useState<{ attempt: number; ids: string[] }>({ attempt: 0, ids: [] });
  const [backAt, setBackAt] = useState<number | null>(null);

  const [state, formAction] = useActionState<UnavailabilityActionState, FormData>(async (previous: UnavailabilityActionState, formData: FormData) => {
    const attempt = (previous.attempt ?? 0) + 1;
    const input = parseInput(formData.get("rule"));
    if (!input) return { status: "error" as const, code: "invalide", message: "Complétez le formulaire.", attempt };
    const local = checkRuleInput(input);
    const errors = { ...local.required, ...local.bounds };
    if (Object.keys(errors).length > 0) {
      return { status: "error" as const, code: "invalide", message: "Vérifiez les champs signalés.", fieldErrors: errors, attempt };
    }
    const next = await saveUnavailabilityAction(previous, formData);
    if (next.status === "success") {
      // The week where the rule takes effect: its first displaced lesson, else its next occurrence.
      const displacedDays = (next.displaced ?? []).map((lesson) => dayKey(lesson.start)).sort();
      onSaved({
        message: next.message ?? "Indisponibilité enregistrée.",
        firstDayKey: displacedDays[0] ?? nextOccurrenceDay(next.rule ?? input, dayKey(planning.now)),
        displaced: next.displaced?.length ?? 0,
      });
    }
    if (next.code === "interdit" || next.code === "introuvable") router.refresh();
    return next;
  }, initialImpacted?.length ? { status: "error", code: "confirmation_requise", impacted: initialImpacted, attempt: 0 } : INITIAL_UNAVAILABILITY_STATE);
  const attempt = state.attempt ?? 0;

  const v = values;
  const input = toInput(v, rule?.id);
  const local = checkRuleInput(input);
  const locallyValid = Object.keys(local.bounds).length === 0 && Object.keys(local.required).length === 0;
  const preview = useRulePreview(open && locallyValid ? input : null);
  const previewErrors = preview.current && preview.result?.status === "error" ? preview.result.fieldErrors : undefined;

  const fresh = changedAt !== attempt;
  const confirming = state.status === "error" && state.code === "confirmation_requise" && backAt !== attempt;
  const serverFieldErrors = state.status === "error" && fresh ? state.fieldErrors : undefined;
  const fieldError = (key: string): string | undefined =>
    local.bounds[key] ?? (attempt > 0 ? local.required[key] : undefined) ?? previewErrors?.[key] ?? serverFieldErrors?.[key];
  const serverAlert =
    state.status === "error" && fresh && !confirming && state.code !== "confirmation_requise" && !(state.code === "invalide" && state.fieldErrors)
      ? (state.message ?? "L'indisponibilité n'a pas été enregistrée.")
      : null;

  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLHeadingElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (state.status !== "error") return;
    if (state.code === "confirmation_requise") {
      confirmRef.current?.focus();
      return;
    }
    const invalid = formRef.current?.querySelector<HTMLElement>(INVALID_CONTROL_SELECTOR);
    (invalid ?? alertRef.current)?.focus();
  }, [state]);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (wasConfirming.current && !confirming) saveRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const ids = {
    summary: useId(),
    limits: useId(),
    limitsError: useId(),
    impacted: useId(),
    listChanged: useId(),
    weekdays: useId(),
    weekdaysError: useId(),
    temporalityError: useId(),
  };

  function update(patch: Partial<Values>) {
    setValues((current) => ({ ...current, ...patch }));
    setChangedAt(attempt);
  }

  function changeResource(resource: UnavailabilityResource) {
    const patch: Partial<Values> = { resource };
    if (!motifChosen) patch.motif = DEFAULT_MOTIF[resource];
    if (resource === "moniteur_vehicule" && !v.vehicleId) patch.vehicleId = assignedVehicleOf(v.instructorId, planning.vehicles)?.id ?? planning.vehicles[0]?.id ?? "";
    update(patch);
  }

  function changeInstructor(instructorId: string) {
    const patch: Partial<Values> = { instructorId };
    // « Moniteur et véhicule »: follow the new instructor's véhicule attitré while it was the previous one's.
    const previousAttitre = assignedVehicleOf(v.instructorId, planning.vehicles)?.id;
    const nextAttitre = assignedVehicleOf(instructorId, planning.vehicles)?.id;
    if (nextAttitre && (!v.vehicleId || v.vehicleId === previousAttitre)) patch.vehicleId = nextAttitre;
    update(patch);
  }

  function changeTemporality(temporality: UnavailabilityTemporality) {
    const patch: Partial<Values> = { temporality };
    if (temporality === "periode") patch.to = v.to && v.to >= v.from ? v.to : v.from;
    if (temporality === "hebdomadaire") {
      patch.to = v.temporality === "periode" && v.to !== v.from ? v.to : "";
      if (!weekdaysChosen || v.weekdays.length === 0) patch.weekdays = [isoWeekday(v.from)];
    }
    update(patch);
  }

  function changeFrom(from: string) {
    const patch: Partial<Values> = { from };
    if (v.temporality === "periode" && from && (!v.to || v.to < from)) patch.to = from;
    if (v.temporality === "hebdomadaire" && !weekdaysChosen && from) patch.weekdays = [isoWeekday(from)];
    update(patch);
  }

  const needsInstructor = v.resource === "moniteur" || v.resource === "moniteur_vehicule";
  const needsVehicle = v.resource === "vehicule" || v.resource === "moniteur_vehicule";
  const attitre = assignedVehicleOf(v.instructorId, planning.vehicles);
  const unshared = unsharedVehicleOf(v.instructorId, planning.vehicles);
  const conditional = v.places.length > 0 || v.categories.length > 0;
  const impacted = (state.impacted ?? []).filter((lesson) => replaced.attempt !== attempt || !replaced.ids.includes(lesson.lessonId));
  const count = impacted.length;
  const summary = preview.result?.status === "success" ? preview.result.preview : null;
  const limitsError = fieldError("exceptions") ?? fieldError("exceptions.places") ?? fieldError("exceptions.categories");
  // Safety net: a place of the edited rule that is no longer a saved place stays listed (so it
  // can be unticked, and keeps its position once unticked) instead of being selected unseen.
  const knownPlaces = new Set(planning.places.map((place) => place.label));
  const removedPlaces = (rule?.exceptions?.places ?? []).filter((label) => !knownPlaces.has(label));
  const placeOptions = [
    ...planning.places.map((place) => ({ value: place.label, label: place.kind === "agence" ? `${place.label} (agence)` : place.label })),
    ...removedPlaces.map((label) => ({ value: label, label: `${label} (lieu supprimé)`, removed: true })),
  ];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={rule ? "Modifier l'indisponibilité" : "Nouvelle indisponibilité"}
      className="sm:max-w-4xl!"
    >
      {/* React resets a form's DOM after each action: remounting it puts the controlled values back. */}
      <form key={attempt} ref={formRef} action={formAction} noValidate className="space-y-3">
        <input type="hidden" name="rule" value={JSON.stringify(input)} />
        <input type="hidden" name="confirm" value={confirming ? "1" : "0"} />
        {/* What the person confirms: exactly these lessons (one booked meanwhile makes the server ask again). */}
        <input type="hidden" name="confirmed" value={confirming ? impacted.map((lesson) => lesson.lessonId).join(",") : ""} />

        {confirming ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-warning/30 bg-warning-soft p-4">
              {/* Focused when the server asks: the « list changed » sentence is read with it. */}
              <h3
                ref={confirmRef}
                tabIndex={-1}
                aria-describedby={state.listChanged ? ids.listChanged : undefined}
                className="flex items-start gap-2 font-bold text-ink outline-none"
              >
                <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
                {count > 1 ? `${count} rendez-vous à venir sont concernés` : count === 1 ? "1 rendez-vous à venir est concerné" : "Des rendez-vous à venir sont concernés"}
              </h3>
              {state.listChanged && (
                <p id={ids.listChanged} className="mt-2 text-sm font-semibold text-ink">
                  La liste a changé depuis votre vérification (un rendez-vous a été réservé ou déplacé entre-temps) : rien n&apos;a été
                  enregistré. Vérifiez la nouvelle liste avant de confirmer.
                </p>
              )}
              <p className="mt-1 text-sm text-ink-muted">
                {count > 1 ? "Ils passeront" : "Il passera"} au statut « À replanifier » : l&apos;horaire d&apos;origine est conservé, et la liste « À
                replanifier » comme les alertes du planning permettent de {count > 1 ? "les" : "le"} replanifier. Les séances passées, effectuées ou
                annulées ne changent pas. Avec « Traiter plus tard », les RDV gardent leur horaire et une pastille « {values.resource === "vehicule" ? "Véhicule" : "Moniteur"} indisponible ». Aucune absence ni heure consommée n’est enregistrée.
              </p>
            </div>
            {summary && <p className="text-sm text-ink">{summary.summary}</p>}
            {count > 0 && (
              <>
                <p id={ids.impacted} className="text-sm font-semibold text-ink">
                  {count > 1 ? `Rendez-vous concernés (${count})` : "Rendez-vous concerné"}
                </p>
                <ImpactedLessons lessons={impacted} labelledBy={ids.impacted}
                  rule={input}
                  onReplaced={canReplace ? (lessonId) => setReplaced((previous) => ({
                    attempt, ids: [...(previous.attempt === attempt ? previous.ids : []), lessonId],
                  })) : undefined}
                />
              </>
            )}
            {!readOnly && <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
              <Button variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />} onClick={() => setBackAt(attempt)}>
                Revenir au formulaire
              </Button>
              {count > 0 && v.resource !== "agence" && (
                <SubmitButton name="resolution" value="later" variant="secondary" pendingLabel="Enregistrement…">
                  Traiter plus tard
                </SubmitButton>
              )}
              <SubmitButton pendingLabel="Enregistrement…">
                {count > 0 ? `Confirmer et passer ${count} RDV à replanifier` : "Confirmer et enregistrer"}
              </SubmitButton>
            </div>}
          </div>
        ) : (
          <>
            {/* Ressource · Motif · Moniteur, véhicule ou agence · Précision */}
            <div className="grid gap-3 sm:grid-cols-2 sm:items-end lg:grid-cols-4">
              <Field label="Ressource" error={fieldError("resource")} required>
                {({ id, describedBy, invalid, required }) => (
                  <select
                    id={id}
                    // First field: the dialog gives it the focus on opening.
                    data-autofocus
                    value={v.resource}
                    onChange={(event) => changeResource(event.target.value as UnavailabilityResource)}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    aria-required={required || undefined}
                    className={fieldStyles}
                  >
                    {RESOURCES.map((resource) => (
                      <option key={resource} value={resource}>
                        {UNAVAILABILITY_RESOURCE_LABELS[resource]}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Motif" error={fieldError("motif")} required>
                {({ id, describedBy, invalid, required }) => (
                  <select
                    id={id}
                    value={v.motif}
                    onChange={(event) => {
                      setMotifChosen(true);
                      update({ motif: event.target.value as UnavailabilityMotif });
                    }}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    aria-required={required || undefined}
                    className={fieldStyles}
                  >
                    {UNAVAILABILITY_MOTIFS.map((motif) => (
                      <option key={motif} value={motif}>
                        {UNAVAILABILITY_MOTIF_LABELS[motif]}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              {needsInstructor && (
                <Field label="Moniteur" error={fieldError("instructorId")} required>
                  {({ id, describedBy, invalid, required }) => (
                    <select
                      id={id}
                      value={v.instructorId}
                      onChange={(event) => changeInstructor(event.target.value)}
                      aria-describedby={describedBy}
                      aria-invalid={invalid || undefined}
                      aria-required={required || undefined}
                      className={fieldStyles}
                    >
                      {!v.instructorId && <option value="">Choisir un moniteur</option>}
                      {planning.instructors.map((instructor) => (
                        <option key={instructor.id} value={instructor.id}>
                          {instructorName(instructor)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              {needsVehicle && (
                <Field label="Véhicule" error={fieldError("vehicleId")} required>
                  {({ id, describedBy, invalid, required }) => (
                    <select
                      id={id}
                      value={v.vehicleId}
                      onChange={(event) => update({ vehicleId: event.target.value })}
                      aria-describedby={describedBy}
                      aria-invalid={invalid || undefined}
                      aria-required={required || undefined}
                      className={fieldStyles}
                    >
                      {!v.vehicleId && <option value="">Choisir un véhicule</option>}
                      {planning.vehicles.map((vehicle) => (
                        <option key={vehicle.id} value={vehicle.id}>
                          {vehicle.label} · {vehicle.plate}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              {v.resource === "agence" && (
                <Field label="Agence" error={fieldError("office")} required>
                  {({ id, describedBy, invalid, required }) => (
                    <select
                      id={id}
                      value={v.office}
                      onChange={(event) => update({ office: event.target.value })}
                      aria-describedby={describedBy}
                      aria-invalid={invalid || undefined}
                      aria-required={required || undefined}
                      className={fieldStyles}
                    >
                      {!v.office && <option value="">Choisir une agence</option>}
                      {planning.offices.map((office) => (
                        <option key={office} value={office}>
                          {officeLabel(office)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              <Field
                label="Précision (facultative)"
                error={fieldError("detail")}
              >
                {({ id, describedBy, invalid }) => (
                  <input
                    id={id}
                    value={v.detail}
                    onChange={(event) => update({ detail: event.target.value })}
                    maxLength={DETAIL_MAX + 20}
                    placeholder="Ex. Révision du véhicule"
                    autoComplete="off"
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    className={fieldStyles}
                  />
                )}
              </Field>
            </div>

            {v.resource === "moniteur" && (
              <CheckboxRow
                checked={v.blockAssignedVehicle}
                disabled={!unshared}
                onChange={(checked) => update({ blockAssignedVehicle: checked })}
                label="Bloquer aussi le véhicule attitré s'il est non partagé"
                hint={
                  unshared
                    ? v.blockAssignedVehicle
                      ? `${unshared.label} (${unshared.plate}) sera aussi indisponible.`
                      : `Laissez décoché si ${unshared.label} peut servir à un autre moniteur pendant ce temps.`
                    : attitre
                      ? `Son véhicule attitré (${attitre.label}) est partagé : il reste disponible.`
                      : "Ce moniteur n'a pas de véhicule attitré."
                }
              />
            )}


            {/* Temporalité · Toute la journée */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:gap-4">
              <fieldset className="lg:flex-1" aria-describedby={fieldError("temporality") ? ids.temporalityError : undefined} data-invalid={fieldError("temporality") ? true : undefined}>
                <legend className="text-sm font-semibold text-ink">Temporalité</legend>
                <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                  {TEMPORALITIES.map((temporality) => (
                    <label
                      key={temporality}
                      className={cn(
                        "flex min-h-11 cursor-pointer items-center gap-2.5 lg:min-h-9 rounded-xl border px-3 text-sm font-semibold whitespace-nowrap transition-colors sm:flex-auto",
                        "has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/20",
                        v.temporality === temporality ? "border-brand bg-brand-soft text-ink" : "border-line-strong bg-surface text-ink-muted hover:bg-subtle",
                      )}
                    >
                      <input
                        type="radio"
                        name="temporalite"
                        value={temporality}
                        checked={v.temporality === temporality}
                        onChange={() => changeTemporality(temporality)}
                        className="size-4 shrink-0 accent-brand"
                      />
                      {UNAVAILABILITY_TEMPORALITY_LABELS[temporality]}
                    </label>
                  ))}
                </div>
                {fieldError("temporality") && (
                  <p id={ids.temporalityError} className="mt-1.5 text-sm font-medium text-danger">
                    {fieldError("temporality")}
                  </p>
                )}
              </fieldset>
              <div className="lg:pb-2">
                <CheckboxRow checked={v.allDay} onChange={(checked) => update({ allDay: checked })} label="Toute la journée" />
              </div>
            </div>

            {/* Dates · Heures */}
            <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-4">
              <Field
                label={v.temporality === "ponctuelle" ? "Date" : v.temporality === "periode" ? "Premier jour" : "Date de début"}
                className={cn(v.temporality === "ponctuelle" && "col-span-2 lg:col-span-1")}
                error={fieldError("from")}
                required
              >
                {({ id, describedBy, invalid, required }) => (
                  <input
                    id={id}
                    type="date"
                    value={v.from}
                    onChange={(event) => changeFrom(event.target.value)}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    aria-required={required || undefined}
                    className={fieldStyles}
                  />
                )}
              </Field>
              {v.temporality !== "ponctuelle" && (
                <Field
                  label={v.temporality === "periode" ? "Dernier jour" : "Date de fin (facultative)"}
                  error={fieldError("to")}
                  required={v.temporality === "periode"}
                >
                  {({ id, describedBy, invalid, required }) => (
                    <input
                      id={id}
                      type="date"
                      value={v.to}
                      min={v.from || undefined}
                      onChange={(event) => update({ to: event.target.value })}
                      aria-describedby={describedBy}
                      aria-invalid={invalid || undefined}
                      aria-required={required || undefined}
                      className={fieldStyles}
                    />
                  )}
                </Field>
              )}
              {!v.allDay && (
                <>
                  <Field label={v.temporality === "periode" ? "Heure de début (premier jour)" : "Heure de début"} error={fieldError("startTime")} required>
                    {({ id, describedBy, invalid, required }) => (
                      <select
                        id={id}
                        value={v.startTime}
                        onChange={(event) => update({ startTime: event.target.value })}
                        aria-describedby={describedBy}
                        aria-invalid={invalid || undefined}
                        aria-required={required || undefined}
                        className={cn(fieldStyles, "tabular-nums")}
                      >
                        {START_TIMES.map((time) => (
                          <option key={time} value={time}>
                            {time}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <Field label={v.temporality === "periode" ? "Heure de fin (dernier jour)" : "Heure de fin"} error={fieldError("endTime")} required>
                    {({ id, describedBy, invalid, required }) => (
                      <select
                        id={id}
                        value={v.endTime}
                        onChange={(event) => update({ endTime: event.target.value })}
                        aria-describedby={describedBy}
                        aria-invalid={invalid || undefined}
                        aria-required={required || undefined}
                        className={cn(fieldStyles, "tabular-nums")}
                      >
                        {END_TIMES.map((time) => (
                          <option key={time} value={time}>
                            {time}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                </>
              )}
            </div>

            {v.temporality === "hebdomadaire" && (
              <fieldset aria-describedby={fieldError("weekdays") ? ids.weekdaysError : undefined} data-invalid={fieldError("weekdays") ? true : undefined}>
                <legend className="text-sm font-semibold text-ink">Jours concernés</legend>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {WEEKDAY_CHIPS.map(({ day, short }) => {
                    const on = v.weekdays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={on}
                        aria-label={ISO_WEEKDAY_LABELS[day]}
                        onClick={() => {
                          setWeekdaysChosen(true);
                          update({ weekdays: toggle(v.weekdays, day) });
                        }}
                        className={cn(
                          "inline-flex h-11 min-w-13 items-center lg:h-9 justify-center rounded-full border px-3 text-sm font-semibold capitalize transition-colors",
                          on ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-surface text-ink-muted hover:bg-subtle hover:text-ink",
                        )}
                      >
                        {on && <CircleCheck className="mr-1 size-3.5" aria-hidden />}
                        {short}
                      </button>
                    );
                  })}
                </div>
                {fieldError("weekdays") && (
                  <p id={ids.weekdaysError} className="mt-1.5 text-sm font-medium text-danger">
                    {fieldError("weekdays")}
                  </p>
                )}
              </fieldset>
            )}

            {/* Limiter selon le lieu ou le permis */}
            <div className="rounded-2xl border border-line">
              <button
                type="button"
                aria-expanded={limitsOpen}
                aria-controls={ids.limits}
                // Folded with an error inside: the toggle carries it (and takes the focus after « Enregistrer »).
                data-invalid={limitsError && !limitsOpen ? true : undefined}
                aria-describedby={limitsError && !limitsOpen ? ids.limitsError : undefined}
                onClick={() => setLimitsOpen((value) => !value)}
                className="flex min-h-11 w-full items-center gap-2 rounded-2xl lg:min-h-9 px-3.5 text-left text-sm font-semibold text-ink hover:bg-subtle"
              >
                <ChevronRight className={cn("size-4 shrink-0 transition-transform", limitsOpen && "rotate-90")} aria-hidden />
                <span className="flex-1">Limiter l&apos;indisponibilité selon le lieu ou le permis</span>
                {conditional && (
                  <Badge tone="info" icon={ShieldCheck}>
                    Sous conditions
                  </Badge>
                )}
              </button>
              {limitsError && !limitsOpen && (
                <p id={ids.limitsError} className="px-3.5 pb-3 text-sm font-medium text-danger">
                  {limitsError}
                </p>
              )}
              <div id={ids.limits} hidden={!limitsOpen} className="grid gap-3 border-t border-line px-3.5 py-2.5 lg:grid-cols-2">
                <p className="text-sm text-ink-muted lg:col-span-2">
                  Les rendez-vous qui remplissent l&apos;une de ces conditions restent autorisés. Sans condition cochée, la règle bloque tout.
                </p>
                <ChipGroup
                  legend="Lieu autorisé"
                  options={placeOptions}
                  selected={v.places}
                  onToggle={(value) => update({ places: toggle(v.places, value) })}
                  error={fieldError("exceptions.places")}
                  notice={
                    removedPlaces.some((label) => v.places.includes(label))
                      ? "Un lieu coché n'existe plus dans Réglages → Lieux de rendez-vous : décochez-le pour enregistrer la règle."
                      : undefined
                  }
                />
                <ChipGroup
                  legend="Permis autorisé"
                  options={planning.settings.licenceCategories.map((category) => ({ value: category, label: `Permis ${category}` }))}
                  selected={v.categories}
                  onToggle={(value) => update({ categories: toggle(v.categories, value) })}
                  error={fieldError("exceptions.categories") ?? fieldError("exceptions")}
                />
              </div>
            </div>

            {serverAlert && (
              <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
                <Alert tone="danger" role="alert" title="L'indisponibilité n'a pas été enregistrée.">
                  {serverAlert}
                </Alert>
              </div>
            )}
            {rule && !rule.active && (
              <p className="flex items-start gap-2 text-sm text-ink-muted">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                Cette règle est désactivée : elle restera désactivée après la modification.
              </p>
            )}

            <div className="flex flex-col gap-3 border-t border-line pt-3 lg:flex-row lg:items-center">
              {/* Récapitulatif (I01: « afficher une synthèse avant enregistrement ») */}
              <div id={ids.summary} aria-live="polite" className="min-w-0 lg:flex-1">
                {!locallyValid ? (
                  <p className="text-sm text-ink-muted">Complétez les champs signalés pour voir le récapitulatif.</p>
                ) : !summary ? (
                  preview.result?.status === "error" && preview.current ? (
                    <p className="text-sm font-medium text-danger">{preview.result.message}</p>
                  ) : (
                    <p className="flex items-center gap-2 text-sm text-ink-muted">
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Calcul du récapitulatif…
                    </p>
                  )
                ) : (
                  <div className={cn("space-y-1", !preview.current && "opacity-60")}>
                    <p className="flex items-start gap-2 text-sm text-ink">
                      <CalendarRange className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
                      <span>{summary.summary}</span>
                    </p>
                    {summary.impacted.length > 0 ? (
                      <p className="flex items-start gap-2 text-sm font-medium text-warning">
                        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                        {summary.impacted.length > 1
                          ? `${summary.impacted.length} rendez-vous à venir passeront « À replanifier » : vous les verrez avant de confirmer.`
                          : "1 rendez-vous à venir passera « À replanifier » : vous le verrez avant de confirmer."}
                      </p>
                    ) : (
                      <p className="flex items-start gap-2 text-sm font-medium text-success">
                        <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                        Aucun rendez-vous à venir n&apos;est concerné.
                      </p>
                    )}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="secondary" className="lg:h-9" onClick={onClose}>
                  Annuler
                </Button>
                <SubmitButton ref={saveRef} className="lg:h-9" aria-describedby={ids.summary} pendingLabel="Enregistrement…">
                  {rule ? "Enregistrer les modifications" : "Enregistrer l'indisponibilité"}
                </SubmitButton>
              </div>
            </div>
          </>
        )}
      </form>
    </Dialog>
  );
}

function CheckboxRow({
  checked,
  disabled,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
}) {
  const hintId = useId();
  return (
    <label className={cn("flex items-start gap-3", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={hint ? hintId : undefined}
        className="mt-0.5 size-5 shrink-0 accent-brand"
      />
      <span className="text-sm">
        <span className={cn("block font-semibold", disabled ? "text-ink-subtle" : "text-ink")}>{label}</span>
        {hint && (
          <span id={hintId} className="block text-ink-muted">
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}

/** Multiple choice as checkbox chips (« Lieu autorisé », « Permis autorisé »). A `removed` option is drawn dashed, in amber. */
function ChipGroup({
  legend,
  options,
  selected,
  onToggle,
  error,
  notice,
}: {
  legend: string;
  options: Array<{ value: string; label: string; removed?: boolean }>;
  selected: string[];
  onToggle: (value: string) => void;
  error?: string;
  /** A warning under the chips (e.g. a ticked place that no longer exists). */
  notice?: string;
}) {
  const errorId = useId();
  const noticeId = useId();
  const describedBy = [error ? errorId : null, notice ? noticeId : null].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset aria-describedby={describedBy}>
      <legend className="text-sm font-semibold text-ink">{legend}</legend>
      {options.length === 0 ? (
        <p className="mt-1 text-sm text-ink-muted">Aucun choix disponible.</p>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {options.map((option) => {
            const on = selected.includes(option.value);
            return (
              <label
                key={option.value}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full lg:min-h-8 border px-3 text-sm font-semibold transition-colors",
                  "has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/20",
                  option.removed
                    ? "border-dashed border-warning bg-warning-soft text-ink"
                    : on
                      ? "border-brand bg-brand-soft text-ink"
                      : "border-line-strong bg-surface text-ink-muted hover:bg-subtle",
                )}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => onToggle(option.value)}
                  aria-invalid={error ? true : undefined}
                  className="size-4 shrink-0 accent-brand"
                />
                {option.removed && <TriangleAlert className="size-3.5 shrink-0 text-warning" aria-hidden />}
                {option.label}
              </label>
            );
          })}
        </div>
      )}
      {notice && (
        <p id={noticeId} className="mt-1.5 text-sm font-medium text-warning">
          {notice}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
