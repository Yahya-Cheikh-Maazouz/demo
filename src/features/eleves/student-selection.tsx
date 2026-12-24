"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

type Selection = {
  selectedIds: string[];
  toggle: (id: string, selected: boolean) => void;
  togglePage: (selected: boolean) => void;
  pageIds: string[];
};

const SelectionContext = createContext<Selection>({
  selectedIds: [],
  toggle: () => {},
  togglePage: () => {},
  pageIds: [],
});

export function StudentSelectionProvider({ pageIds, children }: { pageIds: string[]; children: ReactNode }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selection = useMemo<Selection>(() => ({
    selectedIds,
    pageIds,
    toggle: (id, checked) => setSelectedIds((current) => checked ? [...new Set([...current, id])] : current.filter((item) => item !== id)),
    togglePage: (checked) => setSelectedIds((current) => checked ? [...new Set([...current, ...pageIds])] : current.filter((id) => !pageIds.includes(id))),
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

export function StudentPageCheckbox() {
  const { selectedIds, pageIds, togglePage } = useStudentSelection();
  const checked = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
  return (
    <input
      type="checkbox"
      className="size-4 accent-brand"
      checked={checked}
      onChange={(event) => togglePage(event.currentTarget.checked)}
      aria-label="Sélectionner les élèves de cette page"
    />
  );
}

export function StudentSelectionCount() {
  const { selectedIds } = useStudentSelection();
  if (selectedIds.length === 0) return null;
  return <span className="text-xs font-medium text-brand">{selectedIds.length} sélectionné{selectedIds.length > 1 ? "s" : ""}</span>;
}
