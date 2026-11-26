"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { CalendarOff, CalendarPlus, Send } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Field, inputStyles } from "@/components/ui/field";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { guardNetwork } from "@/features/moniteur/network-guard";
import { OnlineSubmitButton } from "@/features/moniteur/online-submit-button";
import { cn } from "@/lib/cn";
import type { Filiere, SecretariatRequestKind } from "@/lib/types";
import { HALF_HOURS, INITIAL_REQUEST_STATE, REQUEST_DETAILS_MAX, REQUEST_OBJECT_MAX, type RequestActionState } from "./action-state";
import { sendRequestAction } from "./actions";
import { REQUEST_KIND_LABELS } from "./meta";

export type RequestStudentOption = { id: string; firstName: string; lastName: string; filiere: Filiere };

type Draft = { kind: SecretariatRequestKind; studentId: string; date: string; startTime: string; endTime: string; object: string; details: string };

const KINDS: Array<{ kind: SecretariatRequestKind; icon: typeof CalendarPlus }> = [
  { kind: "creneau_eleve", icon: CalendarPlus },
  { kind: "indisponibilite", icon: CalendarOff },
];

const PLACEHOLDERS: Record<SecretariatRequestKind, string> = {
  creneau_eleve: "Ex. : Créneau de rattrapage avant l'examen blanc",
  indisponibilite: "Ex. : Rendez-vous médical",
};

const HINTS: Record<SecretariatRequestKind, string> = {
  creneau_eleve: "Un créneau de 1 h à 3 h, du lundi au samedi. Validé, il s'ajoute à votre planning et à celui de l'élève.",
  indisponibilite:
    "Le secrétariat valide votre demande, bloque la période sur votre planning et déplace les leçons déjà prévues.",
};

export type RequestFormProps = {
  /** The instructor's active students (slot proposals only). */
  students: RequestStudentOption[];
  /** Paris day "YYYY-MM-DD": no request in the past. */
  today: string;
  /** Day shown at first (tomorrow). */
  defaultDay: string;
  defaultKind: SecretariatRequestKind;
  defaultStudentId?: string | null;
  /** Only this kind, without the mode switch (Terrain « Mes indisponibilités »). */
  lockedKind?: SecretariatRequestKind;
};

/**
 * « Transmettre une demande au secrétariat » (M8), two modes: « Proposer un créneau élève »
 * (student, date, time range, object, details) and « Déclarer une indisponibilité » (date, time
 * range, object, details). The secretariat validates or refuses it with a comment.
 */
