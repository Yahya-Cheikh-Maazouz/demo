"use client";

// « Autorisations d'enseigner » (Réglages, Conformité): the number and its validity, one instructor
// at a time. The tablet refuses to close a lesson the authorisation does not cover.

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, inputStyles } from "@/components/ui/field";
import { saveAuthorizationAction } from "@/features/moniteur/staff/closing-actions";
import { useRun } from "@/features/relances/ui";
import { formatDate } from "@/lib/format";
import type { TeachingAuthorization } from "@/lib/mock/closing";

function AuthorizationRow({ value }: { value: TeachingAuthorization }) {
  const { pending, error, run } = useRun();
  const [number, setNumber] = useState(value.number ?? "");
  const [validUntil, setValidUntil] = useState(value.validUntil ?? "");
  const [saved, setSaved] = useState(false);
  const changed = number.trim() !== (value.number ?? "") || validUntil !== (value.validUntil ?? "");
  return (
    <li>
      <form
        noValidate
        className="py-4"
        onSubmit={(event) => {
          event.preventDefault();
          setSaved(false);
          run(() => saveAuthorizationAction(value.instructorId, { number, validUntil }), () => setSaved(true));
        }}
      >
        <fieldset className="grid items-start gap-3 sm:grid-cols-[1fr_12rem_auto]">
          <legend className="mb-1.5 text-sm font-bold text-ink">{value.name}</legend>
          <Field label="Numéro" hint={value.number ? undefined : "À compléter : sans numéro, ses séances ne se clôturent pas sur la tablette."}>
            {({ id, describedBy }) => <input id={id} value={number} maxLength={40} autoComplete="off" aria-describedby={describedBy} onChange={(event) => setNumber(event.target.value)} className={inputStyles} />}
          </Field>
          <Field label="Valable jusqu'au" hint={value.validUntil ? undefined : "Date non renseignée."}>
            {({ id, describedBy }) => <input id={id} type="date" value={validUntil} aria-describedby={describedBy} onChange={(event) => setValidUntil(event.target.value)} className={inputStyles} />}
          </Field>
          <Button type="submit" variant="secondary" className="sm:mt-7" loading={pending} disabled={!changed}>
            Enregistrer
          </Button>
        </fieldset>
        {value.updatedAt && <p className="mt-1.5 text-xs text-ink-subtle">Modifiée le {formatDate(value.updatedAt)} par {value.updatedBy}.</p>}
        {error && <Alert tone="danger" role="alert" className="mt-2">{error}</Alert>}
        {saved && !changed && <p role="status" className="mt-1.5 text-sm font-medium text-success">Autorisation enregistrée. Les séances déjà clôturées gardent celle de leur date.</p>}
      </form>
    </li>
  );
}

export function AuthorizationsForm({ values }: { values: TeachingAuthorization[] }) {
  return <ul className="-my-4 divide-y divide-line">{values.map((value) => <AuthorizationRow key={value.instructorId} value={value} />)}</ul>;
}
