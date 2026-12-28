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

type Placed = { x: number; y: number };

/** Points around (x, y), turned by `angle` (degrees, 0 = heading right, 90 = heading down). No SVG transform: the PDF ignores them. */
function turned({ x, y }: Placed, angle: number, points: Array<[number, number]>): string {
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  return points.map(([dx, dy]) => `${(x + dx * cos - dy * sin).toFixed(1)},${(y + dx * sin + dy * cos).toFixed(1)}`).join(" ");
}

/** Another road user's car, seen from above. The student's own car is never drawn: it is the trajectory. */
function Car({ x, y, angle = 0, hazard }: Placed & { angle?: number; hazard?: boolean }) {
  const lights = hazard ? turned({ x, y }, angle, [[-19, -7], [-19, 7], [19, -7], [19, 7]]).split(" ") : [];
  return (
    <g>
      <polygon
        points={turned({ x, y }, angle, [[-20, -5], [-19, -8], [-16, -9], [12, -9], [17, -8], [20, -4], [20, 4], [17, 8], [12, 9], [-16, 9], [-19, 8], [-20, 5]])}
        fill={C.car}
        stroke={C.edge}
        strokeWidth={1}
        strokeLinejoin="round"
      />
      <polygon points={turned({ x, y }, angle, [[4, -7], [10, -5], [10, 5], [4, 7]])} fill={C.road} />
      <polygon points={turned({ x, y }, angle, [[-14, -5], [-11, -7], [-11, 7], [-14, 5]])} fill={C.road} />
      {lights.map((point) => (
        <circle key={point} cx={Number(point.split(",")[0])} cy={Number(point.split(",")[1])} r={2.6} fill="var(--color-warning)" />
      ))}
    </g>
  );
}

/** A pedestrian, or a cyclist, seen from above. */
function Person({ x, y, angle = 0, bike }: Placed & { angle?: number; bike?: boolean }) {
  return (
    <g>
      {bike && <polyline points={turned({ x, y }, angle, [[-9, 0], [9, 0]])} fill="none" stroke={C.edge} strokeWidth={2.5} strokeLinecap="round" />}
      <polyline points={turned({ x, y }, angle, [[0, -4], [0, 4]])} fill="none" stroke={C.edge} strokeWidth={5} strokeLinecap="round" />
      <circle cx={x} cy={y} r={2.8} fill={C.road} stroke={C.edge} strokeWidth={1} />
    </g>
  );
}

/** A direction arrow painted on the lane. */
function Arrow({ x, y, angle = 0 }: Placed & { angle?: number }) {
  return (
    <g fill="none" stroke={C.marking} strokeWidth={2}>
      <polyline points={turned({ x, y }, angle, [[-15, 0], [15, 0]])} />
      <polyline points={turned({ x, y }, angle, [[7, -6], [15, 0], [7, 6]])} />
    </g>
  );
}

/** « Flèche de rabattement »: straddles the axis and points back to the driver's right. */
function MergeArrow({ x, y, angle = 0 }: Placed & { angle?: number }) {
  return (
    <g fill="none" stroke={C.marking} strokeWidth={2}>
      <polyline points={turned({ x, y }, angle, [[-12, -5], [0, -4], [11, 5]])} />
      <polyline points={turned({ x, y }, angle, [[2, 6], [11, 5], [9, -4]])} />
    </g>
  );
}

/** The bicycle painted on the road. */
function Bike({ x, y, k = 1, color = C.marking }: Placed & { k?: number; color?: string }) {
  const at = (points: Array<[number, number]>) => points.map(([dx, dy]) => `${(x + dx * k).toFixed(1)},${(y + dy * k).toFixed(1)}`).join(" ");
  return (
    <g fill="none" stroke={color} strokeWidth={1.2}>
      <circle cx={x - 5 * k} cy={y + 2 * k} r={3.2 * k} />
      <circle cx={x + 5 * k} cy={y + 2 * k} r={3.2 * k} />
      <polyline points={at([[-5, 2], [-2, -3], [3.5, -3], [0, 2], [-5, 2]])} />
      <polyline points={at([[5, 2], [3, -5], [5, -5]])} />
      <polyline points={at([[0, 2], [-2.6, -4.6], [-4, -4.6]])} />
    </g>
  );
}

