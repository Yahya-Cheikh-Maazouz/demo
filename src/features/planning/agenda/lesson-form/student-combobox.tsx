"use client";

import { useEffect, useId, useMemo, useState, type KeyboardEvent, type Ref } from "react";
import { ChevronDown, Search } from "lucide-react";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import type { PlanningStudent } from "@/lib/types";

/** « Jules Durand ». */
export const studentLabel = (student: Pick<PlanningStudent, "firstName" | "lastName">) => `${student.firstName} ${student.lastName}`;

/** Lower case without accents, for the search. */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** Students sharing a first and last name with another one: their list entry says which file it is. */
export function homonymIds(students: PlanningStudent[]): Set<string> {
  const byName = new Map<string, string[]>();
  for (const s of students) {
    const name = fold(studentLabel(s));
    byName.set(name, [...(byName.get(name) ?? []), s.id]);
  }
  return new Set([...byName.values()].filter((ids) => ids.length > 1).flat());
}

type StudentComboboxProps = {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
  students: PlanningStudent[];
  homonyms: Set<string>;
  selectedId: string;
  query: string;
  /** Typing: the parent clears the selection when the text no longer names it. */
  onQueryChange: (query: string) => void;
  onSelect: (student: PlanningStudent) => void;
  inputRef?: Ref<HTMLInputElement>;
};

const MAX_OPTIONS = 60;

/**
 * Searchable list of the school's active students (ARIA 1.2 combobox): type part of a name or a
 * file number, ↑ ↓ to move, Entrée to choose, Échap to close the list (the dialog stays open).
 * Homonyms show their disambiguation (file number, birth year, office).
 */
export function StudentCombobox({
  id,
  describedBy,
  invalid,
  students,
  homonyms,
  selectedId,
  query,
  onQueryChange,
  onSelect,
  inputRef,
}: StudentComboboxProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const selected = students.find((s) => s.id === selectedId) ?? null;
  // Opened again on a chosen student: show the whole list, not only that name.
  const filter = selected && query === studentLabel(selected) ? "" : fold(query);
  const matches = useMemo(() => {
    if (!filter) return students;
    const words = filter.split(/\s+/);
    return students.filter((s) => {
      const haystack = fold(`${s.firstName} ${s.lastName} ${s.fileReference}`);
      return words.every((word) => haystack.includes(word));
    });
  }, [students, filter]);
  const shown = matches.slice(0, MAX_OPTIONS);
  const optionId = (index: number) => `${listId}-option-${index}`;

  useEffect(() => {
    if (!open || active < 0) return;
    document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
    // optionId only depends on listId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active]);

  function choose(student: PlanningStudent) {
    onSelect(student);
    setOpen(false);
    setActive(-1);
  }

  function openList() {
    setOpen(true);
    const index = selected ? shown.findIndex((s) => s.id === selected.id) : -1;
    setActive(index >= 0 ? index : 0);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) openList();
        else setActive((i) => Math.min(i + 1, shown.length - 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (open) setActive((i) => Math.max(i - 1, 0));
        break;
      case "Enter":
        // Never submits the form from here.
        event.preventDefault();
        if (open && active >= 0 && shown[active]) choose(shown[active]);
        break;
      case "Escape":
        if (open) {
          // Closes the list only: the dialog would otherwise take the Escape key.
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        }
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  }

  return (
    <div className="min-w-0 flex-1">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && active >= 0 && shown[active] ? optionId(active) : undefined}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          aria-required
          placeholder="Rechercher un élève (nom, dossier)"
          className={cn(inputStyles, "pr-11 pl-10 lg:h-9")}
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value);
            setOpen(true);
            setActive(0);
          }}
          onClick={() => {
            if (!open) openList();
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setOpen(false)}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={open ? "Fermer la liste des élèves" : "Afficher la liste des élèves"}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (open ? setOpen(false) : openList())}
          className="absolute top-1/2 right-1.5 flex size-9 -translate-y-1/2 lg:size-8 items-center justify-center rounded-lg text-ink-subtle hover:bg-subtle hover:text-ink"
        >
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </div>

      <p className="sr-only" aria-live="polite">
        {open ? (matches.length === 0 ? "Aucun élève trouvé." : `${matches.length} élève${matches.length > 1 ? "s" : ""} dans la liste.`) : ""}
      </p>

      {/* Always in the DOM (hidden while closed or empty): aria-controls must name an existing listbox. */}
      <div hidden={!open} className="mt-1.5 overflow-hidden rounded-xl border border-line-strong bg-surface shadow-card">
        <ul id={listId} role="listbox" aria-label="Élèves" hidden={shown.length === 0} className="max-h-64 overflow-y-auto py-1">
          {open &&
            shown.map((student, index) => (
              <li
                key={student.id}
                id={optionId(index)}
                role="option"
                aria-selected={student.id === selectedId}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(student)}
                onMouseMove={() => setActive(index)}
                className={cn(
                  "cursor-pointer px-3.5 py-2 text-sm",
                  index === active ? "bg-brand-soft text-ink" : "text-ink",
                  student.id === selectedId && "font-semibold",
                )}
              >
                <span className="block font-medium">{studentLabel(student)}</span>
                {homonyms.has(student.id) && <span className="block text-xs text-ink-muted">{student.disambiguation}</span>}
              </li>
            ))}
        </ul>
        {open && shown.length === 0 && <p className="px-3.5 py-3 text-sm text-ink-muted">Aucun élève ne correspond à « {query.trim()} ».</p>}
        {open && matches.length > shown.length && (
          <p className="border-t border-line px-3.5 py-2 text-xs text-ink-subtle">{matches.length - shown.length} autres élèves : précisez la recherche.</p>
        )}
      </div>
    </div>
  );
}
