"use client";

// A closed lesson of the student file: check its fingerprint, correct its duration.

import { useId, useState } from "react";
import { PencilLine } from "lucide-react";
import { inputStyles } from "@/components/ui/field";
import { CompactButton, DialogFooter, ErrorNote, ModuleDialog, useRun } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { formatHours } from "@/lib/format";
import { FIELD_DURATIONS } from "@/lib/pedagogy";
import { VerifySeal } from "../seal-details";
import { correctClosingAction, verifyClosingAction } from "./closing-actions";

type Props = { lessonId: string; title: string; hours: number; /** Last fingerprint on the screen. */ seen: string; canCorrect: boolean };

export function ClosingTools({ lessonId, title, hours, seen, canCorrect }: Props) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  return (
    <>
      <div className="mt-2 flex flex-wrap items-start gap-2">
        {/* Another version of the lesson: the previous verdict goes away. */}
        <VerifySeal key={seen} verify={() => verifyClosingAction(lessonId)} />
        {canCorrect && (
          <CompactButton onClick={() => setOpen(true)}>
            <PencilLine className="size-4" aria-hidden />
            Corriger la durée
          </CompactButton>
        )}
      </div>
      {done && (
        <p role="status" className="mt-1.5 text-[13px] font-medium text-success">
          {done}
        </p>
      )}
      {open && <CorrectDialog lessonId={lessonId} title={title} hours={hours} seen={seen} onClose={() => setOpen(false)} onDone={(message) => { setOpen(false); setDone(message); }} />}
    </>
  );
}

function CorrectDialog({ lessonId, title, hours, seen, onClose, onDone }: Omit<Props, "canCorrect"> & { onClose: () => void; onDone: (message: string) => void }) {
  const { pending, error, run } = useRun();
  const [duration, setDuration] = useState(hours);
  const [reason, setReason] = useState("");
  const id = useId();
  const diff = duration - hours;
  return (
    <ModuleDialog title="Corriger la durée de la séance" description={title} onClose={onClose}>
      <form
        noValidate
        className="space-y-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => correctClosingAction(lessonId, { durationHours: duration, reason, seen }), (result) => onDone(result.data.message));
        }}
      >
        <fieldset>
          <legend className="text-[13px] font-semibold text-ink">Durée réelle</legend>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {FIELD_DURATIONS.map((value) => (
              <label key={value} className={cn("flex min-h-(--button-height) cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold", duration === value ? "border-brand bg-brand-soft" : "border-line-strong")}>
                <input type="radio" name={`${id}-duree`} checked={duration === value} onChange={() => setDuration(value)} className="size-4 accent-brand" />
                {formatHours(value)}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor={`${id}-motif`} className="block text-[13px] font-semibold text-ink">
            Motif de la correction
          </label>
          <textarea id={`${id}-motif`} rows={3} maxLength={300} required value={reason} onChange={(event) => setReason(event.target.value)} className={cn(inputStyles, "mt-1.5 h-auto! py-2")} />
        </div>
        <p aria-live="polite" className="rounded-lg bg-subtle px-3 py-2 text-[13px] text-ink">
          {diff === 0 ? "Choisissez une autre durée." : `${formatHours(Math.abs(diff))} ${diff > 0 ? "en plus" : "en moins"} sur les heures effectuées de l'élève : seule la différence est comptée.`} La version signée et son
          empreinte sont conservées. Cette correction est faite par l&apos;école, sans nouvelle signature.
        </p>
        <ErrorNote>{error}</ErrorNote>
        <DialogFooter>
          <CompactButton onClick={onClose}>Annuler</CompactButton>
          <CompactButton type="submit" tone="green" disabled={pending || diff === 0}>
            {pending ? "Enregistrement…" : "Enregistrer la correction"}
          </CompactButton>
        </DialogFooter>
      </form>
    </ModuleDialog>
  );
}