/** Capitals and figures of the signs as lines in a 3 × 5 box: an SVG text would not reach the PDF. */
const GLYPHS: Record<string, Array<Array<[number, number]>>> = {
  "0": [[[0, 0], [3, 0], [3, 5], [0, 5], [0, 0]]],
  "3": [[[0, 0], [3, 0], [3, 5], [0, 5]], [[0.6, 2.5], [3, 2.5]]],
  A: [[[0, 5], [1.5, 0], [3, 5]], [[0.6, 3.4], [2.4, 3.4]]],
  E: [[[3, 0], [0, 0], [0, 5], [3, 5]], [[0, 2.5], [2.4, 2.5]]],
  F: [[[3, 0], [0, 0], [0, 5]], [[0, 2.5], [2.4, 2.5]]],
  N: [[[0, 5], [0, 0], [3, 5], [3, 0]]],
  O: [[[0, 0], [3, 0], [3, 5], [0, 5], [0, 0]]],
  P: [[[0, 5], [0, 0], [3, 0], [3, 2.6], [0, 2.6]]],
  S: [[[3, 0], [0, 0], [0, 2.5], [3, 2.5], [3, 5], [0, 5]]],
  T: [[[0, 0], [3, 0]], [[1.5, 0], [1.5, 5]]],
  U: [[[0, 0], [0, 5], [3, 5], [3, 0]]],
  Z: [[[0, 0], [3, 0], [0, 5], [3, 5]]],
};

/** A word centred on (x, y), `k` times the 3 × 5 box. */
function Word({ x, y, text, k = 1, color = C.light }: Placed & { text: string; k?: number; color?: string }) {
  const left = x - ((text.length * 4 - 1) * k) / 2;
  return (
    <g fill="none" stroke={color} strokeWidth={0.9} strokeLinejoin="round">
      {[...text].flatMap((letter, i) =>
        GLYPHS[letter].map((line, j) => (
          <polyline key={`${i}-${j}`} points={line.map(([dx, dy]) => `${(left + (i * 4 + dx) * k).toFixed(1)},${(y + (dy - 2.5) * k).toFixed(1)}`).join(" ")} />
        )),
      )}
    </g>
  );
}

const DANGER = "var(--color-danger)";
const INFO = "var(--color-info)";

/** Danger triangle (point up). */
const triangle = ({ x, y }: Placed) => <polygon points={`${x},${y - 9} ${x + 10},${y + 8} ${x - 10},${y + 8}`} fill={C.road} stroke={DANGER} strokeWidth={2.5} strokeLinejoin="round" />;

