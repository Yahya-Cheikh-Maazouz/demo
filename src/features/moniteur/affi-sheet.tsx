"use client";

import { useActionState, useCallback, useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { Eraser, FileSignature, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { refreshOfflineCopy } from "@/components/moniteur/service-worker";
import { useOnline } from "@/components/moniteur/use-online";
import { INITIAL_PARCOURS_STATE, type ParcoursActionState } from "@/features/parcours/action-state";
import { validateAffiAction } from "@/features/parcours/actions";
import { AFFI_DEMO_MARK } from "@/features/parcours/training-meta";
import { useInstructorFeedback } from "./feedback";
import { bigButton } from "./lesson-card";
import { guardNetwork } from "./network-guard";
import { OnlineSubmitButton } from "./online-submit-button";

/** Width of the stored image: enough to read a signature, far below the 200 Ko limit. */
const EXPORT_WIDTH = 720;
const SIGNATURE_MAX_BYTES = 200 * 1024;
/** Total length of the strokes (CSS px) under which the pad counts as empty (a tap, a slip). */
const MIN_INK = 40;

type AffiSheetProps = {
  lessonId: string;
  studentName: string;
  /** "Conduite accompagnée · boîte manuelle, 20 h minimum" */
  summary: string;
  /** What the attestation will say, read before signing. */
  preview: Array<[label: string, value: string]>;
  /** A version already exists and must be revised. */
  revising: boolean;
  /** Every prerequisite is met, as the page was rendered (the API checks again). */
  ready: boolean;
  /** Id of the text saying why the button is disabled. */
  describedBy?: string;
};

/**
 * "Générer l'AFFI": the preview, then a full-screen pad where the instructor signs the attestation de fin de
 * formation initiale with a finger (same pad as the émargement, signature-sheet.tsx). Disabled
 * offline and while a prerequisite is missing; the API refuses it anyway ("prerequis").
 */
export function AffiSheet({ lessonId, studentName, summary, preview, revising, ready, describedBy }: AffiSheetProps) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const online = useOnline();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = (validated: boolean) => {
    setOpen(false);
    if (!validated) requestAnimationFrame(() => triggerRef.current?.focus());
  };
  return (
    <>
      <Button
        ref={triggerRef}
        fullWidth
        className={bigButton}
        icon={<FileSignature className="size-5" aria-hidden />}
        aria-haspopup="dialog"
        aria-describedby={describedBy}
        disabled={!online || !ready}
        title={online ? undefined : "Indisponible hors connexion"}
        onClick={() => {
          setSession((s) => s + 1);
          setOpen(true);
        }}
      >
        {revising ? "Générer la version révisée de l'AFFI" : "Générer l'AFFI"}
      </Button>
      {open && <AffiDialog key={session} lessonId={lessonId} studentName={studentName} summary={summary} preview={preview} revising={revising} onClose={close} />}
    </>
  );
}

function AffiDialog({
  lessonId,
  studentName,
  summary,
  preview,
  revising,
  onClose,
}: Omit<AffiSheetProps, "ready" | "describedBy"> & { onClose: (validated: boolean) => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<{ x: number; y: number } | null>(null);
  const ink = useRef(0);
  const [signature, setSignature] = useState("");
  const [tooHeavy, setTooHeavy] = useState(false);
  const titleId = useId();
  const statementId = useId();
  const hintId = useId();
  const errorRef = useRef<HTMLDivElement>(null);
  const { announce } = useInstructorFeedback();

  // A refusal or a network failure keeps the dialog open with the signature drawn.
  const [state, formAction] = useActionState(
    guardNetwork(async (prev: ParcoursActionState, formData: FormData) => {
      const next = await validateAffiAction(prev, formData);
      if (next.status === "success") {
        onClose(true);
        announce(next.message ?? "AFFI générée.");
        refreshOfflineCopy();
      }
      return next;
    }),
    INITIAL_PARCOURS_STATE,
  );

  useEffect(() => {
    if (state.status === "error") errorRef.current?.focus();
  }, [state]);

  /** Sizes the bitmap to the element (sharp on high-density screens); clears the drawing. */
  const setup = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(rect.width * ratio));
    canvas.height = Math.max(1, Math.round(rect.height * ratio));
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = getComputedStyle(canvas).color;
    context.fillStyle = context.strokeStyle;
    ink.current = 0;
    setSignature("");
    setTooHeavy(false);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    setup();
    // A rotation or a resize changes the pad: sign again on a clean pad.
    window.addEventListener("resize", setup);
    return () => {
      window.removeEventListener("resize", setup);
      if (dialog?.open) dialog.close();
    };
  }, [setup]);

  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);
    drawing.current = p;
    const context = event.currentTarget.getContext("2d");
    context?.beginPath();
    context?.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
    context?.fill();
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const last = drawing.current;
    if (!last) return;
    const p = point(event);
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    context.beginPath();
    context.moveTo(last.x, last.y);
    context.lineTo(p.x, p.y);
    context.stroke();
    ink.current += Math.hypot(p.x - last.x, p.y - last.y);
    drawing.current = p;
  };

  /** End of a stroke: exports a downscaled PNG for the form, once there is enough ink. */
  const onPointerUp = () => {
    if (!drawing.current) return;
    drawing.current = null;
    const canvas = canvasRef.current;
    if (!canvas || ink.current < MIN_INK) return;
    const scale = Math.min(1, EXPORT_WIDTH / canvas.width);
    const out = document.createElement("canvas");
    out.width = Math.round(canvas.width * scale);
    out.height = Math.round(canvas.height * scale);
    out.getContext("2d")?.drawImage(canvas, 0, 0, out.width, out.height);
    const dataUrl = out.toDataURL("image/png");
    const bytes = Math.floor(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);
    setTooHeavy(bytes > SIGNATURE_MAX_BYTES);
    setSignature(bytes > SIGNATURE_MAX_BYTES ? "" : dataUrl);
  };

  const signed = signature !== "";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={statementId}
      onCancel={(event) => {
        event.preventDefault();
        onClose(false);
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-surface p-0 text-ink backdrop:bg-ink/60 open:animate-[dialog-in_200ms_ease-out] sm:m-auto sm:h-[min(44rem,92dvh)] sm:max-w-2xl sm:rounded-3xl sm:shadow-raised"
    >
      <form action={formAction} className="flex h-full flex-col">
        <input type="hidden" name="lessonId" value={lessonId} />
        <input type="hidden" name="signature" value={signature} />

        <div className="flex items-start justify-between gap-3 border-b border-line px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 sm:px-6 sm:pt-5">
          <div className="min-w-0">
            <p className="eyebrow">AFFI · {studentName}</p>
            <h2 id={titleId} className="mt-1 text-xl font-extrabold tracking-[-0.02em] text-ink">
              Attestation de fin de formation initiale
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">{summary}</p>
          </div>
          <button
            type="button"
            onClick={() => onClose(false)}
            className="az-btn-icon -mr-2 shrink-0 text-ink-subtle hover:bg-subtle hover:text-ink"
            aria-label="Fermer sans générer"
          >
            <X className="size-6" aria-hidden />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 sm:px-6">
          <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm font-semibold text-ink">{AFFI_DEMO_MARK}</p>
          <dl className="grid gap-x-4 gap-y-1.5 rounded-2xl border border-line bg-subtle/50 px-4 py-3 text-sm sm:grid-cols-2" aria-label="Aperçu de l'attestation">
            {preview.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-semibold text-ink-subtle">{label}</dt>
                <dd className="font-semibold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p id={statementId} className="text-base font-semibold text-ink">
            Je certifie que {studentName} a terminé sa formation initiale.
            <span className="mt-0.5 block text-sm font-medium text-ink-muted">
              {revising ? "La version précédente est conservée." : "Son carnet de bord s'ouvre aussitôt."} L&apos;attestation ne remplace pas le rendez-vous préalable avec un
              accompagnateur.
            </span>
          </p>
          <div className="relative min-h-44 flex-1 overflow-hidden rounded-3xl border-2 border-dashed border-line-strong bg-subtle/50">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label="Zone de signature du moniteur"
              aria-describedby={hintId}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className="absolute inset-0 size-full cursor-crosshair touch-none text-ink"
            />
            <span aria-hidden className="pointer-events-none absolute inset-x-6 bottom-12 border-b border-line-strong" />
            {!signed && (
              <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-sm text-ink-subtle">
                Signez ici avec le doigt
              </span>
            )}
          </div>
          <p id={hintId} className="text-sm text-ink-muted">
            Vous signez dans le cadre. « Effacer » pour recommencer.
          </p>
          {tooHeavy && (
            <Alert tone="warning" role="alert">
              La signature est trop lourde. Effacez-la et recommencez plus simplement.
            </Alert>
          )}
          {state.status === "error" && (
            <div ref={errorRef} tabIndex={-1} className="rounded-2xl outline-none">
              <Alert key={state.attempt} tone="danger" role="alert" title="L'AFFI n'a pas été générée">
                {state.message}
              </Alert>
            </div>
          )}
        </div>

        <div className="grid grid-cols-[auto_1fr] gap-2 border-t border-line px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
          <Button variant="secondary" className={bigButton} icon={<Eraser className="size-5" aria-hidden />} onClick={setup}>
            Effacer
          </Button>
          <OnlineSubmitButton className={bigButton} disabled={!signed} pendingLabel="Génération…">
            Générer l&apos;AFFI
          </OnlineSubmitButton>
        </div>
      </form>
    </dialog>
  );
}
