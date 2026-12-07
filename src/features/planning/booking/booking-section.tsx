import { CalendarSearch, Check, Clock3 } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getBookingMonth } from "@/lib/api/eleve";
import { isReadOnly } from "@/lib/api/subscription-status";
import { cn } from "@/lib/cn";
import { formatDateLong, formatHours, formatMonthYear } from "@/lib/format";
import { addDays, mondayOf } from "@/lib/paris-time";
import { getTenant } from "@/lib/tenant";
import type { BalanceState, BookingMonth } from "@/lib/types";
import { bookingMonthQuery, planningHref, planningParams, type PlanningQuery } from "../booking-query";
import { BookingBlockedNotice } from "./blocked-notice";
import { dayLabel, fullName, noon } from "./booking-format";
import { BookingSelects } from "./booking-selects";
import { MonthCalendar, SLOTS_ANCHOR } from "./month-calendar";
import { RevealOnChange } from "./reveal-on-change";
import { SlotPicker } from "./slot-picker";

/** Colour of the credit value; the number itself says it (never the colour alone). */
const CREDIT_TONE: Record<BalanceState, string> = {
  ok: "text-brand",
  low: "text-warning",
  exhausted: "text-danger",
  uncovered: "text-danger",
  overdrawn: "text-danger",
};

/** « CRÉDIT DISPONIBLE 4 h »: the balance after reservations, as the API computes it. */
function CreditPill({ credit }: { credit: BookingMonth["credit"] }) {
  return (
    <p className="inline-flex shrink-0 items-center gap-2.5 self-start h-12 rounded-xl border border-line bg-surface px-3.5 shadow-sm lg:mt-6">
      <Clock3 className="size-4 shrink-0 text-brand" aria-hidden />
      <span className="text-[11px] font-bold tracking-[0.12em] text-ink-subtle uppercase">Crédit disponible</span>
      <strong className={cn("text-lg leading-none font-extrabold tabular-nums", CREDIT_TONE[credit.state])}>
        {formatHours(Math.max(0, credit.availableHours))}
      </strong>
    </p>
  );
}

