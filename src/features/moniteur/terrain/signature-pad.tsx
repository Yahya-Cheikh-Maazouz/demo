"use client";

// A signature pad of « Clôturer & signer » (M11 tab 4): the student (or the legal guardian of a
// minor) and the instructor each sign with a finger or a stylus, « Effacer » on each pad.
//
// Stored as strokes, not as an image (FieldSignature { format: "strokes" }): points normalized to
// the pad (0..1, 3 decimals), simplified on release so a signature stays under the API's limits
// (60 strokes, 600 points). SVG drawn through a ref while the finger moves (no React render per
// event), `touch-action: none` so the page never scrolls under the finger. Controlled: the closing
// tab keeps both pads in a draft on the device.
//
// Also the pad of the training contract (src/features/contrats/signature/): same strokes, same
// limits, with its own wording through `clearLabel`, `placeholder`, `error` and `labelAs`.

import { useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, PenLine, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fitStrokes, inkLength, normalizedPoint, svgPoints, type Point } from "@/features/schemas/strokes";
import { cn } from "@/lib/cn";

export type SignatureStrokes = Point[][];

/** Drawing box of the pad (its element keeps this 25:8 ratio). */
const PAD_W = 1000;
const PAD_H = 320;
const MIN_STEP_PX = 1.5;
const RAW_POINTS_MAX = 3000;
/** What the API accepts (instructor-sync.ts): 60 strokes, 600 points in all. */
const LIMITS = { maxStrokes: 60, maxTotal: 560, maxPerStroke: 300 } as const;
/** Ink (pad units) under which the pad counts as empty: a tap or a slip is not a signature. */
const MIN_INK = 140;
const STROKE_WIDTH = 6;

/** Signed: enough ink and at least the 4 points the API asks for. */
export function isSigned(strokes: ReadonlyArray<ReadonlyArray<Point>>): boolean {
  const points = strokes.reduce((sum, s) => sum + s.length, 0);
  return points >= 4 && inkLength(strokes, PAD_W, PAD_H) >= MIN_INK;
}

/** Keeps only well-formed strokes (a draft read back from the device may be anything). */
export function cleanSignature(value: unknown): SignatureStrokes {
  if (!Array.isArray(value)) return [];
  const out: SignatureStrokes = [];
  for (const stroke of value) {
    if (!Array.isArray(stroke)) continue;
    const points = stroke.filter(
      (p): p is Point => Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && typeof p[1] === "number" && Number.isFinite(p[0]) && Number.isFinite(p[1]),
    );
    if (points.length > 0) out.push(points.map(([x, y]) => [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]));
  }
  return out.slice(0, LIMITS.maxStrokes);
}

type SignaturePadProps = {
  /** « Signature élève (Léa Fontaine) ». */
  label: string;
  /** « Atteste avoir suivi la leçon de conduite ». */
  description?: string;
  value: SignatureStrokes;
  onChange: (next: SignatureStrokes) => void;
  disabled?: boolean;
  className?: string;
  /** Text of the clear button (« Effacer » by default; the contract says « Effacer le tracé »). */
  clearLabel?: string;
  /** Hint drawn in the empty pad (« Signer avec le doigt ou le stylet » by default). */
  placeholder?: string;
  /** Error shown under the pad (from the API), also announced with the drawing. */
  error?: string;
  /** Renders the label as a heading of this level instead of a paragraph (a signer card). */
  labelAs?: "p" | "h3" | "h4";
  /** False: no border, background or padding of its own (inside a card that already frames it). */
  framed?: boolean;
  /** The label stays the pad's accessible name but is not shown (the card's heading names the signer). */
  hideLabel?: boolean;
};

