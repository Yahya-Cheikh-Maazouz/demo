"use client";

// « Schémas tactiles » (client feedback of 23 Nov 2026, M11 tab 2): the instructor picks a road
// background, draws with a finger or a stylus (Trajectoire élève, Trajectoire conseillée, Point de
// vigilance), erases, undoes, names the schema and saves it into the student's file.
//
// The drawing is SVG over the shared background (schema-backgrounds.tsx), with our tokens. Strokes
// are data: points normalized to the drawing (0..1, 3 decimals), simplified on release to stay far
// under the API's limits (SCHEMA_LIMITS). While a finger moves, only one <polyline> is updated
// through a ref (no React render per event, coalesced events when the browser gives them): smooth
// on a tablet. `touch-action: none` on the drawing, so the page never scrolls or zooms under it.
//
// Controlled (`value` / `onChange`): the tablet keeps the draft on the device (useFieldDraft), so a
// tablet that sleeps or reloads offline keeps what was drawn. `onSave` stores it (the tablet queues
// a SCHEMA_SAVE operation).

import { useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, CircleAlert, Eraser, Save, Shapes, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { SCHEMA_LIMITS, SCHEMA_TEMPLATES, SCHEMA_TOOLS, schemaTemplateLabel } from "@/lib/pedagogy";
import type { SchemaStroke, SchemaTemplateId, SchemaTool } from "@/lib/types";
import { SCHEMA_HEIGHT, SCHEMA_TOOL_STYLES, SCHEMA_VIEWBOX, SCHEMA_WIDTH, SchemaBackground } from "./schema-backgrounds";
import { SchemaStrokes, describeStrokes } from "./schema-preview";
import { hitsStroke, normalizedPoint, pointCount, simplifyTo, svgPoints, type Point } from "./strokes";

/** What is being drawn: kept by the caller (on the device for the tablet). */
export type SchemaDraft = {
  templateId: SchemaTemplateId;
  title: string;
  /** The title was typed: choosing another background no longer renames it. */
  titleTouched: boolean;
  strokes: SchemaStroke[];
};

/** A blank schema on `templateId` (the first background by default), titled after it. */
export function emptySchemaDraft(templateId: SchemaTemplateId = SCHEMA_TEMPLATES[0].id): SchemaDraft {
  return { templateId, title: schemaTemplateLabel(templateId), titleTouched: false, strokes: [] };
}

export type SchemaSaveResult = { ok: true; message: string } | { ok: false; message: string };

type EditorTool = SchemaTool | "gomme";

/** Movement (CSS px) under which a new point is not recorded: fewer points, same line. */
const MIN_STEP_PX = 1.5;
/** Raw points kept while drawing one stroke (simplified to SCHEMA_LIMITS.maxPointsPerStroke on release). */
const RAW_POINTS_MAX = 4000;
/** Simplification tolerance on release, in viewBox units (400 × 250): invisible at any size. */
const SIMPLIFY_TOLERANCE = 0.6;
/** Reach of the eraser around the finger, in viewBox units. */
const ERASER_RADIUS = 11;
/** Steps kept by « Annuler ». */
const HISTORY_MAX = 50;

type Snapshot = Pick<SchemaDraft, "templateId" | "strokes">;
type Notice = { tone: "success" | "danger"; text: string };

const TOO_HEAVY = "Ce schéma est trop chargé : effacez quelques traits avant d'en ajouter.";

type SchemaEditorProps = {
  value: SchemaDraft;
  onChange: (next: SchemaDraft) => void;
  onSave: (draft: SchemaDraft) => Promise<SchemaSaveResult>;
  /** « Enregistrer dans le dossier élève ». */
  saveLabel?: string;
  /** Why saving is not possible now (read-only school, archived student…): the button stays disabled and says it. */
  disabledReason?: string | null;
  className?: string;
};

export function SchemaEditor({
  value,
  onChange,
  onSave,
  saveLabel = "Enregistrer dans le dossier élève",
  disabledReason = null,
  className,
}: SchemaEditorProps) {
  const uid = useId();
  const [tool, setTool] = useState<EditorTool>("eleve");
  const [choosing, setChoosing] = useState(false);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const liveRef = useRef<SVGPolylineElement>(null);
  const drawing = useRef<{ pointerId: number; tool: SchemaTool; points: Point[]; rect: DOMRect } | null>(null);
  const erasing = useRef<{ pointerId: number; before: SchemaStroke[]; strokes: SchemaStroke[]; rect: DOMRect } | null>(null);

  const ids = {
    tools: `${uid}-outils`,
    help: `${uid}-aide`,
    title: `${uid}-titre`,
    titleError: `${uid}-titre-erreur`,
    notice: `${uid}-message`,
  };
  const described = describeStrokes(value.strokes);
  const templateLabel = schemaTemplateLabel(value.templateId);

  /** A change the instructor can undo. */
  function commit(next: SchemaDraft) {
    const before: Snapshot = { templateId: value.templateId, strokes: value.strokes };
    setHistory((h) => [...h, before].slice(-HISTORY_MAX));
    onChange(next);
  }

  function chooseTemplate(templateId: SchemaTemplateId) {
    if (templateId === value.templateId) return;
    setNotice(null);
    // The strokes belong to the old background: they go with it (« Annuler » brings both back).
    commit({ ...value, templateId, strokes: [], title: value.titleTouched ? value.title : schemaTemplateLabel(templateId) });
  }

  function undo() {
    const last = history.at(-1);
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setNotice(null);
    onChange({ ...value, ...last, title: value.titleTouched ? value.title : schemaTemplateLabel(last.templateId) });
  }

  function clearAll() {
    if (value.strokes.length === 0) return;
    setNotice(null);
    commit({ ...value, strokes: [] });
  }

  // --- Drawing (pointer events: finger, stylus, mouse) -------------------------------------

  function onPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // One finger draws; a second one (a palm, a pinch) is ignored.
    if (drawing.current || erasing.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    const point = normalizedPoint(event.clientX, event.clientY, rect);
    setNotice(null);

    if (tool === "gomme") {
      erasing.current = { pointerId: event.pointerId, before: value.strokes, strokes: value.strokes, rect };
      eraseAt(point);
      return;
    }
    if (value.strokes.length >= SCHEMA_LIMITS.maxStrokes || pointCount(value.strokes) >= SCHEMA_LIMITS.maxPoints) {
      setNotice({ tone: "danger", text: TOO_HEAVY });
      return;
    }
    drawing.current = { pointerId: event.pointerId, tool, points: [point], rect };
    const live = liveRef.current;
    if (live) {
      const style = SCHEMA_TOOL_STYLES[tool];
      live.setAttribute("stroke", style.color);
      live.setAttribute("stroke-width", String(style.width));
      if (style.dash) live.setAttribute("stroke-dasharray", style.dash);
      else live.removeAttribute("stroke-dasharray");
      live.setAttribute("points", svgPoints([point], SCHEMA_WIDTH, SCHEMA_HEIGHT));
    }
  }

  function eraseAt(point: Point) {
    const current = erasing.current;
    if (!current) return;
    const kept = current.strokes.filter((s) => !hitsStroke(s.points, point, ERASER_RADIUS, SCHEMA_WIDTH, SCHEMA_HEIGHT));
    if (kept.length === current.strokes.length) return;
    current.strokes = kept;
    onChange({ ...value, strokes: kept });
  }

  function onPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const native = event.nativeEvent;
    // Every position the screen reported since the last frame: smoother curves on a tablet.
    const coalesced = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    const events = coalesced.length > 0 ? coalesced : [native];

    const erase = erasing.current;
    if (erase && event.pointerId === erase.pointerId) {
      for (const e of events) eraseAt(normalizedPoint(e.clientX, e.clientY, erase.rect));
      return;
    }
    const draw = drawing.current;
    if (!draw || event.pointerId !== draw.pointerId) return;
    let added = false;
    for (const e of events) {
      if (draw.points.length >= RAW_POINTS_MAX) break;
      const point = normalizedPoint(e.clientX, e.clientY, draw.rect);
      const last = draw.points[draw.points.length - 1];
      if (Math.hypot((point[0] - last[0]) * draw.rect.width, (point[1] - last[1]) * draw.rect.height) < MIN_STEP_PX) continue;
      draw.points.push(point);
      added = true;
    }
    if (added) liveRef.current?.setAttribute("points", svgPoints(draw.points, SCHEMA_WIDTH, SCHEMA_HEIGHT));
  }

  function onPointerEnd(event: ReactPointerEvent<SVGSVGElement>) {
    const erase = erasing.current;
    if (erase && event.pointerId === erase.pointerId) {
      erasing.current = null;
      if (erase.strokes !== erase.before) {
        const before: Snapshot = { templateId: value.templateId, strokes: erase.before };
        setHistory((h) => [...h, before].slice(-HISTORY_MAX));
      }
      return;
    }
    const draw = drawing.current;
    if (!draw || event.pointerId !== draw.pointerId) return;
    drawing.current = null;
    liveRef.current?.setAttribute("points", "");
    const points = simplifyTo(draw.points, SCHEMA_LIMITS.maxPointsPerStroke, SCHEMA_WIDTH, SCHEMA_HEIGHT, SIMPLIFY_TOLERANCE);
    if (pointCount(value.strokes) + points.length > SCHEMA_LIMITS.maxPoints) {
      setNotice({ tone: "danger", text: TOO_HEAVY });
      return;
    }
    commit({ ...value, strokes: [...value.strokes, { tool: draw.tool, points }] });
  }

  // --- Saving -------------------------------------------------------------------------------

  async function save() {
    if (saving || disabledReason) return;
    const title = value.title.replace(/\s+/g, " ").trim();
    if (!title) {
      setTitleError("Donnez un titre au schéma.");
      document.getElementById(ids.title)?.focus();
      return;
    }
    if (value.strokes.length === 0) {
      setNotice({ tone: "danger", text: "Tracez au moins une trajectoire ou un point de vigilance avant d'enregistrer." });
      return;
    }
    setTitleError(null);
    setSaving(true);
    let result: SchemaSaveResult;
    try {
      result = await onSave({ ...value, title });
    } catch (error) {
      result = { ok: false, message: error instanceof Error ? error.message : "Le schéma n'a pas pu être enregistré sur cet appareil. Réessayez." };
    }
    setSaving(false);
    setNotice({ tone: result.ok ? "success" : "danger", text: result.message });
    if (result.ok) setHistory([]);
  }

  const chip =
    "inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand";

  return (
    <div className={cn("space-y-4", className)}>
      <div>
        <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
          <svg viewBox={SCHEMA_VIEWBOX} aria-hidden="true" className="aspect-[8/5] w-20 shrink-0 rounded-lg border border-line bg-subtle">
            <SchemaBackground templateId={value.templateId} />
          </svg>
          <p className="min-w-0 flex-1 text-sm text-ink-muted">
            <span className="block font-semibold text-ink">{templateLabel}</span>
            {SCHEMA_TEMPLATES.find((t) => t.id === value.templateId)?.description}
          </p>
          <Button variant="secondary" ref={toggleRef} className="shrink-0 scroll-mt-24 max-sm:w-full" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
            <Shapes className="size-4" aria-hidden />
            {choosing ? "Fermer" : "Changer de fond"}
          </Button>
        </div>
        {choosing && (
          <ul aria-label="Fonds de schéma" className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {SCHEMA_TEMPLATES.map((template) => {
              const checked = template.id === value.templateId;
              return (
                <li key={template.id}>
                  <button
                    type="button"
                    aria-pressed={checked}
                    onClick={() => {
                      chooseTemplate(template.id);
                      setChoosing(false);
                      // The grid closes under the finger: back to its button, just above the drawing.
                      toggleRef.current?.focus();
                    }}
                    className={cn(
                      "flex h-full w-full cursor-pointer flex-col rounded-xl border p-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                      checked ? "border-brand bg-brand-soft/60" : "border-line-strong bg-surface hover:bg-subtle",
                    )}
                  >
                    <svg viewBox={SCHEMA_VIEWBOX} aria-hidden="true" className="aspect-[8/5] w-full rounded-lg border border-line bg-subtle">
                      <SchemaBackground templateId={template.id} />
                    </svg>
                    <span className="mt-1.5 block text-[13px] font-bold text-ink">{template.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-subtle/60 p-3 sm:flex-row sm:items-center sm:justify-between">
        <fieldset className="min-w-0">
          <legend id={ids.tools} className="sr-only">
            Outil de dessin
          </legend>
          <div className="flex flex-wrap gap-2">
            {[...SCHEMA_TOOLS.map((t) => ({ id: t.id as EditorTool, label: t.label })), { id: "gomme" as const, label: "Gomme" }].map((option) => {
              const checked = tool === option.id;
              const style = option.id === "gomme" ? null : SCHEMA_TOOL_STYLES[option.id];
              return (
                <label
                  key={option.id}
                  className={cn(
                    chip,
                    checked ? "border-brand bg-surface text-ink ring-2 ring-brand/30" : "border-transparent bg-surface/70 text-ink-muted hover:bg-surface hover:text-ink",
                  )}
                >
                  <input type="radio" name={`${uid}-outil`} value={option.id} checked={checked} onChange={() => setTool(option.id)} className="sr-only" />
                  {style ? (
                    // The colour AND the line style tell the tools apart (never the colour alone).
                    <svg viewBox="0 0 28 10" className="h-2.5 w-7 shrink-0" aria-hidden="true">
                      <line
                        x1={3}
                        y1={5}
                        x2={25}
                        y2={5}
                        stroke={style.color}
                        strokeWidth={3.5}
                        strokeLinecap="round"
                        strokeDasharray={style.dash ? (option.id === "vigilance" ? "0.1 5" : "6 4") : undefined}
                      />
                    </svg>
                  ) : (
                    <Eraser className="size-4 shrink-0" aria-hidden />
                  )}
                  {option.label}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="flex shrink-0 gap-2">
          <Button variant="secondary" icon={<Undo2 className="size-5" aria-hidden />} onClick={undo} disabled={history.length === 0}>
            Annuler<span className="sr-only"> le dernier changement</span>
          </Button>
          <Button variant="danger-ghost" icon={<Trash2 className="size-5" aria-hidden />} onClick={clearAll} disabled={value.strokes.length === 0}>
            Effacer<span className="sr-only"> tous les traits</span>
          </Button>
        </div>
      </div>

      <div>
        <svg
          viewBox={SCHEMA_VIEWBOX}
          role="img"
          aria-label={`Schéma ${templateLabel} : ${described || "aucun tracé pour l'instant"}`}
          aria-describedby={ids.help}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onLostPointerCapture={onPointerEnd}
          onContextMenu={(event) => event.preventDefault()}
          style={{ touchAction: "none" }}
          className={cn(
            "block aspect-8/5 h-auto w-full touch-none overflow-hidden rounded-2xl border border-line-strong bg-subtle select-none [-webkit-touch-callout:none]",
            tool === "gomme" ? "cursor-cell" : "cursor-crosshair",
          )}
        >
          <SchemaBackground templateId={value.templateId} />
          <SchemaStrokes strokes={value.strokes} />
          <polyline ref={liveRef} points="" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" />
        </svg>
        <p id={ids.help} className="mt-2 text-sm text-ink-subtle">
          {tool === "gomme"
            ? "Gomme : passez le doigt sur un trait pour l'effacer."
            : `${SCHEMA_TOOL_STYLES[tool].label} : dessinez avec le doigt ou le stylet. Un appui seul pose un point.`}
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1 space-y-1.5">
          <label htmlFor={ids.title} className="text-sm font-semibold text-ink">
            Titre du schéma
          </label>
          <input
            id={ids.title}
            className={inputStyles}
            value={value.title}
            maxLength={SCHEMA_LIMITS.titleMax}
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={titleError ? true : undefined}
            aria-describedby={titleError ? ids.titleError : undefined}
            onChange={(event) => {
              setTitleError(null);
              onChange({ ...value, title: event.target.value, titleTouched: true });
            }}
          />
          {titleError && (
            <p id={ids.titleError} className="flex items-center gap-1.5 text-sm font-medium text-danger">
              <CircleAlert className="size-4 shrink-0" aria-hidden />
              {titleError}
            </p>
          )}
        </div>
        <Button
          className="sm:mt-7"
          icon={<Save className="size-5 shrink-0" aria-hidden />}
          loading={saving}
          disabled={Boolean(disabledReason)}
          aria-describedby={disabledReason ? `${uid}-indisponible` : undefined}
          onClick={() => void save()}
        >
          {/* May wrap in a narrow column (the button itself never wraps its content). */}
          <span className="text-center leading-tight whitespace-normal">{saveLabel}</span>
        </Button>
      </div>
      {disabledReason && (
        <p id={`${uid}-indisponible`} className="text-sm text-ink-muted">
          {disabledReason}
        </p>
      )}

      <div aria-live="polite" id={ids.notice}>
        {notice && (
          <p
            role={notice.tone === "danger" ? "alert" : undefined}
            className={cn(
              "flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm font-medium",
              notice.tone === "success" ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
            )}
          >
            {notice.tone === "success" ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
            {notice.text}
          </p>
        )}
      </div>
    </div>
  );
}