/** Heading of the selected day and what can be done on it: slots, a full day, or a month without any free slot. */
function SlotsArea({
  booking,
  query,
  instructorName,
  blocked,
  phone,
}: {
  booking: BookingMonth;
  query: PlanningQuery;
  instructorName: string;
  blocked: BookingMonth["blocked"];
  phone: string | null;
}) {
  const { selectedDate, slots, rules } = booking;
  const eyebrow = <p className="eyebrow">Créneaux disponibles</p>;

  if (blocked) {
    return (
      <div>
        {eyebrow}
        <div className="mt-3">
          <BookingBlockedNotice code={blocked.code} message={blocked.message} phone={phone} />
        </div>
      </div>
    );
  }

  if (!selectedDate) {
    const next = booking.month < booking.lastMonth ? addDays(`${booking.month}-01`, 31).slice(0, 7) : null;
    return (
      <div>
        {eyebrow}
        <div className="mt-3 rounded-2xl border border-dashed border-line-strong p-4">
          <CalendarSearch className="size-5 text-ink-subtle" aria-hidden />
          <h4 className="mt-2 font-bold text-ink">
            Aucun créneau libre en {formatMonthYear(noon(`${booking.month}-01`)).toLowerCase()}
          </h4>
          <p className="mt-1 text-sm text-ink-muted">
            {instructorName} n&apos;a plus d&apos;horaire libre ce mois-ci
            {booking.instructors.length > 1 ? " : essayez un autre moniteur" : ""}. Le secrétariat peut aussi vous proposer un
            créneau.
          </p>
          {next && (
            <ButtonLink href={planningHref(query, { month: next, date: null })} scroll={false} variant="secondary" className="mt-3">
              Voir {formatMonthYear(noon(`${next}-01`)).toLowerCase()}
            </ButtonLink>
          )}
        </div>
      </div>
    );
  }

  const weekStart = mondayOf(selectedDate);
  const quotaFull = booking.quotaFullWeeks.includes(weekStart);
  const nextFree = booking.days.find((day) => day.date > selectedDate && day.state === "libre");
  const quota = `Semaine du ${dayLabel(weekStart)} : ${booking.weekBooked.lessons} / ${rules.maxLessonsPerWeek} rendez-vous, ${formatHours(booking.weekBooked.hours)} / ${formatHours(rules.maxHoursPerWeek)}.`;

  return (
    <div>
      {eyebrow}
      <h4 className="mt-1.5 text-lg font-extrabold tracking-[-0.01em] text-ink">{formatDateLong(noon(selectedDate))}</h4>
      <p className="mt-0.5 text-sm text-ink-muted">
        {slots.length === 0
          ? `Aucun horaire disponible avec ${instructorName}`
          : `${slots.length} ${slots.length > 1 ? "horaires disponibles" : "horaire disponible"} avec ${instructorName}`}
      </p>

      <div className="mt-4">
        {slots.length > 0 ? (
          <SlotPicker
            key={`${selectedDate}|${booking.instructor.id}`}
            slots={slots}
            dayLabel={dayLabel(selectedDate)}
            instructorId={booking.instructor.id}
            instructorName={instructorName}
            office={booking.office}
            returnParams={Object.fromEntries(planningParams({ ...query, month: null, date: selectedDate }))}
            footnote={quota}
          />
        ) : (
          <div role="status" className="rounded-2xl border border-dashed border-line-strong p-4">
            <p className="font-semibold text-ink">Complet ce jour-là.</p>
            <p className="mt-1 text-sm text-ink-muted">
              {quotaFull
                ? `Votre quota de ${rules.maxLessonsPerWeek} rendez-vous ou ${formatHours(rules.maxHoursPerWeek)} par semaine est atteint cette semaine-là. Choisissez une autre semaine ou demandez au secrétariat.`
                : `${instructorName} n'a plus d'horaire libre ce jour-là.`}
            </p>
            {nextFree && (
              <ButtonLink
                href={planningHref(query, { month: null, date: nextFree.date }, SLOTS_ANCHOR)}
                scroll={false}
                variant="secondary"
                className="mt-3"
              >
                Voir le {dayLabel(nextFree.date)}
              </ButtonLink>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Section 1 « Réserver une leçon » (client's mockup of 18 Nov 2026): « Moniteur » and « Agence »
 * selects, the credit, then « 01 Sélectionnez la date et l'heure » with the month calendar and the
 * free 1-hour slots of the selected day, and the footer reassurances. When the API says the
 * student cannot book (credit, starting evaluation, code, suspended training, read-only school),
 * the slots give way to its reason and the way out. Render inside <Suspense>.
 */
export async function BookingSection({ query }: { query: PlanningQuery }) {
  const [booking, readOnly, tenant] = await Promise.all([getBookingMonth(bookingMonthQuery(query)), isReadOnly(), getTenant()]);
  const instructorName = fullName(booking.instructor);
  // The subscription status read by the layout and the API's block say the same; either one is enough.
  const blocked: BookingMonth["blocked"] = readOnly ? { code: "lecture_seule", message: "" } : booking.blocked;
  const { rules } = booking;
  // The selects always contain the applied values (the API falls back to the referent and the student's office).
  const instructors = booking.instructors.some((i) => i.id === booking.instructor.id)
    ? booking.instructors
    : [booking.instructor, ...booking.instructors];
  const offices = booking.offices.includes(booking.office) ? booking.offices : [booking.office, ...booking.offices];
  const reassurances = [
    "Réservation sécurisée",
    rules.requireInstructorConfirmation ? "Confirmation du moniteur" : "Confirmation immédiate",
    `Annulation jusqu'à ${formatHours(rules.freeCancellationHours)} avant`,
  ];

  return (
    <Card className="p-4 sm:p-5">
      <p className="eyebrow">Mon planning</p>
      <h2 className="mt-2 text-xl leading-tight font-extrabold tracking-[-0.02em] text-ink sm:text-2xl">
        <span className="text-brand">1.</span> Réserver une leçon
      </h2>
      <p className="mt-1 text-sm text-ink-muted">Choisissez une date, sélectionnez un créneau libre, puis confirmez votre réservation.</p>

      <div className="mt-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <BookingSelects
          query={query}
          instructors={instructors}
          instructorId={booking.instructor.id}
          referentId={booking.referentId}
          restrictedToReferent={booking.restrictedToReferent}
          offices={offices}
          office={booking.office}
        />
        <CreditPill credit={booking.credit} />
      </div>

      <div className="@container mt-5 rounded-2xl border border-line bg-canvas/50 p-3 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-xs font-bold text-brand tabular-nums">
            01
          </span>
          <div className="min-w-0">
            <h3 className="text-lg font-bold tracking-[-0.01em] text-ink">Sélectionnez la date et l&apos;heure</h3>
            <p className="text-sm text-ink-muted">Seuls les créneaux libres de {instructorName} sont proposés.</p>
          </div>
        </div>

        <div className="mt-5 grid gap-5 rounded-2xl border border-line bg-surface p-2 sm:p-4 @3xl:grid-cols-[minmax(0,1fr)_17rem] @3xl:gap-0 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 @3xl:pr-5">
            <MonthCalendar booking={booking} query={query} />
          </div>
          <div className="min-w-0 border-t border-line px-1 pt-5 pb-1 @3xl:border-t-0 @3xl:border-l @3xl:pt-0 @3xl:pr-0 @3xl:pb-0 @3xl:pl-5">
            <RevealOnChange id={SLOTS_ANCHOR} trigger={query.date}>
              <SlotsArea booking={booking} query={query} instructorName={instructorName} blocked={blocked} phone={tenant?.phone ?? null} />
            </RevealOnChange>
          </div>
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 text-xs text-ink-muted">
        {reassurances.map((text) => (
          <li key={text} className="flex items-center gap-1.5">
            <Check className="size-3.5 shrink-0 text-success" aria-hidden />
            {text}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Same footprint as BookingSection: title, selects and credit, calendar and slots. */
export function BookingSectionSkeleton() {
  return (
    <Card className="p-4 sm:p-5">
      <LoadingLabel>Chargement des créneaux disponibles…</LoadingLabel>
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-3 h-8 w-64 max-w-full" />
      <Skeleton className="mt-2 h-4 w-96 max-w-full" />
      <div className="mt-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
          {[0, 1].map((i) => (
            <div key={i}>
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-1.5 h-12 rounded-xl" />
              <Skeleton className="mt-1.5 h-3 w-40" />
            </div>
          ))}
        </div>
        <Skeleton className="h-12 w-52 rounded-xl lg:mt-6" />
      </div>
      <div className="@container mt-5 rounded-2xl border border-line p-3 sm:p-5">
        <div className="flex items-start gap-3">
          <Skeleton className="size-9 rounded-xl" />
          <div className="flex-1">
            <Skeleton className="h-5 w-64 max-w-full" />
            <Skeleton className="mt-1.5 h-4 w-72 max-w-full" />
          </div>
        </div>
        <div className="mt-5 grid gap-5 @3xl:grid-cols-[minmax(0,1fr)_17rem] @4xl:grid-cols-[minmax(0,1fr)_20rem]">
          <Skeleton className="h-[22rem] rounded-2xl" />
          <Skeleton className="h-[16rem] rounded-2xl @3xl:h-[22rem]" />
        </div>
      </div>
      <Skeleton className="mx-auto mt-4 h-4 w-96 max-w-full" />
    </Card>
  );
}
