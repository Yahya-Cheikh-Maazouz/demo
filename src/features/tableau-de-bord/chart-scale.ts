// Scale of the dashboard's hand-made bar charts (no chart dependency, CLAUDE.md). Pure.

/**
 * Clean ticks from 0 up to at least `max`, about `steps` of them, each a whole 1, 2, 5 × 10ⁿ (or
 * 25 × 10ⁿ): 0 1 2 3 4 for an empty chart or small counts, 0 2 4 6 8 for a maximum of 7,
 * 0 500 … 2 000 for 1 730 €, 0 1 000 2 000 3 000 for 2 100 €.
 */
export function axisTicks(max: number, steps = 4): number[] {
  const raw = max > 0 ? max / steps : 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const factors = power >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10];
  const step = Math.max(1, Math.round(factors.map((f) => f * power).find((s) => s >= raw) ?? raw));
  const count = Math.max(Math.ceil(max / step), step === 1 ? steps : 2);
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

/** Height of a value on an axis topped at `top`, in % (0–100). */
export function percentOf(value: number, top: number): number {
  if (!(top > 0) || !(value > 0)) return 0;
  return Math.min(100, (value / top) * 100);
}

/** Where a tooltip sits above a column so it never leaves the chart: the first and last columns align to their edge. */
export function tooltipAlign(index: number, length: number): "start" | "center" | "end" {
  if (index < 2) return "start";
  if (index >= length - 2) return "end";
  return "center";
}
