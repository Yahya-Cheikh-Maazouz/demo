"use client";

import { ClipboardCheck, Search, UserRound, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { searchIn } from "@/lib/search";
import type { BillingClientChoice, BillingClientKind } from "@/lib/types";

const GROUP_LABEL: Record<Exclude<BillingClientKind, "manuel">, string> = { eleve: "Élèves", prospect: "Prospects" };
const MAX_RESULTS = 60;
const NOBODY: BillingClientChoice[] = [];

type ClientPickerProps = {
  clients: BillingClientChoice[];
  selected: BillingClientChoice | null;
  onSelect: (choice: BillingClientChoice | null) => void;
  error?: string;
  /** Id of the hint explaining that the details are filled in automatically. */
  hintId?: string;
  /** Shown when nobody matches. */
  empty?: string;
  /** Students without an evaluation: listed after the others, never picked. */
  toEvaluate?: BillingClientChoice[];
  /** Opens their evaluation; absent when the person may not do it. */
  onEvaluate?: (student: BillingClientChoice) => void;
};

/**
 * Searchable list of the people a document can be made out to (students, then prospects), grouped
 * by kind. Picking one fills the client's details in the form.
 * WAI-ARIA combobox: arrows move, Enter picks, Escape closes.
 */
export function ClientPicker({ clients, selected, onSelect, error, hintId, empty = "Personne ne correspond. Saisissez le client à la main ci-dessous.", toEvaluate = NOBODY, onEvaluate }: ClientPickerProps) {
  const id = useId();
  const listId = `${id}-list`;
  const errorId = `${id}-error`;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const matching = useMemo(
    () => [
      ...(["eleve", "prospect"] as const).flatMap((kind) => searchIn(clients.filter((c) => c.kind === kind), query, (c) => `${c.name} ${c.detail}`)),
      ...searchIn(toEvaluate, query, (c) => `${c.name} ${c.detail}`),
    ],
    [clients, toEvaluate, query],
  );
  const groupOf = (c: BillingClientChoice) => (toEvaluate.includes(c) ? "Évaluation de départ à faire" : toEvaluate.length > 0 && c.kind === "eleve" ? "Évaluation de départ faite" : GROUP_LABEL[c.kind]);
  const results = matching.slice(0, MAX_RESULTS);

  useEffect(() => {
    if (open) document.getElementById(`${id}-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [id, open, active]);

  function pick(choice: BillingClientChoice) {
    if (!toEvaluate.includes(choice)) onSelect(choice);
    else if (onEvaluate) onEvaluate(choice);
    else return;
    setQuery("");
    setOpen(false);
  }

  if (selected) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-brand/25 bg-brand-soft p-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-brand">
          <UserRound className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{selected.name}</p>
          <p className="truncate text-sm text-ink-muted">{selected.detail}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            onSelect(null);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          className="az-btn shrink-0 text-ink-muted hover:bg-surface hover:text-ink"
          aria-label={`Changer de client (${selected.name})`}
        >
          <X className="size-4" aria-hidden />
          Changer
        </button>
      </div>
    );
  }

  // The wording follows what the list holds.
  const withProspects = clients.some((c) => c.kind === "prospect");
  const describedBy = [error ? errorId : null, hintId].filter(Boolean).join(" ") || undefined;
  const activeOption = open && results[active] ? `${id}-opt-${active}` : undefined;

  return (
    <div className="relative">
      <label htmlFor={`${id}-input`} className="text-sm font-semibold text-ink">
        {withProspects ? "Élève ou prospect" : "Élève"}
      </label>
      <div className="relative mt-1.5">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-subtle" aria-hidden />
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOption}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          placeholder={withProspects ? "Rechercher un élève ou un prospect" : "Rechercher un élève par son nom"}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && open && results[active]) {
              e.preventDefault();
              pick(results[active]);
            } else if (e.key === "Escape" && open) {
              e.preventDefault();
              setOpen(false);
            }
          }}
          className={cn(inputStyles, "pl-10")}
        />
      </div>
      {error && (
        <p id={errorId} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <ul
        id={listId}
        role="listbox"
        aria-label="Clients"
        hidden={!open}
        className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-raised"
      >
        {results.length === 0 && (
          <li role="presentation" className="px-3 py-3 text-sm text-ink-muted">
            {empty}
          </li>
        )}
        {results.map((client, i) => {
          const group = groupOf(client);
          const late = toEvaluate.includes(client);
          // A heading before the first person of each group.
          const heading = i === 0 || groupOf(results[i - 1]) !== group ? group : null;
          return [
            heading && (
              <li key={`g-${group}`} role="presentation" className="px-3 pt-2 pb-1 text-xs font-bold tracking-wide text-ink-subtle uppercase">
                {heading}
              </li>
            ),
            <li
              key={`${client.kind}-${client.id}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              aria-disabled={(late && !onEvaluate) || undefined}
              // mousedown: pick before the input loses focus and closes the list.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(client);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl px-3 py-2", late && !onEvaluate ? "cursor-default" : "cursor-pointer", i === active && "bg-brand-soft")}
            >
              <span className="flex min-w-0 flex-col">
                <span className={cn("font-semibold", late ? "text-ink-muted" : "text-ink")}>{client.name}</span>
                <span className="text-sm text-ink-muted">{client.detail}</span>
              </span>
              {late && onEvaluate && (
                <span className="az-btn border border-brand bg-surface px-3 text-sm font-semibold text-brand">
                  <ClipboardCheck className="size-4" aria-hidden />
                  Faire l&apos;évaluation
                </span>
              )}
            </li>,
          ];
        })}
      </ul>
    </div>
  );
}
