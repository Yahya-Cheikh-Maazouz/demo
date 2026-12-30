"use client";

// « Dicter », under a text field: what is heard shows apart, is read and corrected, then goes where
// the cursor was with « Insérer ». The form's own button saves. See src/lib/dictation.ts.

import { useEffect, useId, useRef, useState } from "react";
import { Download, Mic, Square } from "lucide-react";
import { inputStyles } from "@/components/ui/field";
import { CompactButton } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { DICTATION_IDLE, createDictation, insertAt, type Dictation, type DictationState, type RecogniserClass } from "@/lib/dictation";

type DictationFieldProps = {
  /** Id of the textarea the text goes to. */
  targetId: string;
  /** « Remarques », « Bilan »: which field listens. */
  field: string;
  value: string;
  maxLength: number;
  onChange: (value: string) => void;
};

const browserRecogniser = () => {
  const w = window as unknown as Record<string, RecogniserClass | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/** Give it a `key` that changes with the lesson or the student: the microphone closes with it. */
export function DictationField({ targetId, field, value, maxLength, onChange }: DictationFieldProps) {
  const [state, setState] = useState<DictationState>(DICTATION_IDLE);
  /** The text as corrected; null while it is only what was heard. */
  const [corrected, setCorrected] = useState<string | null>(null);
  const dictation = useRef<Dictation | null>(null);
  const [caret, setCaret] = useState(0);
  const reviewId = useId();

  useEffect(() => {
    // The tablet is put away or another application opens: the microphone closes, the text heard stays.
    const hide = () => document.hidden && dictation.current?.stop();
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      dictation.current?.cancel();
    };
  }, []);

  function start() {
    const target = document.getElementById(targetId);
    // A field never touched has its cursor at 0: the text goes after what is already written.
    setCaret(target instanceof HTMLTextAreaElement && target.selectionEnd > 0 ? target.selectionEnd : value.length);
    setCorrected(null);
    dictation.current ??= createDictation(browserRecogniser(), setState);
    void dictation.current.start();
  }
  const cancel = () => {
    dictation.current?.cancel();
    setCorrected(null);
  };

  const { status, confirmed, provisional, notice } = state;
  const text = (corrected ?? confirmed).trim();
  const next = insertAt(value, caret, text);
  const extra = next.length - maxLength;

  return (
    <div className="mt-2 space-y-2" data-dictation={status}>
      {(status === "repos" || status === "verification") && (
        <CompactButton onClick={start} disabled={status === "verification"} aria-label={`Dicter dans « ${field} »`} className="min-h-11">
          <Mic className="size-4" aria-hidden />
          Dicter
        </CompactButton>
      )}
      {(status === "a_installer" || status === "installation") && (
        <div className="space-y-2 rounded-xl border border-line px-3 py-2.5 text-sm">
          <p className="text-ink">La dictée en français doit d&apos;abord être téléchargée sur l&apos;appareil. Votre voix n&apos;en sortira pas.</p>
          <div className="flex flex-wrap gap-2">
            <CompactButton onClick={() => void dictation.current?.install()} disabled={status === "installation"} className="min-h-11">
              <Download className="size-4" aria-hidden />
              {status === "installation" ? "Téléchargement…" : "Télécharger"}
            </CompactButton>
            <CompactButton onClick={cancel} className="min-h-11">
              Annuler
            </CompactButton>
          </div>
        </div>
      )}
      {(status === "ecoute" || status === "arret") && (
        <div className="space-y-2 rounded-xl border-2 border-danger/50 bg-danger-soft/40 px-3 py-2.5 text-sm">
          <p role="status" className="flex items-center gap-2 font-semibold text-danger">
            <span aria-hidden className="size-2.5 rounded-full bg-danger motion-safe:animate-pulse" />
            {status === "ecoute" ? `Micro ouvert : « ${field} » écoute` : "Micro coupé, fin de la transcription…"}
          </p>
          <p className="min-h-5 text-ink">
            {confirmed} {provisional && <span className="text-ink-muted italic">{provisional}…</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            <CompactButton onClick={() => dictation.current?.stop()} disabled={status === "arret"} className="min-h-11">
              <Square className="size-3.5" aria-hidden />
              Arrêter
            </CompactButton>
            <CompactButton onClick={cancel} className="min-h-11">
              Annuler
            </CompactButton>
          </div>
        </div>
      )}
      {status === "relecture" && (
        <div className="space-y-2 rounded-xl border border-line-strong px-3 py-2.5 text-sm">
          <label htmlFor={reviewId} className="font-semibold text-ink">
            Texte dicté : relisez et corrigez avant de l&apos;insérer
          </label>
          <textarea id={reviewId} rows={3} value={corrected ?? confirmed} onChange={(event) => setCorrected(event.target.value)} className={cn(inputStyles, "h-auto min-h-20 resize-y py-2 leading-relaxed")} />
          {extra > 0 && <p className="font-medium text-danger">{`Trop long pour ce champ : retirez ${extra} caractère${extra > 1 ? "s" : ""}.`}</p>}
          <div className="flex flex-wrap gap-2">
            <CompactButton
              tone="green"
              disabled={!text || extra > 0}
              onClick={() => {
                onChange(next);
                cancel();
              }}
              className="min-h-11"
            >
              Insérer
            </CompactButton>
            <CompactButton onClick={cancel} className="min-h-11">
              Annuler
            </CompactButton>
          </div>
        </div>
      )}
      <p role="status" className={notice ? "text-sm text-ink-muted" : "sr-only"}>
        {notice}
      </p>
    </div>
  );
}
