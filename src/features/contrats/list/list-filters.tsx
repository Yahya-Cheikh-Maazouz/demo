"use client";

import { Search } from "lucide-react";
import Form from "next/form";
import { Button } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import type { ContractListQuery } from "@/lib/types";
import { CONTRACTS_PATH, PERIOD_LABELS } from "../meta";

const PERIODS: Array<ContractListQuery["period"]> = ["tout", "mois", "annee"];

/**
 * Search (student or reference) and period: a GET form (works without JavaScript); with it, the
 * period applies at once. The status and the day of the period come along as hidden fields.
 */
export function ContractListFilters({ query }: { query: ContractListQuery }) {
  return (
    <Form action={CONTRACTS_PATH} replace scroll={false} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-end">
      {query.status !== "tous" && <input type="hidden" name="statut" value={query.status} />}
      <input type="hidden" name="date" value={query.date} />
      <div>
        <label htmlFor="recherche-contrats" className="text-sm font-semibold text-ink">
          Élève ou référence
        </label>
        <div className="mt-1.5 flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-subtle" aria-hidden />
            <input
              id="recherche-contrats"
              type="search"
              name="q"
              defaultValue={query.q}
              maxLength={80}
              autoComplete="off"
              placeholder="Nom de l'élève, CTR-2026-…"
              className={cn(inputStyles, "pl-10")}
            />
          </div>
          <Button type="submit" variant="secondary" size="lg" aria-label="Rechercher" className="px-4">
            <Search className="size-4 sm:hidden" aria-hidden />
            <span className="hidden sm:inline">Rechercher</span>
          </Button>
        </div>
      </div>
      <div>
        <label htmlFor="periode-contrats" className="text-sm font-semibold text-ink">
          Période
        </label>
        <select
          id="periode-contrats"
          name="periode"
          defaultValue={query.period}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
          className={cn(inputStyles, "mt-1.5")}
        >
          {PERIODS.map((p) => (
            <option key={p} value={p}>
              {PERIOD_LABELS[p]}
            </option>
          ))}
        </select>
      </div>
    </Form>
  );
}
