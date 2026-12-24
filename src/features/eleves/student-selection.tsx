"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

type Selection = {
  selectedIds: string[];
  toggle: (id: string, selected: boolean) => void;
  togglePage: (selected: boolean) => void;
  /** Keeps these ones only; nothing: empties the selection. */
  keep: (ids?: string[]) => void;
  pageIds: string[];
};

const SelectionContext = createContext<Selection>({
  selectedIds: [],
  toggle: () => {},
  togglePage: () => {},
  keep: () => {},
  pageIds: [],
});

export function StudentSelectionProvider({ pageIds, children }: { pageIds: string[]; children: ReactNode }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selection = useMemo<Selection>(() => ({
    selectedIds,
    pageIds,
    toggle: (id, checked) => setSelectedIds((current) => checked ? [...new Set([...current, id])] : current.filter((item) => item !== id)),
    togglePage: (checked) => setSelectedIds((current) => checked ? [...new Set([...current, ...pageIds])] : current.filter((id) => !pageIds.includes(id))),
    keep: (ids = []) => setSelectedIds(ids),
  }), [selectedIds, pageIds]);

  return <SelectionContext.Provider value={selection}>{children}</SelectionContext.Provider>;
}

export function useStudentSelection() {
  return useContext(SelectionContext);
}

export function StudentRowCheckbox({ id, name }: { id: string; name: string }) {
  const { selectedIds, toggle } = useStudentSelection();
  return (
    <input
      type="checkbox"
      className="size-4 shrink-0 accent-brand"
      checked={selectedIds.includes(id)}
      onChange={(event) => toggle(id, event.currentTarget.checked)}
      aria-label={`Sélectionner ${name}`}
    />
  );
}

/** Ticked when the whole page is, half ticked when a part of it is. */
export function StudentPageCheckbox() {
  const { selectedIds, pageIds, togglePage } = useStudentSelection();
  const count = pageIds.filter((id) => selectedIds.includes(id)).length;
  const all = count > 0 && count === pageIds.length;
  return (
    <input
      ref={(input) => {
        if (input) input.indeterminate = count > 0 && !all;
      }}
      type="checkbox"
      className="size-4 accent-brand"
      checked={all}
      onChange={() => togglePage(!all)}
      aria-label="Sélectionner les élèves de cette page"
    />
  );
}
