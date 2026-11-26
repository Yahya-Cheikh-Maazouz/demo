// Geometry of hand-drawn strokes (pedagogical schemas and tablet signatures): points normalized to
// the drawing (0..1 on each axis, 3 decimals, as the API stores them), simplification
// (Ramer–Douglas–Peucker) to stay under the API's limits without visible loss, the eraser's hit
// test and the SVG `points` attribute. Pure: safe on the client and the server.
//
// Distances are measured in the units of a `w × h` box (the drawing's viewBox), so x and y weigh
// the same on screen even though the normalized coordinates do not share a scale.

export type Point = [number, number];

const round3 = (value: number) => Math.round(value * 1000) / 1000;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** A pointer position over an element, normalized to its box (0..1 on each axis, 3 decimals). */
export function normalizedPoint(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }): Point {
  return [round3(clamp01((clientX - rect.left) / (rect.width || 1))), round3(clamp01((clientY - rect.top) / (rect.height || 1)))];
}

/** Distance from `p` to the segment a–b, in box units. */
function segmentDistance(p: Point, a: Point, b: Point, w: number, h: number): number {
  const ax = a[0] * w;
  const ay = a[1] * h;
  const dx = b[0] * w - ax;
  const dy = b[1] * h - ay;
  const px = p[0] * w;
  const py = p[1] * h;
  const length2 = dx * dx + dy * dy;
  if (length2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Ramer–Douglas–Peucker: drops the points closer than `tolerance` (box units) to the line of their
 * neighbours. Keeps the first and the last point. Iterative (no recursion depth limit).
 */
export function simplify(points: ReadonlyArray<Point>, tolerance: number, w = 1, h = 1): Point[] {
  if (points.length <= 2) return points.map(([x, y]) => [x, y]);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let index = -1;
    let max = 0;
    for (let i = first + 1; i < last; i++) {
      const d = segmentDistance(points[i], points[first], points[last], w, h);
      if (d > max) {
        max = d;
        index = i;
      }
    }
    if (index !== -1 && max > tolerance) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  const out: Point[] = [];
  for (let i = 0; i < points.length; i++) if (keep[i] === 1) out.push([points[i][0], points[i][1]]);
  return out;
}

/** Simplifies a stroke until it has at most `max` points (the tolerance doubles at each round). */
export function simplifyTo(points: ReadonlyArray<Point>, max: number, w: number, h: number, tolerance = 0.5): Point[] {
  let current = tolerance;
  let out = simplify(points, current, w, h);
  const limit = Math.max(w, h);
  while (out.length > max && current < limit) {
    current *= 2;
    out = simplify(points, current, w, h);
  }
  return out.length > max ? [out[0], out[out.length - 1]] : out;
}

/**
 * Simplifies every stroke until each has at most `maxPerStroke` points and all of them together at
 * most `maxTotal` (a signature: 600 points for the API).
 */
export function fitStrokes(
  strokes: ReadonlyArray<ReadonlyArray<Point>>,
  limits: { maxTotal: number; maxPerStroke: number },
  w: number,
  h: number,
): Point[][] {
  let tolerance = 0.5;
  const run = () => strokes.map((s) => simplifyTo(s, limits.maxPerStroke, w, h, tolerance));
  let out = run();
  const limit = Math.max(w, h);
  while (out.reduce((sum, s) => sum + s.length, 0) > limits.maxTotal && tolerance < limit) {
    tolerance *= 1.6;
    out = run();
  }
  return out;
}

/** Whether `p` is within `radius` (box units) of the stroke (the eraser). */
export function hitsStroke(points: ReadonlyArray<Point>, p: Point, radius: number, w: number, h: number): boolean {
  if (points.length === 0) return false;
  if (points.length === 1) return segmentDistance(p, points[0], points[0], w, h) <= radius;
  for (let i = 1; i < points.length; i++) {
    if (segmentDistance(p, points[i - 1], points[i], w, h) <= radius) return true;
  }
  return false;
}

/** Length of the ink of several strokes, in box units (a tap or a slip is not a signature). */
export function inkLength(strokes: ReadonlyArray<ReadonlyArray<Point>>, w: number, h: number): number {
  let total = 0;
  for (const stroke of strokes) {
    for (let i = 1; i < stroke.length; i++) {
      total += Math.hypot((stroke[i][0] - stroke[i - 1][0]) * w, (stroke[i][1] - stroke[i - 1][1]) * h);
    }
  }
  return total;
}

/** SVG `points` of normalized points in a `w × h` viewBox (a single point is doubled so a round cap shows a dot). */
export function svgPoints(points: ReadonlyArray<Point>, w: number, h: number): string {
  const list = points.length === 1 ? [points[0], points[0]] : points;
  return list.map(([x, y]) => `${Math.round(x * w * 10) / 10},${Math.round(y * h * 10) / 10}`).join(" ");
}

/** Number of points of several strokes. */
export const pointCount = (strokes: ReadonlyArray<{ points: ReadonlyArray<Point> } | ReadonlyArray<Point>>): number =>
  strokes.reduce((sum, s) => sum + ("points" in s ? s.points.length : s.length), 0);