export function SignaturePad({
  label,
  description,
  value,
  onChange,
  disabled = false,
  className,
  clearLabel = "Effacer",
  placeholder = "Signer avec le doigt ou le stylet",
  error,
  labelAs: LabelTag = "p",
  framed = true,
  hideLabel = false,
}: SignaturePadProps) {
  const uid = useId();
  const liveRef = useRef<SVGPolylineElement>(null);
  const drawing = useRef<{ pointerId: number; points: Point[]; rect: DOMRect } | null>(null);
  const [full, setFull] = useState(false);
  const signed = isSigned(value);
  const empty = value.length === 0;
  const ids = { label: `${uid}-titre`, description: `${uid}-texte`, status: `${uid}-etat`, error: `${uid}-erreur` };

  function onPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (disabled || drawing.current) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    if (value.length >= LIMITS.maxStrokes) {
      setFull(true);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    const point = normalizedPoint(event.clientX, event.clientY, rect);
    drawing.current = { pointerId: event.pointerId, points: [point], rect };
    liveRef.current?.setAttribute("points", svgPoints([point], PAD_W, PAD_H));
  }

  function onPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const draw = drawing.current;
    if (!draw || event.pointerId !== draw.pointerId) return;
    const native = event.nativeEvent;
    const coalesced = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    let added = false;
    for (const e of coalesced.length > 0 ? coalesced : [native]) {
      if (draw.points.length >= RAW_POINTS_MAX) break;
      const point = normalizedPoint(e.clientX, e.clientY, draw.rect);
      const last = draw.points[draw.points.length - 1];
      if (Math.hypot((point[0] - last[0]) * draw.rect.width, (point[1] - last[1]) * draw.rect.height) < MIN_STEP_PX) continue;
      draw.points.push(point);
      added = true;
    }
    if (added) liveRef.current?.setAttribute("points", svgPoints(draw.points, PAD_W, PAD_H));
  }

  function onPointerEnd(event: ReactPointerEvent<SVGSVGElement>) {
    const draw = drawing.current;
    if (!draw || event.pointerId !== draw.pointerId) return;
    drawing.current = null;
    liveRef.current?.setAttribute("points", "");
    onChange(fitStrokes([...value, draw.points], LIMITS, PAD_W, PAD_H));
  }

  return (
    <div className={cn(framed && "rounded-2xl border border-line bg-surface p-3.5 sm:p-4", className)}>
      <div className={cn("flex items-start justify-between gap-3", hideLabel && "items-center")}>
        <div className="min-w-0">
          <LabelTag id={ids.label} className={hideLabel ? "sr-only" : "font-bold text-ink"}>
            {label}
          </LabelTag>
          {description && (
            <p id={ids.description} className="text-sm text-ink-muted">
              {description}
            </p>
          )}
        </div>
        <Button
          variant="secondary"
          // 48 px at least: signed with a finger, in the car.
          className="min-h-12 shrink-0 pc:min-h-(--button-height)"
          icon={<Trash2 className="size-4" aria-hidden />}
          disabled={disabled || empty}
          onClick={() => {
            setFull(false);
            onChange([]);
          }}
        >
          {clearLabel}
          <span className="sr-only"> : {label}</span>
        </Button>
      </div>

      <div className="relative mt-3">
        <svg
          viewBox={`0 0 ${PAD_W} ${PAD_H}`}
          role="img"
          aria-labelledby={ids.label}
          aria-describedby={[description ? ids.description : null, ids.status, error ? ids.error : null].filter(Boolean).join(" ")}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onLostPointerCapture={onPointerEnd}
          onContextMenu={(event) => event.preventDefault()}
          style={{ touchAction: "none" }}
          className={cn(
            "block aspect-25/8 h-auto w-full touch-none rounded-xl border-2 border-dashed bg-subtle/50 select-none [-webkit-touch-callout:none]",
            error && !signed ? "border-danger/60" : signed ? "border-success/40" : "border-line-strong",
            disabled ? "cursor-not-allowed opacity-60" : "cursor-crosshair",
          )}
        >
          {/* The line to sign on. */}
          <line x1={60} y1={PAD_H - 70} x2={PAD_W - 60} y2={PAD_H - 70} stroke="var(--color-line-strong)" strokeWidth={2} strokeDasharray="10 8" />
          <g fill="none" stroke="var(--color-ink)" strokeWidth={STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {value.map((stroke, index) => (
              <polyline key={index} points={svgPoints(stroke, PAD_W, PAD_H)} />
            ))}
            <polyline ref={liveRef} points="" />
          </g>
        </svg>
        {empty && (
          <p aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 px-4 text-center text-sm font-medium text-ink-subtle">
            <PenLine className="size-4 shrink-0" />
            {placeholder}
          </p>
        )}
      </div>

      {error && (
        <p id={ids.error} className="mt-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      <p id={ids.status} aria-live="polite" className={cn("mt-2 flex items-center gap-1.5 text-sm font-semibold", signed ? "text-success" : "text-ink-subtle")}>
        {signed ? (
          <>
            <Check className="size-4 shrink-0" aria-hidden />
            Signature tracée
          </>
        ) : full ? (
          "Trop de traits : effacez et signez à nouveau."
        ) : empty ? (
          "Pas encore signé"
        ) : (
          "Signature trop courte : continuez ou effacez."
        )}
      </p>
    </div>
  );
}
