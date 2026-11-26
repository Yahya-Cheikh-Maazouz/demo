// Backgrounds of the pedagogical schemas (« Schémas tactiles », client feedback of 23 Nov 2026) and
// the style of each drawing tool, shared by the tablet's canvas, the Bureau, the staff file and the
// student space. Drawn in SVG with our semantic tokens (CSS variables of globals.css), never raw
// colours: a light road plan, like a whiteboard, so the three tools stay readable on it.
//
// Server-safe (no hooks, no browser API): import it from Server and Client Components alike.
// Coordinates: viewBox 0 0 400 × 250. A schema's points are normalized (0..1) to this box.

import type { ReactNode } from "react";
import { SCHEMA_TEMPLATES, SCHEMA_TOOLS } from "@/lib/pedagogy";
import type { SchemaTemplateId, SchemaTool } from "@/lib/types";

export { SCHEMA_TEMPLATES, SCHEMA_TOOLS };

export const SCHEMA_WIDTH = 400;
export const SCHEMA_HEIGHT = 250;
/** `viewBox` of every schema drawing. */
export const SCHEMA_VIEWBOX = `0 0 ${SCHEMA_WIDTH} ${SCHEMA_HEIGHT}`;

/**
 * How each tool draws (preview and canvas): its colour token, a dash pattern so the tools never
 * differ by colour only (solid, dashed, dotted), and the width in viewBox units.
 */
export const SCHEMA_TOOL_STYLES: Record<SchemaTool, { label: string; color: string; dash: string | undefined; width: number }> = {
  eleve: { label: "Trajectoire élève", color: "var(--color-info)", dash: undefined, width: 4 },
  conseillee: { label: "Trajectoire conseillée", color: "var(--color-success)", dash: "11 7", width: 4 },
  vigilance: { label: "Point de vigilance", color: "var(--color-danger)", dash: "0.1 8", width: 5.5 },
};

/** Tokens of the drawings. */
const C = {
  ground: "var(--color-subtle)",
  block: "var(--color-line)",
  road: "var(--color-surface)",
  edge: "var(--color-ink-subtle)",
  marking: "var(--color-ink-subtle)",
  zebra: "var(--color-line-strong)",
  car: "var(--color-line-strong)",
  island: "var(--color-brand-soft)",
  islandEdge: "var(--color-brand)",
  light: "var(--color-ink)",
};

/**
 * The road surfaces of a template, drawn twice: first in the edge colour with a 3-unit stroke, then
 * filled over it. The union keeps a clean 1.5-unit outline and the junctions stay open.
 */
function Roads({ children }: { children: () => ReactNode }) {
  return (
    <>
      <g fill={C.edge} stroke={C.edge} strokeWidth={3} strokeLinejoin="round">
        {children()}
      </g>
      <g fill={C.road}>{children()}</g>
    </>
  );
}

function Ground() {
  return <rect x={0} y={0} width={SCHEMA_WIDTH} height={SCHEMA_HEIGHT} fill={C.ground} />;
}

/** Blocks of buildings in the four corners (context only). */
function Blocks() {
  return (
    <g fill={C.block}>
      <rect x={10} y={10} width={140} height={72} rx={10} />
      <rect x={250} y={10} width={140} height={72} rx={10} />
      <rect x={10} y={168} width={140} height={72} rx={10} />
      <rect x={250} y={168} width={140} height={72} rx={10} />
    </g>
  );
}

/** A small traffic light (red, amber, green), top-left corner at x, y. */
function TrafficLight({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width={9} height={23} rx={2.5} fill={C.light} />
      <circle cx={x + 4.5} cy={y + 4.5} r={2.4} fill="var(--color-danger)" />
      <circle cx={x + 4.5} cy={y + 11.5} r={2.4} fill="var(--color-warning)" />
      <circle cx={x + 4.5} cy={y + 18.5} r={2.4} fill="var(--color-success)" />
    </g>
  );
}

/** Zebra crossing: `count` stripes from (x, y), each `w` × `h`, every `step` along the axis. */
function Zebra({ x, y, w, h, step, count, vertical }: { x: number; y: number; w: number; h: number; step: number; count: number; vertical?: boolean }) {
  return (
    <g fill={C.zebra}>
      {Array.from({ length: count }, (_, i) =>
        vertical ? <rect key={i} x={x} y={y + i * step} width={w} height={h} /> : <rect key={i} x={x + i * step} y={y} width={w} height={h} />,
      )}
    </g>
  );
}

