"use client";

import { Search } from "lucide-react";
import Form from "next/form";
import { Button } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import type { BillingListQuery, BillingTypeFilter } from "@/lib/types";
import { LIST_PATH, TYPE_LABEL } from "./meta";

const TYPES: BillingTypeFilter[] = ["tous", "devis", "factures"];

/**
 * Search, type and "Afficher les factures annulées": a GET form (works without JavaScript); with
 * it, the select and the checkbox apply at once. The period comes along as hidden fields.
 */
export function ListFilters({ query }: { query: BillingListQuery }) {
  const submit = (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => event.currentTarget.form?.requestSubmit();
  return (
    <Form action={LIST_PATH} replace scroll={false} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem] lg:grid-cols-[minmax(0,1fr)_14rem_auto] lg:items-end">
      {query.unit !== "mois" && <input type="hidden" name="unite" value={query.unit} />}
      {query.unit === "annee" && query.month && <input type="hidden" name="mois" value={query.month} />}
      <input type="hidden" name="date" value={query.date} />
      {query.status && <input type="hidden" name="type" value="devis" />}
      {query.status && <input type="hidden" name="statut" value={query.status} />}
      <div>
        <label htmlFor="recherche-documents" className="text-sm font-semibold text-ink">
          Client, numéro ou formule
        </label>
        <div className="mt-1.5 flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-subtle" aria-hidden />
            <input
              id="recherche-documents"
              type="search"
              name="q"
              defaultValue={query.q}
              maxLength={80}
              autoComplete="off"
              placeholder="Nom de l'élève, D202611-…, Formule B"
              className={cn(inputStyles, "pl-10")}
            />
          </div>
          <Button type="submit" variant="secondary" aria-label="Rechercher">
            <Search className="size-4 sm:hidden" aria-hidden />
            <span className="hidden sm:inline">Rechercher</span>
          </Button>
        </div>
      </div>
      {!query.status && <div>
        <label htmlFor="type-documents" className="text-sm font-semibold text-ink">
          Type
        </label>
        <select id="type-documents" name="type" defaultValue={query.type} onChange={submit} className={cn(inputStyles, "mt-1.5")}>
          {TYPES.map((type) => (
            <option key={type} value={type}>
              {TYPE_LABEL[type]}
            </option>
          ))}
        </select>
      </div>}
      {!query.status && <label className="flex min-h-(--button-height) cursor-pointer items-center gap-2.5 rounded-xl px-1 text-sm font-semibold text-ink sm:col-span-2 lg:col-span-1">
        <input type="checkbox" name="annulees" value="1" defaultChecked={query.showCancelled} onChange={submit} className="size-5 accent-brand" />
        Afficher les factures annulées
      </label>}
    </Form>
  );
}
