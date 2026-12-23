"use client";

import { Search, X } from "lucide-react";
import Form from "next/form";
import { Button } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { REGISTER_STATES, TEMPLATE_SHORT, type RegisterQuery } from "./meta";

const SELECTS = [
  { name: "etat", label: "État", all: "Tous les états", options: Object.entries(REGISTER_STATES) },
  { name: "permis", label: "Permis", all: "Tous les permis", options: Object.entries(TEMPLATE_SHORT) },
] as const;

/**
 * « Retrouver une évaluation »: student or instructor, state and licence, over both lists of
 * /gestion/evaluations. A GET form (works without JavaScript); with it, the lists apply at once.
 * `count`: students found, null without a filter.
 */
export function RegisterFilters({ query, count }: { query: RegisterQuery; count: number | null }) {
  return (
    <section aria-labelledby="retrouver-evaluation" className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <h2 id="retrouver-evaluation" className="text-lg font-extrabold tracking-[-0.02em] text-ink">
        Retrouver une évaluation
      </h2>
      <Form action="/gestion/evaluations" replace scroll={false} className="mt-2 grid gap-2 sm:grid-cols-2 sm:items-end lg:grid-cols-[minmax(0,1fr)_auto_14rem_14rem]">
        <div>
          <label htmlFor="recherche-evaluations" className="text-sm font-semibold text-ink">
            Élève ou moniteur
          </label>
          <div className="relative mt-1.5 min-w-0">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-subtle" aria-hidden />
            <input
              id="recherche-evaluations"
              type="search"
              name="q"
              defaultValue={query.q}
              maxLength={80}
              autoComplete="off"
              placeholder="Nom ou prénom"
              className={cn(inputStyles, "pl-10")}
            />
          </div>
        </div>
        <Button type="submit" variant="secondary" className="w-full lg:w-auto">
          Rechercher
        </Button>
        {SELECTS.map(({ name, label, all, options }) => (
          <div key={name}>
            <label htmlFor={`filtre-${name}`} className="text-sm font-semibold text-ink">
              {label}
            </label>
            <select
              id={`filtre-${name}`}
              name={name}
              defaultValue={query[name]}
              onChange={(event) => event.currentTarget.form?.requestSubmit()}
              className={cn(inputStyles, "mt-1.5")}
            >
              <option value="">{all}</option>
              {options.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </div>
        ))}
        <div className="flex min-h-6 flex-wrap items-center gap-x-3 sm:col-span-full">
          <p role="status" className="text-sm text-ink-muted">
            {count === null ? "" : count === 0 ? "Aucun élève trouvé." : `${count} ${count > 1 ? "élèves trouvés" : "élève trouvé"}.`}
          </p>
          {count !== null && (
            <Button
              variant="ghost"
              icon={<X className="size-4" aria-hidden />}
              onClick={(event) => {
                const form = event.currentTarget.form;
                form?.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select").forEach((field) => (field.value = ""));
                form?.requestSubmit();
              }}
            >
              Effacer la recherche
            </Button>
          )}
        </div>
      </Form>
    </section>
  );
}