function Giratoire() {
  const cx = 200;
  const cy = 125;
  return (
    <>
      <Ground />
      <Blocks />
      <Roads>
        {() => (
          <>
            <rect x={0} y={97} width={400} height={56} />
            <rect x={172} y={0} width={56} height={250} />
            <circle cx={cx} cy={cy} r={80} />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        {/* Lane divider of the ring, centre lines of the branches. */}
        <circle cx={cx} cy={cy} r={58} strokeDasharray="7 7" />
        <path d="M0 125H118M282 125H400M200 0V43M200 207V250" strokeDasharray="10 8" />
        {/* Give-way lines at the entries (traffic keeps right, the ring turns counter-clockwise). */}
        <path d="M201 199H227M173 51H199M280 98V124M120 126V152" strokeDasharray="4 3" strokeWidth={2.5} />
      </g>
      <circle cx={cx} cy={cy} r={36} fill={C.island} stroke={C.islandEdge} strokeWidth={1.5} />
      <circle cx={cx} cy={cy} r={24} fill="none" stroke={C.islandEdge} strokeWidth={1} strokeDasharray="2 4" />
    </>
  );
}

function CarrefourFeux() {
  return (
    <>
      <Ground />
      <Blocks />
      <Roads>
        {() => (
          <>
            <rect x={0} y={95} width={400} height={60} />
            <rect x={170} y={0} width={60} height={250} />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 125H140M260 125H400M200 0V65M200 185V250" strokeDasharray="10 8" />
        {/* Stop lines of each approach. */}
        <path d="M200 181H229M171 69H200M256 96V125M144 125V154" strokeWidth={3} />
      </g>
      <Zebra x={173} y={158} w={5} h={18} step={8} count={7} />
      <Zebra x={173} y={74} w={5} h={18} step={8} count={7} />
      <Zebra x={147} y={98} w={18} h={5} step={8} count={7} vertical />
      <Zebra x={235} y={98} w={18} h={5} step={8} count={7} vertical />
      <TrafficLight x={236} y={160} />
      <TrafficLight x={155} y={66} />
      <TrafficLight x={236} y={66} />
      <TrafficLight x={155} y={160} />
    </>
  );
}

function InsertionVoieRapide() {
  return (
    <>
      <Ground />
      <rect x={0} y={10} width={400} height={44} rx={8} fill={C.block} />
      <Roads>
        {() => (
          <>
            <rect x={0} y={70} width={400} height={80} />
            <polygon points="110,150 345,150 300,177 140,177" />
            <polygon points="0,214 118,150 146,177 0,250" />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        {/* Two lanes of the carriageway; broken line where the merge is allowed, solid before. */}
        <path d="M0 110H400" strokeDasharray="14 10" />
        <path d="M0 150H130" strokeWidth={2} />
        <path d="M140 150H300" strokeDasharray="6 6" strokeWidth={2.5} />
        {/* Direction arrows on the carriageway. */}
        <path d="M40 90H70M62 84L70 90L62 96M40 130H70M62 124L70 130L62 136" strokeWidth={2} />
      </g>
    </>
  );
}

function RangementBatailleCreneau() {
  const parallelBays = [20, 92, 164, 236, 308, 380];
  const perpendicularBays = Array.from({ length: 12 }, (_, i) => 24 + i * 32);
  return (
    <>
      <Ground />
      <Roads>
        {() => (
          <>
            <rect x={0} y={60} width={400} height={98} />
            <rect x={0} y={158} width={400} height={70} />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 125H400" strokeDasharray="10 8" />
        {/* Parallel bays (créneau) along the top kerb, perpendicular bays (bataille) below. */}
        <path d="M0 92H400" strokeDasharray="3 4" />
        {parallelBays.map((x) => (
          <path key={`p${x}`} d={`M${x} 60V92`} />
        ))}
        <path d="M0 160H400" />
        {perpendicularBays.map((x) => (
          <path key={`b${x}`} d={`M${x} 160V226`} />
        ))}
      </g>
      {/* Parked cars, leaving a free place in each row (the manoeuvre's target). */}
      <g fill={C.car} stroke={C.edge} strokeWidth={1}>
        {[24, 96, 240, 312].map((x) => (
          <rect key={`c${x}`} x={x} y={64} width={64} height={24} rx={6} />
        ))}
        {perpendicularBays.slice(0, -1).map((x, i) => (i === 4 || i === 8 ? null : <rect key={`d${x}`} x={x + 4} y={168} width={24} height={52} rx={6} />))}
      </g>
    </>
  );
}

const BACKGROUNDS: Record<SchemaTemplateId, () => ReactNode> = {
  "giratoire-2-voies": Giratoire,
  "carrefour-feux": CarrefourFeux,
  "insertion-voie-rapide": InsertionVoieRapide,
  "rangement-bataille-creneau": RangementBatailleCreneau,
};

/**
 * The background of a template, as SVG elements to put first inside an `<svg viewBox={SCHEMA_VIEWBOX}>`.
 * Decorative (`aria-hidden`): the surrounding `<svg role="img">` carries the accessible name.
 */
export function SchemaBackground({ templateId }: { templateId: SchemaTemplateId }) {
  // Plain drawing functions without hooks: called directly, never created during render.
  const draw = Object.hasOwn(BACKGROUNDS, templateId) ? BACKGROUNDS[templateId] : Giratoire;
  return <g aria-hidden="true">{draw()}</g>;
}
