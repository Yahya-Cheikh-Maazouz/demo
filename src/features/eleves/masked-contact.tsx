"use client";

import { useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";

/** Phone or e-mail of the header: masked against a glance at the screen, one click to read it. */
export function MaskedContact({ icon, href, value, masked, noun }: { icon: ReactNode; href: string; value: string; masked: string; noun: string }) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      {icon}
      <span aria-live="polite" className="min-w-0 truncate">
        {shown ? <a href={href} className="text-brand hover:underline">{value}</a> : <span className="tabular-nums">{masked}</span>}
      </span>
      <button
        type="button" aria-label={`${shown ? "Masquer" : "Afficher"} ${noun}`} onClick={() => setShown(!shown)}
        className="relative inline-flex size-5 shrink-0 items-center justify-center rounded text-ink-subtle after:absolute after:-inset-1 hover:text-brand focus-visible:outline-2 focus-visible:outline-brand max-lg:after:-inset-3"
      >
        <Icon className="size-3.5" aria-hidden />
      </button>
    </span>
  );
}
