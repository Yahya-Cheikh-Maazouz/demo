"use client";

import { useActionState, useOptimistic, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { CalendarCheck, CircleAlert, CircleCheck, Loader2, MapPin, Plus, ShoppingBasket, Trash2, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { inputStyles } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { formatDateLong, formatDayOfMonth, formatMonthShort, formatTime, formatWeekdayShort } from "@/lib/format";
import type { RdvPermisBooking, RdvPermisPlace } from "@/lib/rdvpermis-types";
import { INITIAL_RDVPERMIS_STATE, type RdvPermisActionState } from "./action-state";
import { reserveAction } from "./actions";
import { rdvPermisHref } from "./href";

type Props = Pick<RdvPermisBooking, "days" | "basket" | "students" | "instructors" | "canSeeStudents" | "canValidate"> & {
  /** Favourites and filters, above the slots. */
  header: ReactNode;
  /** Week navigation, in the slots' heading row. */
  weekNav: ReactNode;
  /** Name of the chosen centre, for the slots' labels; null until one is chosen. */
  centreName: string | null;
};

/** « mar. 15 déc. » */
const shortDay = (iso: string) => `${formatWeekdayShort(iso)} ${formatDayOfMonth(iso)} ${formatMonthShort(iso)}`;
/** « mardi 15 décembre à 08:30 » */
const spokenWhen = (iso: string) => `${formatDateLong(iso).toLowerCase()} à ${formatTime(iso)}`;

function Feedback({ state, pending }: { state: RdvPermisActionState; pending: boolean }) {
  if (pending || state.status === "idle" || !state.message) return null;
  return state.status === "success" ? (
    <Alert tone="success" className="py-3">
      {state.message}
    </Alert>
  ) : (
    <Alert tone="danger" role="alert" className="py-3">
      {state.message}
    </Alert>
  );
}

/** A fictitious convocation time: adds one place to the basket. */
function SlotButton({ slotId, start, remaining, inBasket, disabled, centreName }: {
  slotId: string;
  start: string;
  remaining: number;
  inBasket: number;
  disabled: boolean;
  centreName: string;
}) {
  const { pending, data } = useFormStatus();
  const loading = pending && data?.get("slotId") === slotId;
  const full = remaining === 0;
  const places = full ? "Complet" : `${remaining} place${remaining > 1 ? "s" : ""}`;
  return (
    <button
      type="submit"
      name="slotId"
      value={slotId}
      disabled={disabled || full || pending}
      aria-busy={loading || undefined}
      aria-label={`${formatTime(start)}, ${centreName} : ${full ? "complet" : `ajouter une place au panier (${places} libre${remaining > 1 ? "s" : ""})`}${inBasket > 0 ? `, ${inBasket} déjà dans le panier` : ""}`}
      className={cn(
        "flex min-h-11 w-full items-center justify-between gap-1 rounded-lg border px-2 py-1 text-left transition-colors lg:min-h-9",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
        full
          ? "cursor-not-allowed border-line bg-subtle text-ink-subtle"
          : "border-brand/30 bg-brand-soft text-ink hover:border-brand hover:bg-brand-soft/70 disabled:cursor-not-allowed disabled:opacity-60",
      )}
    >
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1">
        <span className="text-sm font-bold tabular-nums">{formatTime(start)}</span>
        <span className="text-xs text-ink-muted">
          {places}
          {inBasket > 0 && ` · ${inBasket} au panier`}
        </span>
      </span>
      {loading ? (
        <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
      ) : full ? null : (
        <Plus className="size-4 shrink-0 text-brand" aria-hidden />
      )}
    </button>
  );
}

function Slots({ days, basketFull, centreName, weekNav }: { days: NonNullable<RdvPermisBooking["days"]>; basketFull: boolean; centreName: string; weekNav: ReactNode }) {
  const [state, dispatch, pending] = useActionState(reserveAction, INITIAL_RDVPERMIS_STATE);
  const total = days.reduce((n, d) => n + d.slots.length, 0);
  return (
    <section aria-labelledby="rdvpermis-creneaux" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h3 id="rdvpermis-creneaux" className="text-base font-bold text-ink">
            Créneaux de démonstration
          </h3>
          <p className="text-xs text-ink-muted">
            {basketFull
              ? "Le panier est complet (12 places) : validez ou retirez une place pour en ajouter d'autres."
              : "Chaque clic ajoute une place au panier « Réservations en cours »."}
          </p>
        </div>
        {weekNav}
      </div>
      <Feedback state={state} pending={pending} />
      {total === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-4 text-center text-sm text-ink-muted">
          Aucune place ouverte cette semaine dans ce centre. Essayez la semaine suivante ou un autre centre.
        </p>
      ) : (
        <form action={dispatch}>
          <input type="hidden" name="intent" value="ajouter" />
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {days.map((day) => (
              <li key={day.dayKey} className="rounded-xl border border-line bg-surface p-2">
                <h4 className="text-sm font-bold text-ink first-letter:uppercase">
                  {/* « Lun. 14 déc. » on one line; the full date stays for screen readers. */}
                  <time dateTime={day.dayKey} aria-label={formatDateLong(day.date)}>{shortDay(day.date)}</time>
                </h4>
                {day.slots.length === 0 ? (
                  <p className="mt-1.5 text-sm text-ink-subtle">Aucune place</p>
                ) : (
                  <ul className="mt-1.5 space-y-1.5">
                    {day.slots.map((slot) => (
                      <li key={slot.id}>
                        <SlotButton
                          slotId={slot.id}
                          start={slot.start}
                          remaining={slot.remaining}
                          inBasket={slot.inBasket}
                          disabled={basketFull}
                          centreName={centreName}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </form>
      )}
    </section>
  );
}

/** Icon-only submit button (remove a place): 44 px target, spinner while its form is pending. */
function RemoveButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      aria-label={label}
      title={label}
      disabled={pending}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
    >
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <X className="size-5" aria-hidden />}
    </button>
  );
}

function PlaceRow({
  place,
  students,
  takenBy,
  canSeeStudents,
  dispatch,
}: {
  place: RdvPermisPlace;
  students: RdvPermisBooking["students"];
  /** studentId → id of the place that has them. */
  takenBy: Map<string, string>;
  canSeeStudents: boolean;
  dispatch: (payload: FormData) => void;
}) {
  const [studentId, setStudentId] = useOptimistic(place.studentId ?? "");
  const [, startTransition] = useTransition();
  const selectId = `rdvpermis-place-${place.id}`;
  const errorId = `${selectId}-erreur`;
  const choices = students.filter((s) => s.permis === place.permis);

  function choose(value: string) {
    const data = new FormData();
    data.set("intent", "eleve");
    data.set("placeId", place.id);
    data.set("studentId", value);
    startTransition(() => {
      setStudentId(value);
      dispatch(data);
    });
  }

  return (
    <li className={cn("rounded-2xl border p-3", place.error ? "border-danger/40 bg-danger-soft/40" : "border-line")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink">
            <time dateTime={place.start}>
              {shortDay(place.start)} · {formatTime(place.start)}
            </time>
          </p>
          <p className="flex items-center gap-1 text-xs text-ink-muted">
            <MapPin className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{place.centre.name}</span>
            <span aria-hidden>·</span>
            <span className="shrink-0">Permis {place.permis}</span>
          </p>
        </div>
        <form action={dispatch}>
          <input type="hidden" name="intent" value="retirer" />
          <input type="hidden" name="placeId" value={place.id} />
          <RemoveButton label={`Retirer la place du ${spokenWhen(place.start)}`} />
        </form>
      </div>
      {canSeeStudents ? (
        <div className="mt-2 space-y-1">
          <label htmlFor={selectId} className="text-xs font-semibold text-ink-muted">
            Élève
          </label>
          <select
            id={selectId}
            className={cn(inputStyles, "h-11 text-sm")}
            value={studentId}
            onChange={(event) => choose(event.target.value)}
            aria-invalid={place.error ? true : undefined}
            aria-describedby={place.error ? errorId : undefined}
          >
            <option value="">{choices.length === 0 ? `Aucun élève prêt pour le permis ${place.permis}` : "Choisir un élève avec NEPH"}</option>
            {choices.map((s) => {
              const elsewhere = takenBy.get(s.id);
              const taken = elsewhere !== undefined && elsewhere !== place.id;
              return (
                <option key={s.id} value={s.id} disabled={taken}>
                  {s.name} · dossier {s.fileReference}
                  {taken ? " (déjà au panier)" : ""}
                </option>
              );
            })}
          </select>
        </div>
      ) : (
        <p className="mt-2 text-sm text-ink-muted">Le choix des élèves demande l&apos;accès aux dossiers élèves.</p>
      )}
      {place.error && (
        <p id={errorId} className="mt-2 flex items-start gap-1.5 text-sm font-medium text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {place.error}
        </p>
      )}
    </li>
  );
}

function InstructorSelect({ value, instructors, dispatch }: { value: string | null; instructors: RdvPermisBooking["instructors"]; dispatch: (payload: FormData) => void }) {
  const [instructorId, setInstructorId] = useOptimistic(value ?? "");
  const [, startTransition] = useTransition();
  function choose(next: string) {
    const data = new FormData();
    data.set("intent", "moniteur");
    data.set("instructorId", next);
    startTransition(() => {
      setInstructorId(next);
      dispatch(data);
    });
  }
  return (
    <div className="space-y-1.5">
      <label htmlFor="rdvpermis-moniteur" className="text-sm font-semibold text-ink">
        Assigner au moniteur
      </label>
      <select
        id="rdvpermis-moniteur"
        className={inputStyles}
        value={instructorId}
        onChange={(event) => choose(event.target.value)}
        aria-describedby="rdvpermis-moniteur-aide"
      >
        <option value="">Sélectionner un moniteur</option>
        {instructors.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
      </select>
      <p id="rdvpermis-moniteur-aide" className="text-xs text-ink-subtle">
        Il accompagne les candidats : un RDV « Examen » est créé sur son planning pour chaque place, l&apos;un après l&apos;autre à partir de
        l&apos;heure de convocation.
      </p>
    </div>
  );
}

function Basket({ basket, students, instructors, canSeeStudents, canValidate }: Omit<Props, "days" | "header" | "weekNav" | "centreName">) {
  const [state, dispatch, pending] = useActionState(reserveAction, INITIAL_RDVPERMIS_STATE);
  const { places, max } = basket;
  const takenBy = new Map(places.flatMap((p) => (p.studentId ? [[p.studentId, p.id] as const] : [])));
  const results = !pending && state.results && state.results.length > 0 ? state.results : null;

  return (
    <section aria-labelledby="rdvpermis-panier" className="space-y-3 rounded-2xl border border-line bg-surface p-3 shadow-card lg:sticky lg:top-[calc(var(--staff-bar-height)+1rem)]">
      <div className="flex items-center justify-between gap-2">
        <h3 id="rdvpermis-panier" className="flex items-center gap-1.5 text-base font-extrabold tracking-tight text-ink">
          <ShoppingBasket className="size-4 shrink-0 text-brand" aria-hidden />
          Réservations en cours
        </h3>
        <span className="shrink-0 rounded-full bg-subtle px-2 py-1 text-xs font-semibold text-ink-muted tabular-nums">
          {places.length} / {max} places
        </span>
      </div>

      {places.length === 0 ? (
        <div className="space-y-1 text-sm text-ink-muted">
          <p>Aucune place d&apos;examen dans le panier.</p>
          <p>Vous pouvez ajouter jusqu&apos;à {max} places.</p>
        </div>
      ) : (
        <ul className="space-y-2" aria-label="Places du panier">
          {places.map((place) => (
            <PlaceRow key={place.id} place={place} students={students} takenBy={takenBy} canSeeStudents={canSeeStudents} dispatch={dispatch} />
          ))}
        </ul>
      )}

      <InstructorSelect value={basket.instructorId} instructors={instructors} dispatch={dispatch} />

      <Feedback state={state} pending={pending} />
      {results && (
        <ul className="space-y-1.5 text-sm" aria-label="Résultat de la validation">
          {results.map((r) => (
            <li key={r.placeId} className="flex items-start gap-2">
              {r.ok ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              ) : (
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
              )}
              <span>
                <span className="font-semibold text-ink">{r.studentName}</span> · {shortDay(r.start)} à {formatTime(r.start)} :{" "}
                <span className="sr-only">{r.ok ? "validée. " : "refusée. "}</span>
                <span className="text-ink-muted">{r.message}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {results && results.some((r) => r.ok) && (
        <p className="text-sm">
          <Link href={rdvPermisHref("bordereaux")} className="font-semibold text-brand underline-offset-2 hover:underline">
            Voir les bordereaux à imprimer
          </Link>
        </p>
      )}

      <form action={dispatch} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <SubmitButton
          name="intent"
          value="vider"
          variant="secondary"
          disabled={places.length === 0}
          icon={<Trash2 className="size-4" aria-hidden />}
          pendingLabel="Vidage…"
        >
          Vider le panier
        </SubmitButton>
        <SubmitButton
          name="intent"
          value="valider"
          disabled={places.length === 0 || !canValidate}
          icon={<CalendarCheck className="size-4" aria-hidden />}
          pendingLabel="Validation…"
        >
          Valider les places
        </SubmitButton>
      </form>
      {!canValidate && (
        <p className="text-sm text-ink-muted">Valider les places crée des RDV : il faut le droit de créer des rendez-vous sur le planning.</p>
      )}
    </section>
  );
}

/** « Réserver »: the week's fictitious slots on the left, the basket on the right (below on a phone). */
export function ReserveWorkspace({ header, weekNav, days, centreName, basket, students, instructors, canSeeStudents, canValidate }: Props) {
  const basketFull = basket.places.length >= basket.max;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="min-w-0 space-y-3">
        {header}
        {days && centreName ? (
          // A new week or centre starts without the previous message.
          <Slots key={`${days[0]?.dayKey ?? ""}-${centreName}`} days={days} basketFull={basketFull} centreName={centreName} weekNav={weekNav} />
        ) : (
          <>
            {weekNav}
            <p className="rounded-xl border border-dashed border-line-strong px-4 py-4 text-center text-sm text-ink-muted">
              Choisissez un département et un centre pour afficher les créneaux de démonstration.
            </p>
          </>
        )}
      </div>
      <Basket basket={basket} students={students} instructors={instructors} canSeeStudents={canSeeStudents} canValidate={canValidate} />
    </div>
  );
}