/** The road signs used below, named by their official code, centred on (x, y). */
const SIGNS = {
  /** « Priorité à droite ». */
  AB1: ({ x, y }: Placed) => (
    <g>
      {triangle({ x, y })}
      <path d={`M${x - 3} ${y - 0.5}l6 6m0 -6l-6 6`} stroke={C.light} strokeWidth={1.8} fill="none" />
    </g>
  ),
  /** « Cédez le passage ». */
  AB3a: ({ x, y }: Placed) => <polygon points={`${x},${y + 9} ${x + 10},${y - 8} ${x - 10},${y - 8}`} fill={C.road} stroke={DANGER} strokeWidth={3} strokeLinejoin="round" />,
  /** « Stop ». */
  AB4: ({ x, y }: Placed) => (
    <g>
      <polygon points={turned({ x, y }, 22.5, Array.from({ length: 8 }, (_, i): [number, number] => [11 * Math.cos((i * Math.PI) / 4), 11 * Math.sin((i * Math.PI) / 4)]))} fill={DANGER} stroke={C.road} strokeWidth={1.2} />
      <Word x={x} y={y} text="STOP" color={C.road} />
    </g>
  ),
  /** « Route à caractère prioritaire ». */
  AB6: ({ x, y }: Placed) => (
    <g>
      <polygon points={`${x},${y - 10} ${x + 10},${y} ${x},${y + 10} ${x - 10},${y}`} fill={C.road} stroke={C.edge} strokeWidth={1} strokeLinejoin="round" />
      <polygon points={`${x},${y - 6} ${x + 6},${y} ${x},${y + 6} ${x - 6},${y}`} fill="var(--color-gold)" />
    </g>
  ),
  /** « Passage à niveau muni de barrières ». */
  A7: ({ x, y }: Placed) => (
    <g>
      {triangle({ x, y })}
      <path d={`M${x - 4.5} ${y + 1}h9M${x - 4.5} ${y + 4}h9M${x - 3} ${y - 0.5}v6.5M${x} ${y - 0.5}v6.5M${x + 3} ${y - 0.5}v6.5`} stroke={C.light} strokeWidth={1.1} fill="none" />
    </g>
  ),
  /** « Sens interdit ». */
  B1: ({ x, y }: Placed) => (
    <g>
      <circle cx={x} cy={y} r={9} fill={DANGER} stroke={C.road} strokeWidth={1} />
      <rect x={x - 6} y={y - 1.7} width={12} height={3.4} fill={C.road} />
    </g>
  ),
  /** « Sauf cycles », under the « sens interdit ». */
  M9v2: ({ x, y }: Placed) => (
    <g>
      <rect x={x - 12} y={y - 9} width={24} height={18} rx={1.5} fill={C.road} stroke={C.light} strokeWidth={0.8} />
      <Word x={x} y={y - 5} text="SAUF" k={0.9} />
      <Bike x={x} y={y + 4} k={0.8} color={C.light} />
    </g>
  ),
  /** « Zone 30 ». */
  B30: ({ x, y }: Placed) => (
    <g>
      <rect x={x - 11} y={y - 13} width={22} height={27} rx={2} fill={C.road} stroke={C.edge} strokeWidth={1} />
      <Word x={x} y={y - 8.5} text="ZONE" k={0.9} />
      <circle cx={x} cy={y + 4} r={7.2} fill={C.road} stroke={DANGER} strokeWidth={2.2} />
      <Word x={x} y={y + 4} text="30" />
    </g>
  ),
  /** « Passage pour piétons ». */
  C20a: ({ x, y }: Placed) => (
    <g>
      <rect x={x - 9} y={y - 9} width={18} height={18} rx={2} fill={INFO} />
      <polygon points={`${x},${y - 7} ${x + 7.5},${y + 6.5} ${x - 7.5},${y + 6.5}`} fill={C.road} />
      <circle cx={x} cy={y - 2.6} r={1.3} fill={C.light} />
      <path d={`M${x} ${y - 1}v3.2l-2 3M${x} ${y + 2.2}l2 3M${x - 2.4} ${y + 1}l2.4 -1.4l2.2 1.6`} stroke={C.light} strokeWidth={1} fill="none" />
    </g>
  ),
  /** One way for cars, cycles both ways. */
  C24a: ({ x, y }: Placed) => (
    <g>
      <rect x={x - 9} y={y - 9} width={18} height={18} rx={2} fill={INFO} />
      <path d={`M${x + 3} ${y + 6}v-11M${x - 0.5} ${y - 2}l3.5 -4l3.5 4`} stroke={C.road} strokeWidth={2} fill="none" />
      <path d={`M${x - 5} ${y - 5}v9M${x - 7} ${y + 2}l2 3l2 -3`} stroke={C.road} strokeWidth={1.2} fill="none" />
    </g>
  ),
  /** Red light of a level crossing. */
  R24: ({ x, y }: Placed) => (
    <g>
      <circle cx={x} cy={y} r={8} fill={C.light} stroke={C.road} strokeWidth={1.5} />
      <circle cx={x} cy={y} r={4.5} fill={DANGER} />
    </g>
  ),
};

