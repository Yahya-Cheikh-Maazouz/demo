// A pedagogical schema rendered from its data (background + strokes as SVG polylines), for the
// galleries of the Bureau, the tablet, the staff file and the student space. Server-safe: no hooks,
// no browser API, so it renders in Server Components and inside client ones alike.
//
// Accessibility: the drawing is one `role="img"` whose name is the schema's title followed by what
// it shows (« 1 trajectoire élève, 1 trajectoire conseillée, 1 point de vigilance »). The tools
// differ by colour AND by line style (solid, dashed, dotted); `legend` lists them in words.

import { cn } from "@/lib/cn";
import type { FieldSchema, SchemaStroke, SchemaTool } from "@/lib/types";
import { SCHEMA_HEIGHT, SCHEMA_TOOL_STYLES, SCHEMA_VIEWBOX, SCHEMA_WIDTH, SchemaBackground } from "./schema-backgrounds";

const TOOL_ORDER: SchemaTool[] = ["eleve", "conseillee", "vigilance"];

/** « 2 trajectoires élève », « 1 trajectoire conseillée », « 3 points de vigilance ». */
function countLabel(tool: SchemaTool, count: number): string {
  const many = count > 1;
  switch (tool) {
    case "eleve":
      return `${count} ${many ? "trajectoires" : "trajectoire"} élève`;
    case "conseillee":
      return `${count} ${many ? "trajectoires conseillées" : "trajectoire conseillée"}`;
    case "vigilance":
      return `${count} ${many ? "points" : "point"} de vigilance`;
  }
}

/** What the strokes show, in words (« 1 trajectoire élève, 1 point de vigilance »); "" when empty. */
export function describeStrokes(strokes: ReadonlyArray<SchemaStroke>): string {
  return TOOL_ORDER.map((tool) => {
    const count = strokes.filter((s) => s.tool === tool).length;
    return count > 0 ? countLabel(tool, count) : null;
  })
    .filter((part): part is string => part !== null)
    .join(", ");
}

const toPoints = (points: ReadonlyArray<[number, number]>) =>
  points.map(([x, y]) => `${Math.round(x * SCHEMA_WIDTH * 10) / 10},${Math.round(y * SCHEMA_HEIGHT * 10) / 10}`).join(" ");

/**
 * The strokes of a schema as SVG, to put after <SchemaBackground> inside an
 * `<svg viewBox={SCHEMA_VIEWBOX}>` (the tablet's canvas reuses it for the strokes already drawn).
 * A single-point stroke is drawn as a dot.
 */
export function SchemaStrokes({ strokes }: { strokes: ReadonlyArray<SchemaStroke> }) {
  return (
    <g aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {strokes.map((stroke, index) => {
        const style = SCHEMA_TOOL_STYLES[stroke.tool];
        if (stroke.points.length === 1) {
          const [x, y] = stroke.points[0];
          return <circle key={index} cx={x * SCHEMA_WIDTH} cy={y * SCHEMA_HEIGHT} r={style.width} fill={style.color} />;
        }
        return (
          <polyline
            key={index}
            points={toPoints(stroke.points)}
            stroke={style.color}
            strokeWidth={style.width}
            strokeDasharray={style.dash}
          />
        );
      })}
    </g>
  );
}

/** The three tools in words, each with a sample of its line (colour + style). */
export function SchemaLegend({ className, tools = TOOL_ORDER }: { className?: string; tools?: ReadonlyArray<SchemaTool> }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted", className)}>
      {tools.map((tool) => {
        const style = SCHEMA_TOOL_STYLES[tool];
        return (
          <li key={tool} className="inline-flex items-center gap-1.5">
            <svg viewBox="0 0 28 10" className="h-2.5 w-7 shrink-0" aria-hidden="true">
              <line x1={3} y1={5} x2={25} y2={5} stroke={style.color} strokeWidth={3} strokeLinecap="round" strokeDasharray={style.dash ? (tool === "vigilance" ? "0.1 5" : "6 4") : undefined} />
            </svg>
            {style.label}
          </li>
        );
      })}
    </ul>
  );
}

type SchemaPreviewProps = {
  schema: Pick<FieldSchema, "templateId" | "title" | "strokes">;
  /** Shows the legend of the tools under the drawing. */
  legend?: boolean;
  /** A wide strip of fixed height, the drawing centred in it (Bureau, as in the client's video). */
  banner?: boolean;
  /** Classes of the wrapper (width, margins); the drawing keeps its 8:5 ratio. */
  className?: string;
};

/** A schema with its background, strokes and an accessible name; optional legend. */
export function SchemaPreview({ schema, legend = false, banner = false, className }: SchemaPreviewProps) {
  const described = describeStrokes(schema.strokes);
  const label = described ? `${schema.title} : ${described}` : `${schema.title} : aucun tracé`;
  return (
    <div className={cn("space-y-2", className)}>
      <svg
        viewBox={SCHEMA_VIEWBOX}
        role="img"
        aria-label={label}
        className={cn("block w-full overflow-hidden rounded-xl border border-line bg-subtle", banner ? "h-32" : "aspect-[8/5] h-auto")}
      >
        <title>{label}</title>
        <SchemaBackground templateId={schema.templateId} />
        <SchemaStrokes strokes={schema.strokes} />
      </svg>
      {legend && <SchemaLegend />}
    </div>
  );
}
