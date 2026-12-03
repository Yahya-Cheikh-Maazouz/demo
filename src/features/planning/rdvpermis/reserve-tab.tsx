// « Réserver » (server): reads the referential, the week's fictitious slots and the basket, then
// hands them to the client controls. Render inside <Suspense>.

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getRdvPermisBooking } from "@/lib/api/rdvpermis";
import { cn } from "@/lib/cn";
import { dayKey, formatDateLong, formatDayOfMonth, formatMonthShort, formatWeekdayShort } from "@/lib/format";
import { parisDateTime } from "@/lib/paris-time";
import type { RdvPermisBooking, RdvPermisBookingQuery } from "@/lib/rdvpermis-types";
import { BookingControls } from "./booking-controls";
import { rdvPermisHref } from "./href";
import { ReserveWorkspace } from "./reserve-workspace";

/** « lun. 30 nov. 2026 » */
function weekLabel(mondayKey: string): string {
  const iso = parisDateTime(mondayKey, 12).toISOString();
  return `${formatWeekdayShort(iso)} ${formatDayOfMonth(iso)} ${formatMonthShort(iso)} ${dayKey(iso).slice(0, 4)}`;
}

const arrowClass =
  "inline-flex size-11 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink transition-colors hover:bg-subtle";

function WeekNav({ booking }: { booking: RdvPermisBooking }) {
  const { week, selection } = booking;
  const base: RdvPermisBookingQuery = {
    permis: selection.permis,
    departement: selection.departmentCode ?? undefined,
    centre: selection.centreId ?? undefined,
  };
  const href = (monday: string) => rdvPermisHref("reserver", { ...base, semaine: monday === week.current ? undefined : monday });
  const monday = parisDateTime(week.start, 12).toISOString();
  const isCurrent = week.start === week.current;

  return (
    <div className="space-y-1.5">
      <p id="rdvpermis-semaine" className="text-sm font-semibold text-ink">
        Semaine du
      </p>
      <nav aria-labelledby="rdvpermis-semaine" className="flex flex-wrap items-center gap-2">
        <Link
          href={href(week.current)}
          scroll={false}
          aria-current={isCurrent ? "true" : undefined}
          className={cn(
            "inline-flex h-11 items-center rounded-xl border px-4 text-sm font-semibold transition-colors",
            isCurrent ? "border-brand/30 bg-brand-soft text-brand" : "border-line-strong bg-surface text-ink hover:bg-subtle",
          )}
        >
          Cette semaine
        </Link>
        {week.previous ? (
          <Link href={href(week.previous)} scroll={false} aria-label="Semaine précédente" className={arrowClass}>
            <ChevronLeft className="size-5" aria-hidden />
          </Link>
        ) : (
          <span aria-hidden className={cn(arrowClass, "cursor-not-allowed opacity-40")}>
            <ChevronLeft className="size-5" />
          </span>
        )}
        {week.next ? (
          <Link href={href(week.next)} scroll={false} aria-label="Semaine suivante" className={arrowClass}>
            <ChevronRight className="size-5" aria-hidden />
          </Link>
        ) : (
          <span aria-hidden className={cn(arrowClass, "cursor-not-allowed opacity-40")}>
            <ChevronRight className="size-5" />
          </span>
        )}
        <p className="ml-1 font-bold text-ink" aria-live="polite">
          <span className="sr-only">Semaine affichée : du {formatDateLong(monday).toLowerCase()}, </span>
          <time dateTime={week.start} aria-hidden>
            {weekLabel(week.start)}
          </time>
        </p>
      </nav>
      {!week.next && <p className="text-sm text-ink-subtle">Les créneaux de démonstration couvrent 12 semaines.</p>}
    </div>
  );
}

export async function ReserveTab({ query }: { query: RdvPermisBookingQuery }) {
  const booking = await getRdvPermisBooking(query);
  const centre = booking.centres.find((c) => c.id === booking.selection.centreId) ?? null;
  return (
    <ReserveWorkspace
      header={
        <>
          <BookingControls
            permisOptions={booking.permisOptions}
            departments={booking.departments}
            centres={booking.centres}
            favourites={booking.favourites}
            notifyNewPlaces={booking.notifyNewPlaces}
            ccEmails={booking.ccEmails}
            selection={booking.selection}
            weekStart={booking.week.start}
            currentWeek={booking.week.current}
          />
          <WeekNav booking={booking} />
        </>
      }
      days={booking.days}
      centreName={centre?.name ?? null}
      basket={booking.basket}
      students={booking.students}
      instructors={booking.instructors}
      canSeeStudents={booking.canSeeStudents}
      canValidate={booking.canValidate}
    />
  );
}

export function ReserveTabSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
        <Skeleton className="h-20 rounded-xl" />
        <Skeleton className="h-10 w-full max-w-md rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-20 rounded-xl" />
        <Skeleton className="h-16 w-full max-w-sm rounded-xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
      <Skeleton className="h-96 rounded-3xl" />
    </div>
  );
}