function Block({ x, y, w, h }: Placed & { w: number; h: number }) {
  return <rect x={x} y={y} width={w} height={h} rx={10} fill={C.block} />;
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
        <path d="M0 125H90M310 125H400M200 0V25M200 225V250" strokeDasharray="10 8" />
        <path d="M90 125H144M256 125H310M200 25V69M200 181V225" />
        {/* Traffic-light lines of each approach: broken and thin (T'2, 15 cm), a solid one means STOP. */}
        <path d="M202 181H229M171 69H199M256 97V124M144 127V154" strokeDasharray="4 3" strokeWidth={2} />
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

/** Crossing without priority signs on the ground: the car on the right goes first. */
function PrioriteDroite() {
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
      <path d="M0 125H164M236 125H400M200 0V89M200 161V250" fill="none" stroke={C.marking} strokeWidth={1.5} strokeDasharray="10 8" />
      <Car x={292} y={110} angle={180} />
      <SIGNS.AB1 x={243} y={226} />
      <SIGNS.AB1 x={157} y={24} />
      <SIGNS.AB1 x={24} y={170} />
      <SIGNS.AB1 x={376} y={80} />
    </>
  );
}

function Stop() {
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
        <path d="M0 125H164M236 125H400M200 0V35M200 215V250" strokeDasharray="10 8" />
        <path d="M200 35V95M200 155V215" />
        {/* Solid line, 50 cm, at the edge of the priority road: that is where the car stops. */}
        <path d="M201 158H229M171 92H199" strokeWidth={5} />
      </g>
      <Car x={92} y={140} />
      <SIGNS.AB4 x={244} y={172} />
      <SIGNS.AB4 x={156} y={78} />
      <SIGNS.AB6 x={36} y={170} />
      <SIGNS.AB6 x={364} y={80} />
    </>
  );
}

