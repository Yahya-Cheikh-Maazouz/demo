"use client";

import { useActionState, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Star, StarOff } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { RdvPermisBooking, RdvPermisBookingQuery } from "@/lib/rdvpermis-types";
import { INITIAL_RDVPERMIS_STATE } from "./action-state";
import { preferencesAction } from "./actions";
import { rdvPermisHref } from "./href";

type Props = Pick<
  RdvPermisBooking,
  "permisOptions" | "departments" | "centres" | "favourites" | "notifyNewPlaces" | "ccEmails" | "selection"
> & {
  /** Monday of the shown week, kept when the filters change. */
  weekStart: string;
  currentWeek: string;
};

const labelClass = "text-sm font-semibold text-ink";

/**
 * Top of « Réserver »: favourite centres, the new-places alert, the e-mails in copy (saved through
 * preferencesAction), then Permis / Département / Centre, which only change the URL (the slots are
 * read by the server component). Selects show the new choice at once while the page loads.
 */
export function BookingControls({
  permisOptions,
  departments,
  centres,
  favourites,
  notifyNewPlaces,
  ccEmails,
  selection,
  weekStart,
  currentWeek,
}: Props) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const [shown, setShown] = useOptimistic(selection);
  const [state, dispatch, saving] = useActionState(preferencesAction, INITIAL_RDVPERMIS_STATE);
  const [notify, setNotify] = useOptimistic(notifyNewPlaces);
  const [, startSaving] = useTransition();
  const [emails, setEmails] = useState(ccEmails.join(", "));

  const semaine = weekStart === currentWeek ? undefined : weekStart;
  const favouriteIds = new Set(favourites.map((c) => c.id));
  const isFavourite = shown.centreId !== null && favouriteIds.has(shown.centreId);

  function go(next: RdvPermisBooking["selection"]) {
    const query: RdvPermisBookingQuery = {
      permis: next.permis,
      departement: next.departmentCode ?? undefined,
      centre: next.centreId ?? undefined,
      semaine,
    };
    startNavigation(() => {
      setShown(next);
      router.push(rdvPermisHref("reserver", query), { scroll: false });
    });
  }

  function toggleNotify(checked: boolean) {
    const data = new FormData();
    data.set("intent", "avertir");
    data.set("notify", checked ? "1" : "0");
    startSaving(() => {
      setNotify(checked);
      dispatch(data);
    });
  }

  return (
    <div className="space-y-3" aria-busy={navigating || undefined}>
      <div className="grid gap-3 xl:grid-cols-2">
      <div className="space-y-1">
        <label htmlFor="rdvpermis-favori" className={labelClass}>
          Centres favoris
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            id="rdvpermis-favori"
            className={inputStyles}
            value={isFavourite ? (shown.centreId ?? "") : ""}
            disabled={favourites.length === 0}
            onChange={(event) => {
              const centre = favourites.find((c) => c.id === event.target.value);
              if (centre) go({ permis: shown.permis, departmentCode: centre.departmentCode, centreId: centre.id });
            }}
          >
            <option value="">{favourites.length === 0 ? "Aucun favori pour l'instant" : "Choisir un favori"}</option>
            {favourites.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <form action={dispatch} className="shrink-0">
            <input type="hidden" name="intent" value="favori" />
            <input type="hidden" name="centreId" value={shown.centreId ?? ""} />
            <input type="hidden" name="favourite" value={isFavourite ? "0" : "1"} />
            <SubmitButton
              variant="secondary"
              fullWidth
              disabled={shown.centreId === null}
              icon={isFavourite ? <StarOff className="size-4" aria-hidden /> : <Star className="size-4" aria-hidden />}
              pendingLabel="Enregistrement…"
            >
              {isFavourite ? "Retirer des favoris" : "Ajouter aux favoris"}
            </SubmitButton>
          </form>
        </div>
        {shown.centreId === null && <p className="text-xs text-ink-subtle">Choisissez un centre pour l&apos;ajouter à vos favoris.</p>}
      </div>

      <form key={state.attempt} action={dispatch} className="space-y-1">
        <input type="hidden" name="intent" value="copies" />
        <label htmlFor="rdvpermis-copies" className={labelClass}>
          Emails en copie
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="rdvpermis-copies"
            name="emails"
            type="text"
            inputMode="email"
            autoComplete="off"
            className={inputStyles}
            placeholder="Séparées par une virgule"
            value={emails}
            onChange={(event) => setEmails(event.target.value)}
            aria-invalid={state.fieldErrors?.emails ? true : undefined}
            aria-describedby={state.fieldErrors?.emails ? "rdvpermis-copies-erreur" : "rdvpermis-copies-aide"}
          />
          <SubmitButton variant="secondary" className="shrink-0" pendingLabel="Enregistrement…">
            Enregistrer
          </SubmitButton>
        </div>
        {state.fieldErrors?.emails ? (
          <p id="rdvpermis-copies-erreur" className="text-xs font-medium text-danger">
            {state.message}
          </p>
        ) : (
          <p id="rdvpermis-copies-aide" className="text-xs text-ink-subtle">
            Elles recevront une copie des réservations une fois l&apos;accès officiel ouvert.
          </p>
        )}
      </form>
      </div>

      <div className="flex items-start gap-2.5">
        <input
          id="rdvpermis-avertir"
          type="checkbox"
          className="mt-px size-5 shrink-0 accent-brand"
          checked={notify}
          onChange={(event) => toggleNotify(event.target.checked)}
          aria-describedby="rdvpermis-avertir-aide"
        />
        <p className="flex flex-wrap items-baseline gap-x-2">
          <label htmlFor="rdvpermis-avertir" className={labelClass}>
            M&apos;avertir des nouvelles places dans mes centres favoris
          </label>
          <span id="rdvpermis-avertir-aide" className="text-xs text-ink-subtle">
            Démonstration : le choix est enregistré, aucune alerte n&apos;est envoyée.
          </span>
        </p>
      </div>

      {state.status === "success" && !saving && (
        <Alert tone="success" className="py-3">
          {state.message}
        </Alert>
      )}
      {state.status === "error" && !state.fieldErrors?.emails && (
        <Alert tone="danger" role="alert" className="py-3">
          {state.message}
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-1.5">
          <label htmlFor="rdvpermis-permis" className={labelClass}>
            Permis
          </label>
          <select
            id="rdvpermis-permis"
            className={inputStyles}
            value={shown.permis}
            onChange={(event) => go({ ...shown, permis: event.target.value })}
          >
            {permisOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="rdvpermis-departement" className={labelClass}>
            Département
          </label>
          <select
            id="rdvpermis-departement"
            className={inputStyles}
            value={shown.departmentCode ?? ""}
            onChange={(event) => go({ permis: shown.permis, departmentCode: event.target.value || null, centreId: null })}
          >
            <option value="">Département d&apos;examen</option>
            {departments.map((d) => (
              <option key={d.code} value={d.code}>
                {d.code} · {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="rdvpermis-centre" className={labelClass}>
            Centre
          </label>
          <select
            id="rdvpermis-centre"
            className={inputStyles}
            value={shown.centreId ?? ""}
            disabled={shown.departmentCode === null || centres.length === 0}
            onChange={(event) => go({ ...shown, centreId: event.target.value || null })}
          >
            <option value="">Centre d&apos;examen</option>
            {centres
              .filter((c) => c.departmentCode === shown.departmentCode)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </div>
      </div>
    </div>
  );
}
