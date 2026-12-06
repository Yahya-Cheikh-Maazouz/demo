import { Suspense } from "react";
import { CalendarDays } from "lucide-react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStaffUser } from "@/lib/api/gestion";
import { getDashboardHeader } from "@/lib/api/tableau-de-bord";
import { dayKey, formatDateLong } from "@/lib/format";
import { can } from "@/lib/permissions";
import { NewLessonButton } from "./new-lesson-button";
import { readDashboardPlanning } from "./planning-data";

const FRAME = "flex flex-col gap-4 rounded-3xl border border-line/80 bg-linear-to-br from-brand-soft via-surface to-surface p-5 shadow-card sm:p-6 lg:flex-row lg:items-center lg:justify-between";

/** « Nouveau RDV » with the planning's data; nothing without "planning.gerer" (and eleves.voir). */
async function NewLessonAction() {
  const data = await readDashboardPlanning();
  if (!data?.permissions.canCreate) return null;
  return <NewLessonButton {...data} />;
}

/**
 * The dashboard's header (D1): « Bonjour, {prénom} », « L'essentiel de votre journée à {école} »,
 * the date of the day (the server's `now`, Paris) and « Nouveau RDV » for whoever may book.
 * Reads the session: render inside <Suspense>.
 */
export async function DashboardGreeting() {
  const [header, user] = await Promise.all([getDashboardHeader(), getStaffUser()]);
  const today = dayKey(header.now);
  // The button needs the planning's data (instructors, vehicles, students): its own boundary.
  const mayBook = can(user, "planning.voir") && can(user, "planning.gerer") && can(user, "eleves.voir");
  return (
    <header className={FRAME}>
      <div className="min-w-0">
        <p className="eyebrow mb-2">Tableau de bord</p>
        <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-4xl">Bonjour, {header.firstName}</h1>
        <p className="mt-1.5 text-base text-ink-muted">
          L&apos;essentiel de votre journée à <span className="font-semibold text-ink">{header.schoolName}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-sm font-semibold text-ink">
          <CalendarDays className="size-4 shrink-0 text-ink-subtle" aria-hidden />
          <span className="sr-only">Nous sommes le </span>
          <time dateTime={today}>
            {formatDateLong(header.now)} {today.slice(0, 4)}
          </time>
        </p>
        {mayBook && (
          <Suspense fallback={<Skeleton className="h-11 w-36 rounded-xl" />}>
            <NewLessonAction />
          </Suspense>
        )}
      </div>
    </header>
  );
}

export function DashboardGreetingSkeleton() {
  return (
    <div className={FRAME}>
      <LoadingLabel>Chargement du tableau de bord…</LoadingLabel>
      <div className="min-w-0 flex-1">
        <Skeleton className="mb-3 h-3 w-28" />
        <Skeleton className="h-9 w-64 max-w-full sm:h-10" />
        <Skeleton className="mt-2.5 h-5 w-80 max-w-full" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-11 w-60 rounded-xl" />
        <Skeleton className="h-11 w-36 rounded-xl" />
      </div>
    </div>
  );
}
