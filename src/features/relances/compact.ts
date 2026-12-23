// Look of the compact buttons of « Élèves » and « Automatisations », for server and client components.

import { cn } from "@/lib/cn";

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/30 disabled:cursor-not-allowed disabled:opacity-50";
const TONES = {
  white: "border border-line-strong bg-surface text-ink hover:bg-subtle",
  green: "border border-brand bg-brand text-on-brand shadow-sm hover:bg-brand-strong",
  outline: "border border-brand/45 bg-surface text-brand hover:bg-brand-soft",
  danger: "border border-danger/30 bg-surface text-danger hover:bg-danger-soft",
} as const;
export type CompactTone = keyof typeof TONES;

/** 34 px (28 px with `small`), 44 px on a phone. */
export const compact = (tone: CompactTone = "white", small = false, className?: string) =>
  cn(BASE, TONES[tone], small ? "min-h-7 px-2.5 text-xs max-lg:min-h-10" : "min-h-[34px] max-lg:min-h-11", className);
