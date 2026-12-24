"use client";

import { useActionState, useId, useRef, useState } from "react";
import { CircleAlert, PencilLine } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import type { TrainingGearbox, TrainingProfile } from "@/lib/types";
import { INITIAL_PARCOURS_STATE, type ParcoursActionState } from "./action-state";
import { updateTrainingAction } from "./actions";
import { useFocusFirstInvalid } from "./use-focus-invalid";
import { GEARBOX_META, TRAINING_GEARBOXES, TRAINING_PROFILES, TRAINING_PROFILE_META } from "./training-meta";

/** Youngest age of each profile (the API checks it too): AAC from 15, CS from 18. */
const MINIMUM_AGE: Record<TrainingProfile, number> = { B: 15, AAC: 15, CS: 18 };

type TrainingFormProps = {
  studentId: string;
  firstName: string;
  age: number;
  profile: TrainingProfile;
  gearbox: TrainingGearbox;
  /** Paris day the code was obtained ("YYYY-MM-DD"), or null while it is not. */
  codeObtainedOn: string | null;
  /** Paris day of the API's "now" ("YYYY-MM-DD"): the code date cannot be later. */
  today: string;
  /** The AFFI is signed: the profile can still change, the AFFI stays recorded. */
  affiValidated: boolean;
  /** Small button with this text instead of the full-width « Modifier la formation ». */
  trigger?: string;
};

function ChoiceGroup<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  error,
}: {
  name: string;
  legend: string;
  options: Array<{ value: T; label: string; hint: string; disabled?: boolean }>;
  value: T;
  onChange: (value: T) => void;
  error?: string;
}) {
  const errorId = useId();
  return (
    <fieldset aria-describedby={error ? errorId : undefined} data-invalid={error ? true : undefined}>
      <legend className="text-sm font-semibold text-ink">{legend}</legend>
      <div className="mt-2 space-y-2">
        {options.map((option) => {
          const checked = value === option.value;
          return (
            <label
              key={option.value}
              className={cn(
                "flex min-h-14 items-start gap-3 rounded-2xl border px-4 py-3 transition-colors",
                option.disabled ? "cursor-not-allowed border-line bg-subtle/60" : "cursor-pointer",
                !option.disabled && (checked ? "border-brand bg-brand-soft" : "border-line-strong bg-surface hover:bg-subtle"),
                "has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/20",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                disabled={option.disabled}
                onChange={() => onChange(option.value)}
                className="mt-0.5 size-5 shrink-0 accent-brand"
              />
              <span className="min-w-0">
                <span className={cn("block font-semibold", option.disabled ? "text-ink-subtle" : "text-ink")}>{option.label}</span>
                <span className="block text-sm text-ink-muted">{option.hint}</span>
              </span>
            </label>
          );
        })}
      </div>
      {error && (
        <p id={errorId} className="mt-2 flex items-start gap-1.5 text-sm font-medium text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </fieldset>
  );
}

/**
 * "Modifier la formation" in the staff student file: profile (formation traditionnelle B, AAC, CS),
 * gearbox (BM / BA) and the code (ETG). The student's menu follows the profile at once.
 */
export function TrainingEditButton(props: TrainingFormProps) {
  const { studentId, firstName, age, today, affiValidated, trigger } = props;
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(props.profile);
  const [gearbox, setGearbox] = useState(props.gearbox);
  const [codeObtained, setCodeObtained] = useState(props.codeObtainedOn !== null);
  const [codeDay, setCodeDay] = useState(props.codeObtainedOn ?? "");
  const [notice, setNotice] = useState<ParcoursActionState | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const [state, formAction] = useActionState(async (prev: ParcoursActionState, formData: FormData) => {
    const next = await updateTrainingAction(prev, formData);
    if (next.status !== "error") {
      setNotice(next);
      setOpen(false);
    }
    return next;
  }, INITIAL_PARCOURS_STATE);
  useFocusFirstInvalid(formRef, state, errorRef);

  const openDialog = () => {
    // Starts from what the file shows now.
    setProfile(props.profile);
    setGearbox(props.gearbox);
    setCodeObtained(props.codeObtainedOn !== null);
    setCodeDay(props.codeObtainedOn ?? "");
    setNotice(null);
    setOpen(true);
  };

  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const generalError = state.status === "error" && !fieldErrors ? state.message : null;

  return (
    <div className="grid gap-3">
      <Button
        ref={triggerRef}
        variant="secondary"
        fullWidth={!trigger}
        size={trigger ? "sm" : "md"}
        className={trigger && "h-7! min-h-0! rounded-md! px-2! text-[13px]! font-medium! max-lg:h-10!"}
        icon={!trigger && <PencilLine className="size-4" aria-hidden />}
        aria-haspopup="dialog"
        onClick={openDialog}
      >
        {trigger ?? "Modifier la formation"}
      </Button>
      {notice?.message && (
        <Alert key={notice.attempt} tone={notice.status === "success" ? "success" : "info"}>
          {notice.message}
        </Alert>
      )}
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          requestAnimationFrame(() => triggerRef.current?.focus());
        }}
        title={`Formation de ${firstName}`}
        description="Le profil choisi détermine l'espace de l'élève : « Mon parcours » apparaît en AAC et en CS."
      >
        <form key={state.attempt ?? 0} ref={formRef} action={formAction} className="space-y-5">
          <input type="hidden" name="studentId" value={studentId} />
          <ChoiceGroup<TrainingProfile>
            name="profile"
            legend="Profil de formation"
            value={profile}
            onChange={setProfile}
            error={fieldErrors?.profile}
            options={TRAINING_PROFILES.map((key) => {
              const tooYoung = age < MINIMUM_AGE[key];
              return {
                value: key,
                label: TRAINING_PROFILE_META[key].full,
                hint: tooYoung ? `Dès ${MINIMUM_AGE[key]} ans : ${firstName} a ${age} ans.` : TRAINING_PROFILE_META[key].hint,
                disabled: tooYoung && key !== props.profile,
              };
            })}
          />
          <ChoiceGroup<TrainingGearbox>
            name="gearbox"
            legend="Boîte de vitesses"
            value={gearbox}
            onChange={setGearbox}
            error={fieldErrors?.gearbox}
            options={TRAINING_GEARBOXES.map((key) => ({
              value: key,
              label: `${GEARBOX_META[key].label} (${GEARBOX_META[key].short})`,
              hint: GEARBOX_META[key].hint,
            }))}
          />
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-ink">Code de la route (ETG)</legend>
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                name="codeObtained"
                value="1"
                checked={codeObtained}
                onChange={(event) => setCodeObtained(event.target.checked)}
                className="size-5 shrink-0 accent-brand"
              />
              <span className="font-semibold text-ink">Code obtenu</span>
            </label>
            {codeObtained && (
              <TextField
                label="Date d'obtention"
                type="date"
                name="codeObtainedAt"
                value={codeDay}
                max={today}
                onChange={(event) => setCodeDay(event.target.value)}
                required
                error={fieldErrors?.codeObtainedAt}
              />
            )}
          </fieldset>
          {affiValidated && profile === "B" && (
            <Alert tone="warning">
              L&apos;AFFI de {firstName} est déjà validée : elle reste enregistrée, mais « Mon parcours » et le carnet de bord
              disparaîtront de son espace.
            </Alert>
          )}
          {generalError && (
            <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
              <Alert key={state.attempt} tone="danger" role="alert">
                {generalError}
              </Alert>
            </div>
          )}
          {fieldErrors && (
            <p role="alert" className="sr-only">
              {state.message}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
