"use client";

// Fields of a contract signature, to put inside the caller's <form>: the drawing pad (« Effacer le
// tracé »), the « Lu et approuvé » checkbox and the hidden inputs the Server Action reads:
//   signature    JSON { format: "strokes", strokes }
//   acknowledged "1" when ticked
//   device       short label of this device (« Ordinateur · Chrome »), 80 characters at most
// The draft (strokes, checkbox) lives in useSignatureDraft(), called ABOVE the <form>: the form is
// keyed by the action's attempt (React resets its DOM after an action) and the drawing must
// survive an error. Used face to face (wizard, step 6) and for the remote signature (student and
// parent spaces, with the SMS code next to it).

import { useId, useState } from "react";
import { SignaturePad, isSigned, type SignatureStrokes } from "@/features/moniteur/terrain/signature-pad";
import { SIGNATURE_ACKNOWLEDGEMENT } from "@/lib/contract-rules";
import { cn } from "@/lib/cn";
import { deviceLabel } from "./device-label";

export type SignatureDraft = {
  strokes: SignatureStrokes;
  setStrokes: (next: SignatureStrokes) => void;
  acknowledged: boolean;
  setAcknowledged: (next: boolean) => void;
  /** Enough ink and the box ticked: the submit button can be enabled. */
  ready: boolean;
  /** Label of this device, known after the first render (never read during the render). */
  device: string;
  reset: () => void;
};

export function useSignatureDraft(): SignatureDraft {
  const [strokes, setStrokes] = useState<SignatureStrokes>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [device, setDevice] = useState("");
  return {
    strokes,
    // The device is read from the browser when the person draws (an event, never the render).
    setStrokes: (next) => {
      setStrokes(next);
      if (!device) setDevice(deviceLabel());
    },
    acknowledged,
    setAcknowledged,
    ready: isSigned(strokes) && acknowledged,
    device,
    reset: () => {
      setStrokes([]);
      setAcknowledged(false);
    },
  };
}

type SignatureFieldsProps = {
  draft: SignatureDraft;
  /** Accessible name of the pad, also its visible title: « Signature de l'élève — Jules Durand ». */
  label: string;
  description?: string;
  disabled?: boolean;
  /** API errors: "signature" (drawing refused), "acknowledged" (box not ticked). */
  errors?: { signature?: string; acknowledged?: string };
  /** Heading level of the pad's title inside a card. */
  labelAs?: "p" | "h3" | "h4";
  /** Text next to the box: a mention, then « — » and the rest. */
  acknowledgement?: string;
  /** Keep `label` as the pad's accessible name only (a signer card already shows who signs). */
  hideLabel?: boolean;
  className?: string;
};

export function SignatureFields({ draft, label, description, disabled = false, errors, labelAs = "p", acknowledgement = SIGNATURE_ACKNOWLEDGEMENT, hideLabel = false, className }: SignatureFieldsProps) {
  const [mention, ...rest] = acknowledgement.split(" — ");
  const ackId = useId();
  const ackErrorId = `${ackId}-erreur`;
  return (
    <div className={cn("space-y-3", className)}>
      <SignaturePad
        label={label}
        description={description}
        value={draft.strokes}
        onChange={draft.setStrokes}
        disabled={disabled}
        clearLabel="Effacer le tracé"
        placeholder="Signer ici : souris, doigt ou stylet"
        error={errors?.signature}
        labelAs={labelAs}
        framed={false}
        hideLabel={hideLabel}
      />
      <div>
        <label
          htmlFor={ackId}
          className={cn(
            "flex min-h-(--button-height) cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-sm transition-colors",
            draft.acknowledged ? "border-brand/40 bg-brand-soft/50" : "border-line-strong bg-surface hover:bg-subtle",
            disabled && "cursor-not-allowed opacity-60",
            errors?.acknowledged && !draft.acknowledged && "border-danger/60",
          )}
        >
          <input
            id={ackId}
            type="checkbox"
            checked={draft.acknowledged}
            onChange={(event) => draft.setAcknowledged(event.target.checked)}
            disabled={disabled}
            aria-invalid={errors?.acknowledged && !draft.acknowledged ? true : undefined}
            aria-describedby={errors?.acknowledged ? ackErrorId : undefined}
            className="mt-0.5 size-5 shrink-0 accent-brand"
          />
          <span className="text-ink">
            <strong className="font-bold">{mention}</strong> — {rest.join(" — ")}
          </span>
        </label>
        {errors?.acknowledged && !draft.acknowledged && (
          <p id={ackErrorId} className="mt-1.5 text-sm font-semibold text-danger">
            {errors.acknowledged}
          </p>
        )}
      </div>
      <input type="hidden" name="signature" value={JSON.stringify({ format: "strokes", strokes: draft.strokes })} />
      <input type="hidden" name="acknowledged" value={draft.acknowledged ? "1" : ""} />
      <input type="hidden" name="device" value={draft.device} />
    </div>
  );
}
