"use client";

// The school's grid of the starting evaluation, as a guided path (client's demo video, version 2):
// 8 domains, then « Restitution » (score out of 28, ranges) and « Valider et verrouiller ». A domain
// opens once the previous ones are complete (checkGrid, the API's own rules). The gérant fills it in
// from the student's file: each change is saved on the server as a draft. The tablet passes `tablet`:
// the draft stays on the device and the validation goes to the offline queue.

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, CircleAlert, ShieldAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { BackLink } from "@/components/ui/back-link";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, TextField, inputStyles } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { PrintButton } from "@/components/ui/print-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { INITIAL_STAFF_EVALUATION_STATE, type StaffEvaluationActionState } from "@/features/evaluation/staff/action-state";
import { saveGridDraftAction, validateEvaluationAction } from "@/features/evaluation/staff/actions";
import { cn } from "@/lib/cn";
import {
  CONTEXT_OPTIONS,
  DECISION_OPTIONS,
  EXPERIENCE_DESCRIPTORS,
  GRID_DESCRIPTORS,
  GRID_DOMAINS,
  LEGAL_MINIMUM,
  LICENCE_OPTIONS,
  MAX_GRID_HOURS,
  METHOD_OPTIONS,
  NOTE_MAX,
  PERCEPTION_PROTOCOL,
  PLANNED_GEARBOX_OPTIONS,
  PRACTICE_OPTIONS,
  RETAINED_GEARBOX_OPTIONS,
  SUPPORT_OPTIONS,
  TEXT_MAX,
  VEHICLE_OPTIONS,
  ZONE_OPTIONS,
  checkGrid,
  gridResult,
  hoursRangeLabel,
  qcmFor,
  suggestedHours,
  type GridOption,
} from "@/lib/school-grid";
import type { SchoolGrid, SchoolGridForm as SchoolGridFormData, TrainingGearbox } from "@/lib/types";
import { SchoolGridReport } from "./school-grid-report";

/** The 8 domains, then the restitution. */
const STEPS = [...GRID_DOMAINS.map((d) => d.id), "decision"];
const NETWORK_ERROR = "Le serveur n'a pas répondu. Rien n'a été validé : vérifiez votre connexion puis réessayez.";
const DRAFT_DELAY_MS = 800;
const TOAST_MS = 6000;
const DRAFT_TEXT = {
  idle: ["Brouillon automatique", "Enregistré à chaque saisie"],
  saving: ["Enregistrement…", "Brouillon en cours"],
  saved: ["Brouillon enregistré", "À l'instant"],
  error: ["Brouillon non enregistré", "Vérifiez votre connexion"],
};

type SchoolGridFormProps = {
  studentId: string;
  form: SchoolGridFormData;
  /** The page's header, with the draft's status at its right; not on the tablet, which has its own. */
  description?: string;
  /** Where to go once the grid is locked: the quote that waited for it. */
  returnTo?: string;
  tablet?: {
    /** Null until something was typed: the prefilled grid is shown. */
    draft: SchoolGrid | null;
    onDraftChange: (grid: SchoolGrid) => void;
    submit: (grid: SchoolGrid) => Promise<{ ok: boolean; message: string }>;
  };
};