export function RequestForm({ students, today, defaultDay, defaultKind, defaultStudentId = null, lockedKind }: RequestFormProps) {
  const initialKind = lockedKind ?? defaultKind;
  const fresh = (kind: SecretariatRequestKind): Draft => ({
    kind,
    studentId: defaultStudentId && students.some((s) => s.id === defaultStudentId) ? defaultStudentId : "",
    date: defaultDay,
    startTime: "10:00",
    endTime: "12:00",
    object: "",
    details: "",
  });
  const [draft, setDraft] = useState<Draft>(() => fresh(initialKind));
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const kindErrorId = `${uid}-type-erreur`;
  const detailsCounterId = `${uid}-compteur`;

  const [state, formAction] = useActionState(
    guardNetwork(async (prev: RequestActionState, formData: FormData): Promise<RequestActionState> => {
      const next = await sendRequestAction({ status: prev.status, attempt: prev.attempt }, formData);
      if (next.status === "success") setDraft((d) => ({ ...fresh(d.kind), studentId: "" }));
      return next;
    }),
    INITIAL_REQUEST_STATE,
  );
  useFocusAfterError(formRef, state, undefined, alertRef);
  useEffect(() => {
    if (state.status === "success") successRef.current?.focus();
  }, [state]);

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const slot = draft.kind === "creneau_eleve";

  return (
    // Remounted on every result: React resets a form's DOM after an action, even controlled fields.
    <form key={state.attempt ?? 0} ref={formRef} action={formAction} noValidate className="space-y-4">
      {state.status === "success" && state.message && (
        <div ref={successRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert tone="success" title="Demande envoyée au secrétariat">
            {state.message}
          </Alert>
        </div>
      )}

      {lockedKind ? (
        <input type="hidden" name="kind" value={lockedKind} />
      ) : (
        <fieldset aria-describedby={errors?.kind ? kindErrorId : undefined}>
          <legend className="text-sm font-semibold text-ink">Type de demande</legend>
          <div className="mt-1.5 grid gap-2 rounded-2xl border border-line bg-subtle/60 p-1 sm:grid-cols-2">
            {KINDS.map(({ kind, icon: Icon }) => {
              const checked = draft.kind === kind;
              return (
                <label
                  key={kind}
                  className={cn(
                    "flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-center text-sm font-semibold transition-colors",
                    "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
                    checked ? "bg-surface text-brand shadow-card" : "text-ink-muted hover:text-ink",
                  )}
                >
                  <input type="radio" name="kind" value={kind} checked={checked} onChange={() => set("kind", kind)} className="sr-only" />
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {REQUEST_KIND_LABELS[kind]}
                </label>
              );
            })}
          </div>
          {errors?.kind && (
            <p id={kindErrorId} className="mt-1.5 text-sm font-medium text-danger">
              {errors.kind}
            </p>
          )}
        </fieldset>
      )}

      <p className="rounded-2xl bg-subtle px-3.5 py-2.5 text-sm text-ink-muted">{HINTS[draft.kind]}</p>

      {slot && (
        <Field label="Élève" required error={errors?.studentId} hint={students.length === 0 ? "Aucun élève actif : proposez le créneau depuis l'accueil." : undefined}>
          {({ id, describedBy, invalid }) => (
            <select
              id={id}
              name="studentId"
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className={inputStyles}
              value={draft.studentId}
              disabled={students.length === 0}
              onChange={(event) => set("studentId", event.target.value)}
            >
              <option value="">Choisissez un élève</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.firstName} {s.lastName} ({s.filiere})
                </option>
              ))}
            </select>
          )}
        </Field>
      )}

      <Field label="Date" required error={errors?.date}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            type="date"
            name="date"
            min={today}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className={inputStyles}
            value={draft.date}
            onChange={(event) => set("date", event.target.value)}
          />
        )}
      </Field>

      <fieldset>
        <legend className="text-sm font-semibold text-ink">
          Plage horaire
          <span className="text-danger" aria-hidden>
            {" "}
            *
          </span>
        </legend>
        <div className="mt-1.5 grid grid-cols-2 gap-3">
          <TimeSelect label="De" name="startTime" value={draft.startTime} error={errors?.startTime} onChange={(value) => set("startTime", value)} />
          <TimeSelect label="À" name="endTime" value={draft.endTime} error={errors?.endTime} onChange={(value) => set("endTime", value)} />
        </div>
      </fieldset>

      <Field label="Objet" required error={errors?.object}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            name="object"
            maxLength={REQUEST_OBJECT_MAX}
            autoComplete="off"
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            placeholder={PLACEHOLDERS[draft.kind]}
            className={inputStyles}
            value={draft.object}
            onChange={(event) => set("object", event.target.value)}
          />
        )}
      </Field>

      <Field
        label="Précisions pour le secrétariat"
        error={errors?.details}
        labelAside={
          <span id={detailsCounterId} className={cn("text-xs tabular-nums", draft.details.length > REQUEST_DETAILS_MAX ? "font-semibold text-danger" : "text-ink-subtle")}>
            {draft.details.length} / {REQUEST_DETAILS_MAX}
            <span className="sr-only"> caractères</span>
          </span>
        }
      >
        {({ id, describedBy, invalid }) => (
          <textarea
            id={id}
            name="details"
            rows={3}
            aria-describedby={[describedBy, detailsCounterId].filter(Boolean).join(" ")}
            aria-invalid={invalid || undefined}
            placeholder="Informations utiles : véhicule, lieu de rendez-vous, leçons à déplacer…"
            className={cn(inputStyles, "h-auto min-h-24 resize-y py-3 leading-relaxed")}
            value={draft.details}
            onChange={(event) => set("details", event.target.value)}
          />
        )}
      </Field>

      {state.status === "error" && !state.fieldErrors && (
        <div ref={alertRef} tabIndex={-1} className="rounded-2xl outline-none">
          <Alert key={state.attempt} tone="danger" role="alert" title="La demande n'a pas été envoyée">
            {state.message}
          </Alert>
        </div>
      )}

      <OnlineSubmitButton size="lg" fullWidth icon={<Send className="size-4" aria-hidden />} pendingLabel="Envoi…">
        Envoyer au secrétariat
      </OnlineSubmitButton>
    </form>
  );
}

function TimeSelect({
  label,
  name,
  value,
  error,
  onChange,
}: {
  label: string;
  name: "startTime" | "endTime";
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} error={error}>
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          name={name}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={cn(inputStyles, "tabular-nums")}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          {HALF_HOURS.map((time) => (
            <option key={time} value={time}>
              {time}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
