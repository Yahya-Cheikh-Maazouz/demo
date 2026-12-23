"use client";

// Interactive parts of the « Élèves » list: reminder mode, filters, export and the masked NEPH.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useOptimistic, useRef, useState, type ReactNode } from "react";
import { Eye, EyeOff, Funnel, Settings } from "lucide-react";
import { compact, useRun } from "@/features/relances/ui";
import { revealNephAction, setModeAction } from "@/features/relances/actions";
import { cn } from "@/lib/cn";
import type { Instructor } from "@/lib/types";
import { filterCount, studentsHref, TRAINING_FILTERS, type StudentQuery, type TrainingFilter } from "./student-filters";
import { useStudentSelection } from "./student-selection";

/** « Relances · Manuel / Automatique »: one switch per school, shared with « Automatisations ». */
export function ReminderMode({ enabled, canManage }: { enabled: boolean; canManage: boolean }) {
  const [shown, setShown] = useOptimistic(enabled);
  const { pending, error, run } = useRun();
  const choose = (value: boolean) => {
    if (value === shown) return;
    run(() => {
      setShown(value);
      return setModeAction(value);
    });
  };
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <span id="mode-relances" className="text-[13px] font-semibold text-ink">Relances</span>
      <div role="group" aria-labelledby="mode-relances" className="inline-flex rounded-lg bg-[#e6ebea] p-[3px]">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={shown === value}
            disabled={!canManage || pending}
            title={canManage ? undefined : "Réservé aux personnes qui gèrent les règles de l’agence"}
            onClick={() => choose(value)}
            className={cn(
              "min-h-[26px] rounded-md px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/30 disabled:cursor-not-allowed max-lg:min-h-10",
              shown === value ? "bg-[#006b4a] text-white shadow-sm" : "text-ink-muted enabled:hover:text-ink",
            )}
          >
            {value ? "Automatique" : "Manuel"}
          </button>
        ))}
      </div>
      {canManage && (
        <Link href="/gestion/automatisations?vue=reglages" aria-label="Régler les relances" title="Régler les relances" className="inline-flex size-7 items-center justify-center rounded-lg text-ink-muted hover:bg-subtle hover:text-brand max-lg:size-11">
          <Settings className="size-4" aria-hidden />
        </Link>
      )}
      {error && <span role="alert" className="text-xs font-medium text-danger">{error}</span>}
    </div>
  );
}

const SELECT = "mt-1 flex w-full items-center min-h-[30px] rounded-md border border-line-strong bg-surface px-2 text-[13px] font-semibold text-ink focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink max-lg:min-h-11 max-sm:text-base";