export function SchoolGridForm({ studentId, form, description, tablet, returnTo }: SchoolGridFormProps) {
  const router = useRouter();
  const { automatic } = form;
  const [own, setOwn] = useState(form.prefill);
  const grid = tablet ? (tablet.draft ?? form.prefill) : own;
  const [step, setStep] = useState(0);
  // Set by a refused « Continuer »: the step's errors then follow what is typed.
  const [check, setCheck] = useState({ status: "idle", attempt: 0 });
  const [saved, setSaved] = useState<keyof typeof DRAFT_TEXT>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const [state, validate, pending] = useActionState(async (prev: StaffEvaluationActionState, input: SchoolGrid): Promise<StaffEvaluationActionState> => {
    const attempt = (prev.attempt ?? 0) + 1;
    try {
      if (!tablet) {
        const result = await validateEvaluationAction(studentId, input);
        if (result.status === "success" && returnTo) router.push(returnTo);
        return { ...result, attempt };
      }
      const result = await tablet.submit(input);
      return { status: result.ok ? "success" : "error", message: result.message, attempt };
    } catch (error) {
      unstable_rethrow(error);
      return { status: "error", message: NETWORK_ERROR, attempt };
    }
  }, INITIAL_STAFF_EVALUATION_STATE);

  useEffect(() => {
    if (moved.current) titleRef.current?.focus();
  }, [step]);
  useFocusAfterError(formRef, check);

  const id = STEPS[step];
  const last = id === "decision";
  const domain = GRID_DOMAINS[step];
  const stepErrors = checkGrid(grid, automatic, id);
  const errors = check.status === "error" ? stepErrors : {};
  const refused = Object.keys(errors).length > 0;
  const unsaved = saved === "error" && !tablet;
  const firstIncomplete = STEPS.findIndex((s) => Object.keys(checkGrid(grid, automatic, s)).length > 0);
  const reachable = firstIncomplete === -1 ? STEPS.length - 1 : firstIncomplete;
  const notes = domain?.notes && (
    <NotesField
      label={domain.notes.label}
      placeholder={domain.notes.placeholder}
      value={grid.notes[domain.id] ?? ""}
      onChange={(text) => update({ ...grid, notes: { ...grid.notes, [domain.id]: text } })}
    />
  );
  const percent = Math.round((Math.min(step + 1, GRID_DOMAINS.length) / GRID_DOMAINS.length) * 100);

  function update(typed: SchoolGrid) {
    // The proposed volume follows the notes and the gearbox until another one is typed.
    const { hours } = grid.decision;
    const follows = hours === typed.decision.hours && hours === suggestedHours(grid, automatic);
    const next = follows ? { ...typed, decision: { ...typed.decision, hours: suggestedHours(typed, automatic) } } : typed;
    if (tablet) return tablet.onDraftChange(next);
    setOwn(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSaved("saving");
      setSaved((await saveGridDraftAction(studentId, next).catch(() => false)) ? "saved" : "error");
    }, DRAFT_DELAY_MS);
  }
  const setGeneral = (patch: Partial<SchoolGrid["general"]>) => update({ ...grid, general: { ...grid.general, ...patch } });
  const setExperience = (patch: Partial<SchoolGrid["experience"]>) => update({ ...grid, experience: { ...grid.experience, ...patch } });
  const setDecision = (patch: Partial<SchoolGrid["decision"]>) => update({ ...grid, decision: { ...grid.decision, ...patch } });

  function goTo(next: number) {
    moved.current = true;
    if (STEPS[next] === "decision" && !grid.decision.hours) setDecision({ hours: suggestedHours(grid, automatic) });
    setCheck({ status: "idle", attempt: check.attempt });
    setStep(next);
  }

  function refuse() {
    setCheck({ status: "error", attempt: check.attempt + 1 });
  }

  // Enter in a field continues; it never locks the evaluation.
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (last) return;
    if (Object.keys(stepErrors).length > 0) refuse();
    else goTo(step + 1);
  }

  function lock() {
    if (Object.keys(stepErrors).length > 0) refuse();
    else startTransition(() => validate(grid));
  }

  return (
    <>
      {description && <GridHeader description={description} actions={<DraftStatus saved={saved} />} />}
      <form ref={formRef} onSubmit={onSubmit} noValidate className="@container">
        <div className="grid gap-5 @4xl:grid-cols-[15rem_minmax(0,1fr)] @4xl:items-start print:block">
          <nav aria-label="Étapes de l'évaluation" className="hidden rounded-2xl border border-line bg-surface p-2 shadow-card @4xl:block print:hidden">
            <ol className="space-y-0.5">
              {STEPS.map((stepId, index) => {
                const done = index < reachable || firstIncomplete === -1;
                const current = index === step;
                const { short, summary } = GRID_DOMAINS[index] ?? { short: "Restitution", summary: "Score, fourchettes et validation" };
                return (
                  <li key={stepId}>
                    <button
                      type="button"
                      onClick={() => goTo(index)}
                      disabled={index > reachable}
                      aria-current={current ? "step" : undefined}
                      className={cn(
                        "flex min-h-(--button-height) w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors disabled:cursor-not-allowed",
                        current ? "bg-brand-soft" : "enabled:hover:bg-subtle",
                      )}
                    >
                      <NumberSquare active={current}>{index < GRID_DOMAINS.length ? twoDigits(index + 1) : <Check className="size-4" aria-hidden />}</NumberSquare>
                      <span className="min-w-0 flex-1 text-xs text-ink-muted">
                        <span className={cn("block text-[13px] leading-tight font-bold", index > reachable ? "text-ink-muted" : "text-ink")}>{short}</span>
                        {stepId === "theorie" ? `${qcmFor(automatic).length} questions sur le véhicule` : summary}
                      </span>
                      {done && !current && index < GRID_DOMAINS.length && (
                        <span className="shrink-0 text-brand">
                          <Check className="size-4" aria-hidden />
                          <span className="sr-only">terminé</span>
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card print:overflow-visible print:border-0 print:shadow-none">
            <div aria-hidden className="h-1 bg-subtle print:hidden">
              <div className="h-full bg-brand transition-[width] duration-300" style={{ width: `${percent}%` }} />
            </div>
            <div className="space-y-5 p-4 sm:p-6 sm:pt-3 print:p-0">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs print:hidden">
                <p className="font-bold text-ink">{last ? "Restitution et validation" : `Domaine ${step + 1} sur ${GRID_DOMAINS.length}`}</p>
                {tablet && (
                  <p className="flex items-center gap-1.5 text-ink-muted">
                    <span aria-hidden className="size-2 rounded-full bg-brand" />
                    Brouillon gardé sur la tablette
                  </p>
                )}
                <p className="text-ink-muted tabular-nums">{percent} %</p>
              </div>

              <header className="flex items-start gap-4 border-b border-line pb-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft font-bold text-brand tabular-nums">
                  {domain ? twoDigits(domain.number) : <Check className="size-5" aria-hidden />}
                </span>
                <div className="min-w-0">
                  <p className="eyebrow">{domain?.label ?? "Restitution"}</p>
                  <h2 ref={titleRef} tabIndex={-1} className="mt-1 scroll-mt-24 text-2xl leading-tight font-extrabold tracking-[-0.02em] text-ink outline-none">
                    {domain?.title ?? "Résultat et proposition de formation"}
                  </h2>
                  <p className="mt-1 text-sm text-ink-muted">
                    {domain
                      ? domain.id === "theorie" && automatic
                        ? `${qcmFor(true).length} questions (boîte automatique), trois réponses possibles, une seule bonne réponse.`
                        : domain.intro
                      : "La proposition automatique reste modifiable avant validation par le moniteur."}
                  </p>
                </div>
              </header>

              {id === "general" && <GeneralStep grid={grid} instructors={form.instructors} errors={errors} set={setGeneral} />}

              {id === "experience" && (
                <div className="grid gap-4 @lg:grid-cols-2">
                  <SelectField label="Permis déjà possédé" options={LICENCE_OPTIONS} value={grid.experience.licence} onChange={(licence) => setExperience({ licence })} />
                  <SelectField label="Temps de pratique cumulé" options={PRACTICE_OPTIONS} value={grid.experience.practice} onChange={(practice) => setExperience({ practice })} />
                  <SelectField label="Type de véhicule déjà conduit" options={VEHICLE_OPTIONS} value={grid.experience.vehicle} onChange={(vehicle) => setExperience({ vehicle })} />
                  <SelectField label="Contexte de l'expérience" options={CONTEXT_OPTIONS} value={grid.experience.context} onChange={(context) => setExperience({ context })} />
                  <div className="@lg:col-span-2">
                    <SelectField label="Zone habituelle d'évolution" options={ZONE_OPTIONS} value={grid.experience.zone} onChange={(zone) => setExperience({ zone })} />
                  </div>
                </div>
              )}
              {id === "experience" && notes}

              {id === "theorie" && <QcmStep grid={grid} automatic={automatic} errors={errors} onAnswer={(q, answer) => update({ ...grid, qcm: { ...grid.qcm, [q]: answer } })} />}

              {id === "perception" && (
                <div className="rounded-2xl bg-brand-soft p-4 text-sm text-ink">
                  <p className="font-bold">Protocole conseillé</p>
                  <ul className="mt-2 grid list-disc gap-x-6 gap-y-1 pl-5 @lg:grid-cols-2">
                    {PERCEPTION_PROTOCOL.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}

              {domain && domain.items.length > 0 && (
                <div className={cn("space-y-3", id === "experience" && "rounded-2xl border border-brand/30 bg-brand-soft p-4 @5xl:grid @5xl:grid-cols-[15rem_minmax(0,1fr)] @5xl:items-center @5xl:gap-4 @5xl:space-y-0")}>
                  {id === "experience" && (
                    <div>
                      <p className="eyebrow">Note du domaine</p>
                      <p className="font-bold text-ink">Appréciation du moniteur</p>
                      <p className="text-sm text-ink-muted">1 = aucune expérience · 4 = pratique régulière et autonome d&apos;une voiture</p>
                    </div>
                  )}
                  {domain.items.map((item, index) => (
                    <RatingField
                      key={item.id}
                      name={item.id}
                      number={id === "habiletes" ? index + 1 : undefined}
                      label={item.label}
                      hint={item.hint}
                      descriptors={domain.id === "experience" ? EXPERIENCE_DESCRIPTORS : GRID_DESCRIPTORS}
                      value={grid.scores[item.id]}
                      error={errors[`scores.${item.id}`]}
                      onChange={(score) => update({ ...grid, scores: { ...grid.scores, [item.id]: score } })}
                    />
                  ))}
                </div>
              )}

              {id !== "experience" && notes}

              {last && (
                <>
                  <SchoolGridReport result={gridResult(grid, automatic)} planned={grid.general.plannedGearbox} />
                  {form.provisional && (
                    <Alert tone="warning" title="Modèle à compléter" className="print:hidden">
                      Cette grille est celle du permis B : les questions propres à ce permis restent à ajouter.
                    </Alert>
                  )}
                  <DecisionStep grid={grid} instructors={form.instructors} automatic={automatic} errors={errors} set={setDecision}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:justify-end print:hidden">
                      {!tablet && <PrintButton variant="secondary" label="Imprimer la fiche" fileName={`Évaluation de départ - ${grid.general.fullName}`} />}
                      <Button onClick={lock} loading={pending}>
                        Valider et verrouiller
                        <Check className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </DecisionStep>
                  {state.status !== "idle" && state.message && (
                    <Alert key={state.attempt} tone={state.status === "success" ? "success" : "danger"} role={state.status === "success" ? "status" : "alert"}>
                      {state.message}
                    </Alert>
                  )}
                </>
              )}
            </div>
            <footer className="flex flex-col-reverse gap-3 border-t border-line bg-subtle/50 p-4 sm:flex-row sm:p-6 sm:items-center sm:justify-between print:hidden">
              <Button variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />} onClick={() => goTo(step - 1)} disabled={step === 0 || pending}>
                Précédent
              </Button>
              <p className={cn("text-center text-sm", refused || unsaved ? "font-semibold text-danger" : "text-ink-muted")}>
                {unsaved
                  ? "Brouillon non enregistré : vérifiez votre connexion."
                  : refused
                    ? "Complétez les champs signalés avant de continuer."
                    : "Les champs sont enregistrés automatiquement."}
              </p>
              {last ? (
                !tablet && (
                  <ButtonLink href="/gestion/evaluations">
                    Retour aux documents
                    <ArrowRight className="size-4" aria-hidden />
                  </ButtonLink>
                )
              ) : (
                <Button type="submit">
                  {step === GRID_DOMAINS.length - 1 ? "Calculer le résultat" : "Continuer"}
                  <ArrowRight className="size-4" aria-hidden />
                </Button>
              )}
            </footer>
          </div>
        </div>
      </form>
      {refused && <MissingFieldsToast key={check.attempt} />}
    </>
  );
}

/** The gérant's page header, on the form and on the locked sheet. */
export function GridHeader({ description, actions }: { description: string; actions?: ReactNode }) {
  return (
    <div className="xl:flex xl:items-center xl:gap-8">
      <BackLink href="/gestion/evaluations" className="xl:mb-0 xl:shrink-0">
        Retour aux documents
      </BackLink>
      <PageHeader eyebrow="Fiche d'évaluation de départ · REMC" title="Évaluation de départ" description={description} actions={actions} className="min-w-0 xl:flex-1" />
    </div>
  );
}

function DraftStatus({ saved }: { saved: keyof typeof DRAFT_TEXT }) {
  const [title, detail] = DRAFT_TEXT[saved];
  return (
    <p role="status" className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink shadow-sm print:hidden">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", saved === "error" ? "bg-danger" : "bg-brand")} />
      <span>
        {title}
        <span className="block font-normal text-ink-muted">{detail}</span>
      </span>
    </p>
  );
}

/** Goes away by itself: the signalled fields and the line next to « Continuer » stay. */
function MissingFieldsToast() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), TOAST_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 lg:bottom-6 print:hidden">
      <p role="alert" className="rounded-xl bg-ink px-5 py-3 text-sm font-semibold text-surface shadow-raised">
        Quelques informations sont encore nécessaires.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

type Errors = Record<string, string>;

const twoDigits = (n: number) => String(n).padStart(2, "0");

/** « 01 » in its square, before a step, a question or an exercise. */
function NumberSquare({ active, children }: { active?: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums",
        active ? "bg-brand text-on-brand" : "bg-brand-soft text-brand",
      )}
    >
      {children}
    </span>
  );
}

/** The school's instructors; a name typed before (or an instructor who left) stays in the list. */
const instructorOptions = (names: string[], value: string): GridOption[] =>
  [...new Set(value ? [...names, value] : names)].map((name) => ({ value: name, label: name }));

function GeneralStep({ grid, instructors, errors, set }: { grid: SchoolGrid; instructors: string[]; errors: Errors; set: (patch: Partial<SchoolGrid["general"]>) => void }) {
  const g = grid.general;
  type TextKey = { [K in keyof typeof g]: (typeof g)[K] extends string ? K : never }[keyof typeof g];
  type FlagKey = Exclude<keyof typeof g, TextKey>;
  const text = (key: TextKey, label: string, props: Partial<Parameters<typeof TextField>[0]> = {}) => (
    <TextField label={label} value={g[key]} maxLength={TEXT_MAX} error={errors[`general.${key}`]} onChange={(e) => set({ [key]: e.target.value })} {...props} />
  );
  const flag = (key: FlagKey, label: string) => <CheckField label={label} checked={g[key]} onChange={(checked) => set({ [key]: checked })} />;
  return (
    <>
      <div className="grid gap-4 @lg:grid-cols-2">
        {text("fullName", "Nom et prénom de l'élève", { required: true })}
        {text("birthDate", "Date de naissance", { required: true, type: "date" })}
        {text("phone", "Téléphone", { required: true, type: "tel", inputMode: "tel" })}
        {text("email", "Adresse e-mail", { required: true, type: "email" })}
        {text("date", "Date de l'évaluation", { required: true, type: "date" })}
        <SelectField
          label="Moniteur évaluateur"
          required
          options={instructorOptions(instructors, g.instructor)}
          value={g.instructor}
          error={errors["general.instructor"]}
          onChange={(instructor) => set({ instructor })}
        />
        <SelectField label="Méthode de passation" required options={METHOD_OPTIONS} value={g.mode} error={errors["general.mode"]} onChange={(mode) => set({ mode })} />
        <SelectField label="Support numérique utilisé" required options={SUPPORT_OPTIONS} value={g.support} error={errors["general.support"]} onChange={(support) => set({ support })} />
        <SelectField
          label="Boîte envisagée"
          required
          options={PLANNED_GEARBOX_OPTIONS}
          value={g.plannedGearbox}
          error={errors["general.plannedGearbox"]}
          onChange={(plannedGearbox) => set({ plannedGearbox })}
        />
        {text("vehicle", "Véhicule utilisé", { placeholder: "Ex. Renault Clio · AB-123-CD" })}
        {text("schooling", "Niveau scolaire")}
        {text("occupation", "Profession ou activité")}
        {text("nationality", "Nationalité")}
        {text("residence", "Lieu de résidence")}
      </div>
      <fieldset className="rounded-2xl border border-line bg-subtle/50 p-4">
        <legend className="px-1 text-sm font-bold text-ink">Situation réglementaire</legend>
        <div className="grid gap-2 @lg:grid-cols-2">
          {flag("otherLicence", "Autre catégorie de permis (hors AM et B1)")}
          {flag("cancelledLicence", "Permis annulé")}
          {flag("foreignLicence", "Permis étranger")}
          <div className={tile}>
            <label className="flex w-full items-center justify-between gap-3">
              Heures déjà effectuées dans une autre école
              <input
                inputMode="numeric"
                maxLength={3}
                placeholder="0"
                value={g.priorHours}
                aria-invalid={errors["general.priorHours"] ? true : undefined}
                aria-describedby={errors["general.priorHours"] ? "grille-heures-erreur" : undefined}
                onChange={(e) => set({ priorHours: e.target.value })}
                className={cn(inputStyles, "w-20! shrink-0")}
              />
            </label>
          </div>
        </div>
        {errors["general.priorHours"] && (
          <p id="grille-heures-erreur" className="mt-2 text-sm font-medium text-danger">
            {errors["general.priorHours"]}
          </p>
        )}
      </fieldset>
      <fieldset className="space-y-2 print:hidden">
        <legend className="mb-2 text-sm font-bold text-ink">Santé et sensorialité</legend>
        <div className="grid gap-2 @lg:grid-cols-2">
          {flag("visionCorrection", "Correction visuelle portée")}
          {flag("medicalVisit", "Visite médicale requise ou réalisée")}
          {flag("languageSupport", "Besoin d'un accompagnement linguistique")}
          {flag("accommodation", "Incompatibilité ou aménagement déclaré")}
        </div>
        <p className="flex items-start gap-2 text-sm text-ink-muted">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          Ces informations sensibles sont réservées au gérant et au moniteur évaluateur. Elles ne figurent jamais sur la fiche imprimée.
        </p>
      </fieldset>
      <div className="print:hidden">
        <NotesField
          label="Observations générales"
          placeholder="Préciser les besoins d'aménagement, de compréhension ou de santé utiles à la formation."
          value={g.observations}
          onChange={(observations) => set({ observations })}
        />
      </div>
    </>
  );
}

function QcmStep({ grid, automatic, errors, onAnswer }: { grid: SchoolGrid; automatic: boolean; errors: Errors; onAnswer: (question: string, answer: string) => void }) {
  const questions = qcmFor(automatic);
  const answered = questions.filter((q) => grid.qcm[q.id]).length;
  return (
    <div className="space-y-4">
      <p className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-subtle px-4 py-3 text-sm">
        <span role="status" className="font-bold text-ink tabular-nums">
          {answered} / {questions.length} réponses
        </span>
        <span className="text-ink-muted">{[...new Set(questions.map((q) => q.theme.toLowerCase()))].join(" · ").replace(/^./, (c) => c.toUpperCase())}</span>
      </p>
      {questions.map((q) => {
        const error = errors[`qcm.${q.id}`];
        return (
          <ChoiceGroup key={q.id} label={q.question} number={q.number} aside={q.theme} error={error}>
            <div className="grid gap-2 @2xl:grid-cols-3">
              {q.choices.map((choice) => {
                const checked = grid.qcm[q.id] === choice.value;
                return (
                  <label
                    key={choice.value}
                    className={cn(
                      "relative flex min-h-(--button-height) cursor-pointer items-center rounded-xl border px-3 py-2 text-sm text-ink has-focus-visible:ring-4 has-focus-visible:ring-brand/20",
                      checked ? "border-brand bg-brand-soft font-semibold" : "border-line-strong hover:bg-subtle",
                    )}
                  >
                    <input type="radio" name={q.id} value={choice.value} checked={checked} onChange={() => onAnswer(q.id, choice.value)} className="sr-only" />
                    {choice.label}
                  </label>
                );
              })}
            </div>
          </ChoiceGroup>
        );
      })}
    </div>
  );
}

type DecisionStepProps = {
  grid: SchoolGrid;
  instructors: string[];
  automatic: boolean;
  errors: Errors;
  set: (patch: Partial<SchoolGrid["decision"]>) => void;
  /** « Imprimer la fiche » and « Valider et verrouiller ». */
  children: ReactNode;
};

function DecisionStep({ grid, instructors, automatic, errors, set, children }: DecisionStepProps) {
  const d = grid.decision;
  const gearbox = d.gearbox === "manuelle" || d.gearbox === "automatique" ? (d.gearbox satisfies TrainingGearbox) : null;
  const range = gearbox && hoursRangeLabel(gridResult(grid, automatic).hours[gearbox]);
  return (
    <section aria-labelledby="grille-validation" className="space-y-4 rounded-2xl border border-line bg-subtle/50 p-4 sm:p-5">
      <header>
        <p className="eyebrow">Validation du moniteur</p>
        <h3 id="grille-validation" className="mt-1 text-xl font-extrabold tracking-[-0.02em] text-ink">
          Arrêter la proposition de formation
        </h3>
        <p className="mt-1 text-sm text-ink-muted">La fiche devient non modifiable après validation. Une correction nécessitera une nouvelle version.</p>
      </header>
      <div className="grid gap-4 @lg:grid-cols-2">
        <SelectField
          label="Moniteur validateur"
          required
          options={instructorOptions(instructors, d.validator)}
          value={d.validator}
          error={errors["decision.validator"]}
          onChange={(validator) => set({ validator })}
        />
        <SelectField
          label="Boîte retenue"
          required
          options={RETAINED_GEARBOX_OPTIONS}
          value={d.gearbox}
          error={errors["decision.gearbox"]}
          onChange={(value) => set({ gearbox: value })}
        />
        <TextField
          label="Volume retenu"
          required
          inputMode="numeric"
          maxLength={String(MAX_GRID_HOURS).length}
          value={d.hours}
          error={errors["decision.hours"]}
          hint={gearbox ? `Minimum réglementaire appliqué : ${LEGAL_MINIMUM[gearbox]} h. Fourchette estimée : ${range}.` : "Choisissez d'abord la boîte retenue."}
          onChange={(e) => set({ hours: e.target.value })}
        />
        <SelectField
          label="Décision du candidat"
          required
          options={DECISION_OPTIONS}
          value={d.candidate}
          error={errors["decision.candidate"]}
          onChange={(candidate) => set({ candidate })}
        />
        <TextField label="Date de la décision" required type="date" value={d.date} error={errors["decision.date"]} onChange={(e) => set({ date: e.target.value })} />
        <div className="self-end">
          <CheckField label="Appliquer une exception au minimum réglementaire" checked={d.exception} onChange={(exception) => set({ exception })} />
        </div>
      </div>
      <NotesField
        label="Motif obligatoire de l'exception"
        required={d.exception}
        placeholder="Préciser la catégorie de permis, l'annulation, le permis étranger ou les heures antérieures prises en compte."
        value={d.reason}
        error={errors["decision.reason"]}
        onChange={(reason) => set({ reason })}
      />
      <CheckField
        label="J'ai analysé les résultats avec le candidat et validé manuellement cette proposition."
        checked={d.analysed}
        error={errors["decision.analysed"]}
        onChange={(analysed) => set({ analysed })}
      />
      <p className="border-l-2 border-warning bg-warning-soft px-4 py-3 text-sm text-ink-muted">
        Minimums configurés : {LEGAL_MINIMUM.manuelle} h en boîte manuelle et {LEGAL_MINIMUM.automatique} h en boîte automatique. Toute exception est motivée et
        conservée dans la fiche.
      </p>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------

function SelectField({
  label,
  options,
  value,
  onChange,
  required,
  error,
}: {
  label: string;
  options: GridOption[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  error?: string;
}) {
  return (
    <Field label={label} required={required} error={error}>
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          value={value}
          required={required}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.value)}
          className={inputStyles}
        >
          {(required || !value) && <option value="">Choisir</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function NotesField({
  label,
  placeholder,
  value,
  onChange,
  required,
  error,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  error?: string;
}) {
  return (
    <Field label={label} required={required} error={error}>
      {({ id, describedBy, invalid }) => (
        <textarea
          id={id}
          rows={3}
          maxLength={NOTE_MAX}
          placeholder={placeholder}
          value={value}
          required={required}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.value)}
          className={cn(inputStyles, "h-auto py-2.5")}
        />
      )}
    </Field>
  );
}

const tile = "flex min-h-12 items-center rounded-xl border border-line bg-surface px-3 py-1.5 text-sm text-ink";

function CheckField({ label, checked, onChange, error }: { label: string; checked: boolean; onChange: (checked: boolean) => void; error?: string }) {
  return (
    <div>
      <label className={cn(tile, "cursor-pointer gap-3 hover:border-brand/40", error && "border-danger")}>
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={error ? true : undefined}
          className="size-5 shrink-0 accent-brand"
        />
        {label}
      </label>
      {error && <p className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}

/** One question of the QCM, framed in red when it was forgotten. */
function ChoiceGroup({ label, number, aside, error, children }: { label: string; number: number; aside: string; error?: string; children: ReactNode }) {
  return (
    <fieldset
      data-invalid={error ? "" : undefined}
      className={cn("rounded-2xl border p-4", error ? "border-danger bg-danger-soft/40" : "border-line")}
    >
      <legend className="float-left mb-3 w-full text-sm font-bold text-ink">
        <span className="mb-2 flex items-center gap-2.5 text-xs tracking-[0.12em] text-ink-muted uppercase">
          <NumberSquare>{twoDigits(number)}</NumberSquare>
          {aside}
        </span>
        {label}
      </legend>
      <div className="clear-both space-y-3">
        {children}
        {error && <GroupError>{error}</GroupError>}
      </div>
    </fieldset>
  );
}

function GroupError({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-sm font-medium text-danger">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

/** A note from 1 to 4; the line under it reads the descriptor of the note pointed at, else of the chosen one. */
function RatingField({
  name,
  number,
  label,
  hint,
  descriptors,
  value,
  error,
  onChange,
}: {
  name: string;
  number?: number;
  label: string;
  hint?: string;
  descriptors: Record<number, string>;
  value: number | undefined;
  error?: string;
  onChange: (score: number) => void;
}) {
  const [pointed, setPointed] = useState<number | null>(null);
  return (
    <fieldset
      data-invalid={error ? "" : undefined}
      className={cn("rounded-2xl border px-4 py-3", error ? "border-danger bg-danger-soft/40" : "border-line bg-surface")}
    >
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-col gap-3 @xl:flex-row @xl:items-center">
        {number && <NumberSquare>{twoDigits(number)}</NumberSquare>}
        <div className="min-w-0 flex-1">
          <p aria-hidden className="text-sm font-bold text-ink">
            {label}
          </p>
          {hint && <p className="text-sm text-ink-muted">{hint}</p>}
          <p aria-hidden className="text-xs text-ink-muted">
            Survolez une note pour lire son descripteur
          </p>
        </div>
        <div className="grid w-full shrink-0 grid-cols-4 gap-2 @xl:w-60" onMouseLeave={() => setPointed(null)}>
          {[1, 2, 3, 4].map((score) => (
            <label
              key={score}
              onMouseEnter={() => setPointed(score)}
              className={cn(
                "relative flex h-(--button-height) cursor-pointer items-center justify-center rounded-lg text-sm font-bold tabular-nums transition-colors has-focus-visible:ring-4 has-focus-visible:ring-brand/20",
                value === score ? "bg-brand text-on-brand" : "bg-subtle text-ink-muted hover:bg-brand-soft hover:text-brand",
              )}
            >
              <input type="radio" name={name} value={score} checked={value === score} onChange={() => onChange(score)} onFocus={() => setPointed(score)} onBlur={() => setPointed(null)} className="sr-only" />
              {score}
              {pointed === score && (
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute bottom-full z-10 mb-1.5 w-max max-w-64 rounded-lg bg-ink px-3 py-2 text-left text-xs leading-snug font-semibold text-surface shadow-raised print:hidden",
                    score === 1 ? "left-0" : score === 4 ? "right-0" : "left-1/2 -translate-x-1/2",
                  )}
                >
                  {score} · {descriptors[score]}
                </span>
              )}
              <span className="sr-only"> sur 4 : {descriptors[score]}</span>
            </label>
          ))}
        </div>
      </div>
      {error && (
        <div className="mt-2">
          <GroupError>{error}</GroupError>
        </div>
      )}
    </fieldset>
  );
}
