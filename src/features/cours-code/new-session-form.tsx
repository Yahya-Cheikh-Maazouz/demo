"use client";

import { useActionState, useRef, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CalendarPlus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Field, TextField, inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { cn } from "@/lib/cn";
import type { Instructor } from "@/lib/types";
import { INITIAL_NEW_CODE_SESSION_STATE, type CodeSessionField } from "./action-state";
import { formatSessionDuration } from "./session-meta";
import { createCodeSessionAction } from "./staff-actions";

/** Same defaults as the API's (a room named « Salle de code », 15 places, 1 h 30 at 18:00). */
const DEFAULT_ROOM = "Salle de code";
const DEFAULT_CAPACITY = "15";
const DEFAULT_TIME = "18:00";
const DURATIONS = ["1", "1.5", "2"] as const;
const DEFAULT_DURATION = "1.5";

function SelectField({
  label,
  name,
  defaultValue,
  error,
  children,
}: {
  label: string;
  name: CodeSessionField;
  defaultValue: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <Field label={label} error={error} required>
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          name={name}
          defaultValue={defaultValue}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          required
          className={inputStyles}
        >
          {children}
        </select>
      )}
    </Field>
  );
}

/**
 * « Nouvelle séance » (staff, planning.gerer). The API refuses a session when the instructor has a
 * lesson, a leave or another session then, or when the room is taken: its reasons are listed.
 * `today` / `defaultDate`: Paris days ("YYYY-MM-DD") computed from the API's `now`.
 */
export function NewSessionForm({
  themes,
  instructors,
  offices,
  today,
  defaultDate,
}: {
  themes: string[];
  instructors: Instructor[];
  offices: string[];
  today: string;
  defaultDate: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const [state, formAction] = useActionState(createCodeSessionAction, INITIAL_NEW_CODE_SESSION_STATE);
  useFocusAfterError(formRef, state, undefined, alertRef);

  const v = (name: CodeSessionField, fallback: string) => state.values?.[name] ?? fallback;
  const e = (name: CodeSessionField) => (state.status === "error" ? state.fieldErrors?.[name] : undefined);
  const conflictLines = state.status === "error" && state.code === "conflit" ? (state.message ?? "").split("\n").filter(Boolean) : [];
  const duration = v("durationHours", DEFAULT_DURATION);

  return (
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} noValidate className="space-y-3">
      {state.status === "error" && (
        <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert tone="danger" role="alert" title={state.code === "conflit" ? "Créneau indisponible" : "La séance n'a pas été créée"}>
            {conflictLines.length > 0 ? (
              <ul className="list-disc space-y-0.5 pl-4">
                {conflictLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : (
              state.message
            )}
          </Alert>
        </div>
      )}
      {state.status === "success" && (
        <Alert
          tone="success"
          title="Séance créée"
          action={
            state.sessionId ? (
              <Link
                href={`/gestion/cours-code/${state.sessionId}`}
                className="inline-flex min-h-(--button-height) items-center gap-1 text-sm font-semibold text-brand underline-offset-2 hover:underline"
              >
                Voir la séance
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : undefined
          }
        >
          {state.message}
        </Alert>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <TextField label="Date" name="date" type="date" min={today} defaultValue={v("date", defaultDate)} required error={e("date")} />
        <TextField label="Heure de début" name="time" type="time" step={900} defaultValue={v("time", DEFAULT_TIME)} required error={e("time")} />

        <fieldset aria-describedby={e("durationHours") ? "code-session-duration-error" : undefined}>
          <legend className="text-sm font-semibold text-ink">
            Durée
            <span className="text-danger" aria-hidden>
              {" "}
              *
            </span>
          </legend>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {DURATIONS.map((value) => (
              <label
                key={value}
                className={cn(
                  "flex h-(--button-height) cursor-pointer items-center justify-center rounded-lg border border-line-strong bg-surface text-sm font-semibold text-ink transition-colors",
                  "hover:bg-subtle has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand",
                  "has-focus-visible:ring-4 has-focus-visible:ring-brand/25",
                )}
              >
                <input type="radio" name="durationHours" value={value} defaultChecked={duration === value} className="sr-only" />
                {formatSessionDuration(Number(value))}
              </label>
            ))}
          </div>
          {e("durationHours") && (
            <p id="code-session-duration-error" className="mt-1.5 text-sm font-medium text-danger">
              {e("durationHours")}
            </p>
          )}
        </fieldset>

        <SelectField label="Thème" name="theme" defaultValue={v("theme", "")} error={e("theme")}>
          <option value="" disabled>
            Choisir un thème
          </option>
          {themes.map((theme) => (
            <option key={theme} value={theme}>
              {theme}
            </option>
          ))}
        </SelectField>

        <SelectField label="Moniteur" name="instructorId" defaultValue={v("instructorId", instructors[0]?.id ?? "")} error={e("instructorId")}>
          {instructors.map((i) => (
            <option key={i.id} value={i.id}>
              {i.firstName} {i.lastName}
            </option>
          ))}
        </SelectField>

        <SelectField label="Agence" name="office" defaultValue={v("office", offices[0] ?? "")} error={e("office")}>
          {offices.map((office) => (
            <option key={office} value={office}>
              {office}
            </option>
          ))}
        </SelectField>

        <TextField label="Salle" name="room" defaultValue={v("room", DEFAULT_ROOM)} maxLength={60} autoComplete="off" required error={e("room")} />
        <TextField
          label="Nombre de places"
          name="capacity"
          type="number"
          inputMode="numeric"
          min={1}
          max={60}
          defaultValue={v("capacity", DEFAULT_CAPACITY)}
          required
          error={e("capacity")}
          hint="Les élèves réservent jusqu'à cette limite."
        />
      </div>

      <div className="flex justify-end border-t border-line pt-3">
        <SubmitButton icon={<CalendarPlus className="size-4" aria-hidden />} pendingLabel="Création…">
          Créer la séance
        </SubmitButton>
      </div>
    </form>
  );
}