function CedezPassage() {
  return (
    <>
      <Ground />
      <Block x={10} y={10} w={380} h={72} />
      <Block x={10} y={168} w={140} h={72} />
      <Block x={250} y={168} w={140} h={72} />
      <Roads>
        {() => (
          <>
            <rect x={0} y={95} width={400} height={60} />
            <rect x={170} y={125} width={60} height={125} />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 125H400M200 215V250" strokeDasharray="10 8" />
        <path d="M200 155V215" />
        {/* Broken line, 50 cm, and the triangle whose point faces the driver. */}
        <path d="M202 158H229" strokeWidth={5} strokeDasharray="5 5" />
        <polygon points="208,172 222,172 215,198" strokeWidth={2} />
      </g>
      <Car x={92} y={140} />
      <Car x={318} y={110} angle={180} />
      <SIGNS.AB3a x={244} y={172} />
      <SIGNS.AB6 x={36} y={170} />
      <SIGNS.AB6 x={364} y={80} />
    </>
  );
}

function TourneGauche() {
  return (
    <>
      <Ground />
      <Block x={10} y={10} w={140} h={56} />
      <Block x={250} y={10} w={140} h={56} />
      <Block x={10} y={184} w={380} h={56} />
      <Roads>
        {() => (
          <>
            <rect x={0} y={80} width={400} height={90} />
            <rect x={170} y={0} width={60} height={110} />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        {/* Middle lane kept for the left turn, closed on both sides of its length. */}
        <path d="M0 110H164M236 110H400M236 140H400M0 140H30L62 110M118 140H164M236 110V140" />
        <path d="M34 140H118" strokeDasharray="12 5" />
        <path d="M4 140L34 110M20 140L50 110M0 128L18 110" />
        <path d="M244 140L274 110M262 140L292 110M280 140L310 110M298 140L328 110M316 140L346 110M334 140L364 110M352 140L382 110M370 140L400 110" />
        <path d="M200 0V20" strokeDasharray="10 8" />
        <path d="M200 20V80" />
        <path d="M171 77H199" strokeWidth={5} strokeDasharray="5 5" />
        {/* Left arrows of the middle lane. */}
        {[84, 128].map((x) => (
          <path key={x} d={`M${x} 130H${x + 14}Q${x + 21} 130 ${x + 21} 123V117M${x + 16} 122L${x + 21} 116L${x + 26} 122`} strokeWidth={2} />
        ))}
      </g>
      <Arrow x={100} y={155} />
      <Arrow x={350} y={95} angle={180} />
      <Car x={288} y={95} angle={180} />
      <SIGNS.AB3a x={156} y={62} />
    </>
  );
}

function PassagePieton() {
  return (
    <>
      <Ground />
      <Block x={10} y={8} w={380} h={48} />
      <Block x={10} y={194} w={380} h={48} />
      <Roads>
        {() => (
          <>
            <rect x={0} y={95} width={400} height={60} />
            {/* Parking bays: none within 5 m before the crossing, on either side. */}
            <rect x={0} y={155} width={138} height={22} />
            <rect x={226} y={155} width={174} height={22} />
            <rect x={0} y={73} width={179} height={22} />
            <rect x={267} y={73} width={133} height={22} />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 125H184M222 125H400" strokeDasharray="10 8" />
        <path d="M0 95H179M267 95H400M0 155H138M226 155H400" strokeDasharray="3 4" />
        {/* Line before the crossing, 2 to 5 m upstream. */}
        <path d="M160 127V154M245 96V124" strokeDasharray="4 3" strokeWidth={2} />
      </g>
      <Zebra x={190} y={98} w={25} h={5} step={8} count={7} vertical />
      {[34, 92, 266, 326].map((x) => <Car key={`b${x}`} x={x} y={166} />)}
      {[38, 96, 152, 304, 362].map((x) => <Car key={`h${x}`} x={x} y={84} angle={180} />)}
      <Person x={198} y={84} angle={90} />
      <Person x={208} y={166} angle={-90} />
      <SIGNS.C20a x={178} y={169} />
      <SIGNS.C20a x={228} y={82} />
    </>
  );
}

function Depassement() {
  return (
    <>
      <Ground />
      <g fill={C.island}>
        {[[30, 40, 18], [78, 28, 13], [150, 46, 16], [232, 30, 15], [300, 44, 19], [364, 30, 14], [46, 216, 16], [120, 204, 14], [196, 222, 18], [272, 206, 13], [346, 218, 18]].map(([x, y, r]) => (
          <circle key={x} cx={x} cy={y} r={r} />
        ))}
      </g>
      <Roads>{() => <rect x={0} y={85} width={400} height={80} />}</Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 91H400M0 159H400" strokeDasharray="9 10" />
        {/* Broken axis, then the warning line and its arrows, then the solid line. */}
        <path d="M0 125H100" strokeDasharray="9 13" />
        <path d="M104 125H262" strokeDasharray="12 5" />
        <path d="M262 125H400" strokeWidth={2.2} />
      </g>
      {[134, 186, 230].map((x) => <MergeArrow key={x} x={x} y={125} />)}
      <Person x={92} y={149} bike />
      <Car x={352} y={107} angle={180} />
    </>
  );
}

function SortieVoieRapide() {
  return (
    <>
      <Ground />
      <rect x={0} y={10} width={400} height={44} rx={8} fill={C.block} />
      <Roads>
        {() => (
          <>
            <rect x={0} y={70} width={400} height={80} />
            <polygon points="36,148 292,148 262,177 92,177" />
            <polygon points="278,148 400,214 400,250 254,177" />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 110H60M330 110H400" strokeDasharray="14 10" />
        <path d="M60 110H330" strokeDasharray="12 5" />
        {/* Broken line along the exit lane, solid from the nose on. */}
        <path d="M44 150H270" strokeDasharray="12 9" strokeWidth={2.5} />
        <path d="M270 150H400" strokeWidth={2} />
        <path d="M270 150L400 220" strokeWidth={2} />
        <path d="M296 150L292 161M314 150L307 169M332 150L322 177M350 150L337 185" />
      </g>
      <Arrow x={40} y={90} />
      <Arrow x={40} y={130} />
      <path d="M126 158H140L156 166M147 167L156 166L152 158" fill="none" stroke={C.marking} strokeWidth={2} />
      <Car x={190} y={130} />
    </>
  );
}

function RangementEpi() {
  const bays = Array.from({ length: 11 }, (_, i) => 12 + i * 32);
  return (
    <>
      <Ground />
      <Block x={10} y={8} w={380} h={38} />
      <Block x={10} y={216} w={380} h={28} />
      <Roads>{() => <rect x={0} y={62} width={400} height={138} />}</Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 97H400" strokeDasharray="10 8" />
        {bays.map((x) => (
          <path key={x} d={`M${x} 133L${x + 38} 199`} />
        ))}
      </g>
      <Arrow x={30} y={115} />
      <Arrow x={370} y={80} angle={180} />
      {bays.slice(0, -1).map((x, i) => (i === 4 || i === 7 ? null : <Car key={x} x={x + 36} y={168} angle={60} />))}
    </>
  );
}

function SasVelo() {
  return (
    <>
      <Ground />
      <Block x={10} y={112} w={124} h={128} />
      <Block x={290} y={112} w={100} h={128} />
      <Roads>
        {() => (
          <>
            <rect x={0} y={34} width={400} height={60} />
            <rect x={150} y={64} width={120} height={186} />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 64H90M330 64H400" strokeDasharray="10 8" />
        <path d="M90 64H132M288 64H330M200 130V250" />
        {/* Two traffic-light lines 4 m apart: cars stop at the first one they meet, cycles go up to the next. */}
        <path d="M202 130H269M202 170H249M132 66V93M288 35V62" strokeDasharray="4 3" strokeWidth={2} />
        <path d="M250 172V250" strokeDasharray="12 5" strokeWidth={2.5} />
      </g>
      <Zebra x={154} y={101} w={5} h={22} step={8} count={14} />
      <Bike x={225} y={150} k={1.5} />
      <Bike x={260} y={236} k={0.8} />
      <Person x={260} y={200} angle={-90} bike />
      <Car x={175} y={200} angle={90} />
      <TrafficLight x={276} y={122} />
      <TrafficLight x={118} y={100} />
      <TrafficLight x={293} y={6} />
    </>
  );
}

function PassageNiveau() {
  return (
    <>
      <Ground />
      <Block x={10} y={10} w={130} h={62} />
      <Block x={260} y={178} w={130} h={62} />
      <rect x={178} y={0} width={44} height={250} fill={C.block} />
      <path d="M182 8H218M182 22H218M182 36H218M182 50H218M182 64H218M182 78H218M182 172H218M182 186H218M182 200H218M182 214H218M182 228H218M182 242H218" stroke={C.zebra} strokeWidth={4} fill="none" />
      <Roads>{() => <rect x={0} y={95} width={400} height={60} />}</Roads>
      <path d="M192 0V250M208 0V250" stroke={C.edge} strokeWidth={2.5} fill="none" />
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        {/* Overtaking is over before the crossing: warning line and arrows, then a solid axis on both sides. */}
        <path d="M0 125H104M296 125H400" strokeDasharray="12 5" />
        <path d="M104 125H180M220 125H296" strokeWidth={2.2} />
        <path d="M140 127V154M260 96V123" strokeDasharray="4 3" strokeWidth={2} />
      </g>
      {[28, 58, 86].map((x) => <MergeArrow key={x} x={x} y={125} />)}
      {[372, 342, 314].map((x) => <MergeArrow key={x} x={x} y={125} angle={180} />)}
      {/* Half barriers across the lane of each direction. */}
      <path d="M164 162V127M236 88V123" stroke={C.road} strokeWidth={6} fill="none" />
      <path d="M164 162V127M236 88V123" stroke={DANGER} strokeWidth={4} strokeDasharray="6 5" fill="none" />
      <path d="M160 163H168M232 87H240" stroke={C.light} strokeWidth={6} fill="none" />
      <Car x={276} y={140} />
      <SIGNS.R24 x={148} y={168} />
      <SIGNS.R24 x={252} y={82} />
      <SIGNS.A7 x={22} y={172} />
      <SIGNS.A7 x={378} y={78} />
    </>
  );
}

function Zone30() {
  return (
    <>
      <Ground />
      <Block x={10} y={10} w={244} h={64} />
      <Block x={346} y={10} w={44} h={28} />
      <Block x={10} y={196} w={244} h={46} />
      <Block x={346} y={172} w={44} h={70} />
      <Roads>
        {() => (
          <>
            <rect x={0} y={92} width={400} height={60} />
            <rect x={270} y={0} width={60} height={250} />
            <rect x={72} y={152} width={132} height={22} />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 111H264M336 111H400" strokeDasharray="12 5" />
        <path d="M72 152H204" strokeDasharray="3 4" />
        <path d="M300 0V86M300 158V250" strokeDasharray="10 8" />
        {/* Cycles against the one-way: bicycle and arrow in their own direction. */}
        <path d="M62 101H46M51 97L46 101L51 105M362 101H346M351 97L346 101L351 105" />
      </g>
      <Bike x={76} y={101} k={0.9} />
      <Bike x={376} y={101} k={0.9} />
      <Arrow x={36} y={131} />
      <Arrow x={232} y={131} />
      <Person x={196} y={101} angle={180} bike />
      <Car x={104} y={163} />
      <Car x={168} y={163} />
      <Car x={315} y={206} angle={-90} />
      <SIGNS.B30 x={20} y={174} />
      <SIGNS.C24a x={48} y={170} />
      <SIGNS.B1 x={378} y={54} />
      <SIGNS.M9v2 x={378} y={75} />
    </>
  );
}

function CorridorSecurite() {
  return (
    <>
      <Ground />
      <rect x={0} y={8} width={400} height={34} rx={8} fill={C.block} />
      <Roads>{() => <rect x={0} y={56} width={400} height={106} />}</Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 61H400" strokeWidth={2} />
        <path d="M0 96H400" strokeDasharray="14 10" />
        {/* Hard shoulder: long dashes, 39 m for 13 m. */}
        <path d="M0 131H400" strokeDasharray="39 13" strokeWidth={2.5} />
        <path d="M0 171H400" stroke={C.edge} strokeWidth={3} />
        <path d="M20 171V177M70 171V177M120 171V177M170 171V177M220 171V177M270 171V177M320 171V177M370 171V177" stroke={C.edge} />
      </g>
      <Arrow x={40} y={78} />
      <Arrow x={40} y={113} />
      <Car x={104} y={78} />
      <Car x={272} y={147} hazard />
      <Person x={322} y={194} angle={-90} />
      <Person x={338} y={196} angle={-90} />
    </>
  );
}

function DemiTour() {
  return (
    <>
      <Ground />
      <Block x={10} y={8} w={380} h={44} />
      <Block x={10} y={168} w={140} h={74} />
      <Block x={250} y={168} w={140} h={74} />
      <Roads>
        {() => (
          <>
            <rect x={0} y={92} width={400} height={60} />
            <rect x={16} y={70} width={368} height={22} />
            <rect x={170} y={120} width={60} height={130} />
          </>
        )}
      </Roads>
      <g fill="none" stroke={C.marking} strokeWidth={1.5}>
        <path d="M0 122H400M200 158V250" strokeDasharray="10 8" />
        <path d="M16 92H384" strokeDasharray="3 4" />
      </g>
      {[48, 104, 216, 290, 350].map((x) => <Car key={x} x={x} y={81} angle={180} />)}
      <Person x={158} y={206} angle={90} />
    </>
  );
}

const BACKGROUNDS: Record<SchemaTemplateId, () => ReactNode> = {
  "giratoire-2-voies": Giratoire,
  "carrefour-feux": CarrefourFeux,
  "insertion-voie-rapide": InsertionVoieRapide,
  "rangement-bataille-creneau": RangementBatailleCreneau,
  "priorite-droite": PrioriteDroite,
  stop: Stop,
  "cedez-passage": CedezPassage,
  "tourne-gauche": TourneGauche,
  "passage-pieton": PassagePieton,
  "sas-velo": SasVelo,
  "passage-niveau": PassageNiveau,
  "zone-30": Zone30,
  depassement: Depassement,
  "sortie-voie-rapide": SortieVoieRapide,
  "corridor-securite": CorridorSecurite,
  "rangement-epi": RangementEpi,
  "demi-tour": DemiTour,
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