/** Applies at once, back to the first page. */
export function FiltersPopover({ query, instructors, financers }: { query: StudentQuery; instructors: Instructor[]; financers: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useOptimistic(query);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const count = filterCount(shown);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const apply = (patch: Partial<StudentQuery>) =>
    startTransition(() => {
      const next = { ...shown, ...patch, page: 1 };
      setShown(next);
      router.replace(studentsHref(next), { scroll: false });
    });

  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button ref={button} type="button" aria-expanded={open} aria-controls="filtres-eleves" onClick={() => setOpen(!open)} className={compact()}>
        <Funnel className="size-3.5" aria-hidden />
        Filtres
        {count > 0 && <span className="flex size-[18px] items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand tabular-nums" aria-label={`${count} actif${count > 1 ? "s" : ""}`}>{count}</span>}
      </button>
      {open && (
        <div id="filtres-eleves" role="group" aria-label="Filtres" className="absolute top-full left-0 z-30 mt-1.5 w-[250px] space-y-2.5 rounded-xl border border-line bg-surface p-3 text-[13px] font-medium text-ink-muted shadow-raised">
          <p className="text-lg leading-tight font-bold text-ink">Filtres</p>
          <label className="block">Moniteur
            <select value={shown.instructor} onChange={(e) => apply({ instructor: e.target.value })} className={SELECT}>
              <option value="">Tous</option>
              {instructors.map((i) => <option key={i.id} value={i.id}>{i.firstName} {i.lastName}</option>)}
              <option value="non_affecte">Non affecté</option>
            </select>
          </label>
          <label className="block">Formation
            <select value={shown.training} onChange={(e) => apply({ training: e.target.value as TrainingFilter })} className={SELECT}>
              <option value="toutes">Toutes</option>
              {TRAINING_FILTERS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
          </label>
          <label className="block">Financement
            <select value={shown.financer} onChange={(e) => apply({ financer: e.target.value })} className={SELECT}>
              <option value="">Tous</option>
              {financers.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
          <div className="flex justify-end">
            <button type="button" onClick={() => apply({ instructor: "", training: "toutes", financer: "" })} className={compact()}>Réinitialiser</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The ticked students, else the whole filtered list. */
export function ExportLink({ query, total }: { query: StudentQuery; total: number }) {
  const { selectedIds } = useStudentSelection();
  if (total === 0 && selectedIds.length === 0) return <span aria-disabled className={compact("white", false, "cursor-not-allowed opacity-50")}>Exporter</span>;
  const href = studentsHref({ ...query, page: 1 }, "/gestion/eleves/export");
  const count = selectedIds.length || total;
  return (
    <a
      href={selectedIds.length ? `${href}${href.includes("?") ? "&" : "?"}ids=${selectedIds.join(",")}` : href}
      download
      aria-label={`Exporter ${count} élève${count > 1 ? "s" : ""} (CSV)`}
      className={compact()}
    >
      Exporter{selectedIds.length > 0 && <span className="text-brand tabular-nums">({selectedIds.length})</span>}
    </a>
  );
}

/** Only one full number on screen at a time. */
let maskPrevious: (() => void) | null = null;

/**
 * NEPH of a row, masked. The full number is asked from the server (which checks the right) and
 * leaves the screen with the page, the row or the tab.
 */
export function NephCell({ studentId, name, masked, canReveal }: { studentId: string; name: string; masked: string; canReveal: boolean }) {
  const [neph, setNeph] = useState<string | null>(null);
  const { pending, error, run } = useRun();

  useEffect(() => {
    if (!neph) return;
    const mask = () => setNeph(null);
    maskPrevious?.();
    maskPrevious = mask;
    document.addEventListener("visibilitychange", mask);
    return () => {
      document.removeEventListener("visibilitychange", mask);
      if (maskPrevious === mask) maskPrevious = null;
      mask();
    };
  }, [neph]);

  const Icon = neph ? EyeOff : Eye;
  return (
    <span className="flex items-center gap-1 text-xs font-medium text-ink-muted">
      <span className="tabular-nums" aria-live="polite">
        <span className="sr-only">NEPH </span>
        {neph ?? <span aria-label={`masqué, se termine par ${masked.slice(-2)}`}>{masked}</span>}
      </span>
      {canReveal && (
        <button
          type="button"
          disabled={pending}
          aria-label={`${neph ? "Masquer" : "Afficher"} le NEPH de ${name}`}
          title={neph ? "Masquer le NEPH" : "Afficher le NEPH"}
          onClick={() => (neph ? setNeph(null) : run(() => revealNephAction(studentId), ({ data }) => setNeph(data.neph)))}
          className="relative inline-flex size-5 items-center justify-center rounded text-ink-subtle after:absolute after:-inset-1 hover:text-brand max-lg:after:-inset-3"
        >
          <Icon className="size-3.5" aria-hidden />
        </button>
      )}
      {error && <span role="alert" className="text-danger">{error}</span>}
    </span>
  );
}

const LAST_LIST = "autozen.liste-eleves";

/** Keeps the list as it was (tab, filters, page) for the way back from a student's file. */
export function RememberList({ href }: { href: string }) {
  useEffect(() => sessionStorage.setItem(LAST_LIST, href), [href]);
  return null;
}

export function BackToList({ className, children }: { className?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <Link
      href="/gestion/eleves"
      className={className}
      onClick={(event) => {
        const last = sessionStorage.getItem(LAST_LIST);
        if (!last?.startsWith("/gestion/eleves") || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        router.push(last);
      }}
    >
      {children}
    </Link>
  );
}
