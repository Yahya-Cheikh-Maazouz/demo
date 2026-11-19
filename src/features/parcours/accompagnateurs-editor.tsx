"use client";

import { useActionState, useRef, useState } from "react";
import { Trash2, UserPlus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, TextField, inputStyles } from "@/components/ui/field";
import { RevealValue } from "@/components/ui/reveal-value";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFocusAfterError } from "@/components/ui/use-focus-after-error";
import { maskPhone } from "@/lib/format";
import type { Accompagnateur } from "@/lib/types";
import { INITIAL_PARCOURS_STATE, type ParcoursActionState } from "./action-state";
import { addAccompagnateurAction, removeAccompagnateurAction } from "./actions";

const MAX_ACCOMPAGNATEURS = 5;

type Props = {
  studentId: string;
  firstName: string;
  accompagnateurs: Accompagnateur[];
  /** Offered relationships (from the API). Empty: read-only list. */
  relationships: string[];
  canManage: boolean;
};

/**
 * Accompagnateurs of an AAC / CS student in the staff file: name, relationship, phone (masked by
 * default). The legal guardian of a minor is added first by the API when the profile is chosen.
 */
export function AccompagnateursEditor({ studentId, firstName, accompagnateurs, relationships, canManage }: Props) {
  const [notice, setNotice] = useState<ParcoursActionState | null>(null);
  return (
    <div className="space-y-3">
      {accompagnateurs.length === 0 ? (
        <p className="rounded-2xl bg-subtle px-4 py-3 text-sm text-ink-muted">
          Aucun accompagnateur : ajoutez au moins la personne présente au rendez-vous préalable.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {accompagnateurs.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0">
                <p className="font-semibold text-ink">{a.name}</p>
                <p className="text-sm text-ink-muted">{a.relationship}</p>
                <div className="mt-0.5 text-sm">
                  <RevealValue
                    value={a.phone}
                    masked={maskPhone(a.phone)}
                    maskedLabel={`masqué, se termine par ${a.phone.replace(/\D/g, "").slice(-2)}`}
                    noun={`le téléphone de ${a.name}`}
                  />
                </div>
              </div>
              {canManage && <RemoveButton studentId={studentId} accompagnateur={a} onDone={setNotice} />}
            </li>
          ))}
        </ul>
      )}
      {notice?.message && (
        <Alert key={notice.attempt} tone={notice.status === "success" ? "success" : "danger"} role={notice.status === "error" ? "alert" : "status"}>
          {notice.message}
        </Alert>
      )}
      {canManage && accompagnateurs.length < MAX_ACCOMPAGNATEURS && (
        <AddButton studentId={studentId} firstName={firstName} relationships={relationships} onDone={setNotice} />
      )}
    </div>
  );
}

function AddButton({
  studentId,
  firstName,
  relationships,
  onDone,
}: {
  studentId: string;
  firstName: string;
  relationships: string[];
  onDone: (state: ParcoursActionState) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [phone, setPhone] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [state, formAction] = useActionState(async (prev: ParcoursActionState, formData: FormData) => {
    const next = await addAccompagnateurAction(prev, formData);
    if (next.status === "success") {
      onDone(next);
      setOpen(false);
      setName("");
      setRelationship("");
      setPhone("");
    }
    return next;
  }, INITIAL_PARCOURS_STATE);
  useFocusAfterError(formRef, state, undefined, errorRef);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  return (
    <>
      <Button ref={triggerRef} variant="secondary" icon={<UserPlus className="size-4" aria-hidden />} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Ajouter un accompagnateur
      </Button>
      <Dialog open={open} onClose={close} title="Ajouter un accompagnateur" description={`Une personne avec qui ${firstName} conduira après l'AFFI.`}>
        <form key={state.attempt ?? 0} ref={formRef} action={formAction} className="space-y-4">
          <input type="hidden" name="studentId" value={studentId} />
          <TextField
            label="Prénom et nom"
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            autoComplete="off"
            required
            error={fieldErrors?.name}
          />
          <Field label="Lien avec l'élève" required error={fieldErrors?.relationship}>
            {({ id, describedBy, invalid }) => (
              <select
                id={id}
                name="relationship"
                value={relationship}
                onChange={(event) => setRelationship(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                required
                className={inputStyles}
              >
                <option value="" disabled>
                  Choisir…
                </option>
                {relationships.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <TextField
            label="Téléphone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            hint="10 chiffres commençant par 0, ou +33."
            required
            error={fieldErrors?.phone}
          />
          {state.status === "error" && !fieldErrors && (
            <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
              <Alert key={state.attempt} tone="danger" role="alert">
                {state.message}
              </Alert>
            </div>
          )}
          {fieldErrors && (
            <p role="alert" className="sr-only">
              {state.message}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={close}>
              Annuler
            </Button>
            <SubmitButton pendingLabel="Ajout…">Ajouter</SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}

function RemoveButton({
  studentId,
  accompagnateur,
  onDone,
}: {
  studentId: string;
  accompagnateur: Accompagnateur;
  onDone: (state: ParcoursActionState) => void;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(async (prev: ParcoursActionState, formData: FormData) => {
    const next = await removeAccompagnateurAction(prev, formData);
    if (next.status === "success") {
      onDone(next);
      setOpen(false);
    }
    return next;
  }, INITIAL_PARCOURS_STATE);
  return (
    <>
      <Button
        variant="danger-ghost"
        icon={<Trash2 className="size-4" aria-hidden />}
        aria-haspopup="dialog"
        aria-label={`Retirer ${accompagnateur.name}`}
        onClick={() => setOpen(true)}
      >
        Retirer
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Retirer ${accompagnateur.name} ?`}
        description="Cette personne ne figurera plus parmi les accompagnateurs. Un rendez-vous préalable déjà enregistré garde son nom."
      >
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="studentId" value={studentId} />
          <input type="hidden" name="accompagnateurId" value={accompagnateur.id} />
          <input type="hidden" name="name" value={accompagnateur.name} />
          {state.status === "error" && (
            <Alert key={state.attempt} tone="danger" role="alert">
              {state.message}
            </Alert>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Garder
            </Button>
            <SubmitButton variant="danger" pendingLabel="Retrait…">
              Retirer
            </SubmitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}
