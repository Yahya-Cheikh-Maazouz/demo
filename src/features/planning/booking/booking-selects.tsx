"use client";

import { useId, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonStyles } from "@/components/ui/button";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import type { Instructor } from "@/lib/types";
import { planningHref, type PlanningQuery } from "../booking-query";
import { fullName } from "./booking-format";

const subscribe = () => () => {};

type BookingSelectsProps = {
  query: PlanningQuery;
  /** Instructors the student may book (only the referent when booking is limited to them). */
  instructors: Instructor[];
  /** Instructor whose slots are shown. */
  instructorId: string;
  referentId: string;
  restrictedToReferent: boolean;
  offices: string[];
  /** Office applied by the API (meeting point). */
  office: string;
};

/**
 * « Moniteur » and « Agence » of section 1. With JavaScript, a change navigates at once (same
 * month, day and tab, no scroll). Without it, this is a plain GET form with an « Afficher » button.
 * The selects are uncontrolled and keyed on the applied value, so they show the choice at once and
 * resync with the URL (back button, API fallback).
 */
export function BookingSelects({ query, instructors, instructorId, referentId, restrictedToReferent, offices, office }: BookingSelectsProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // false during the server render and the hydration, true once React runs in the browser.
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const instructorFieldId = useId();
  const officeFieldId = useId();

  const go = (patch: Partial<PlanningQuery>) =>
    startTransition(() => {
      router.push(planningHref(query, patch), { scroll: false });
    });

  const hint = restrictedToReferent
    ? "Votre auto-école limite la réservation en ligne à votre moniteur référent."
    : instructorId === referentId
      ? "Votre moniteur référent."
      : null;

  return (
    <form action="/eleve/planning#reserver" method="get" className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
      {/* Kept across the change: the same month, day and tab. */}
      {query.month && <input type="hidden" name="mois" value={query.month} />}
      {query.date && <input type="hidden" name="jour" value={query.date} />}
      {query.view === "history" && <input type="hidden" name="vue" value="historique" />}

      <div className="min-w-0">
        <label htmlFor={instructorFieldId} className="mb-1.5 block text-[11px] font-bold tracking-[0.12em] text-ink-subtle uppercase">
          Moniteur
        </label>
        <select
          key={instructorId}
          id={instructorFieldId}
          name="moniteur"
          defaultValue={instructorId}
          onChange={(event) => go({ instructor: event.target.value === referentId ? null : event.target.value })}
          className={cn(inputStyles, "font-semibold")}
        >
          {instructors.map((instructor) => (
            <option key={instructor.id} value={instructor.id}>
              {fullName(instructor)}
            </option>
          ))}
        </select>
        {hint && <p className="mt-1 text-xs text-ink-subtle">{hint}</p>}
      </div>

      <div className="min-w-0">
        <label htmlFor={officeFieldId} className="mb-1.5 block text-[11px] font-bold tracking-[0.12em] text-ink-subtle uppercase">
          Agence
        </label>
        <select
          key={office}
          id={officeFieldId}
          name="agence"
          defaultValue={office}
          onChange={(event) => go({ office: event.target.value })}
          className={cn(inputStyles, "font-semibold")}
        >
          {offices.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-ink-subtle">Point de rendez-vous de la leçon.</p>
      </div>

      {!hydrated && (
        <button type="submit" className={buttonStyles({ variant: "secondary", className: "sm:col-span-2 sm:justify-self-start" })}>
          Afficher les créneaux
        </button>
      )}
      <p role="status" className={cn("text-xs text-ink-subtle sm:col-span-2", !pending && "sr-only")}>
        {pending ? "Mise à jour des créneaux…" : ""}
      </p>
    </form>
  );
}
