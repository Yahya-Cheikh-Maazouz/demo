import { Suspense } from "react";
import { CalendarDays } from "lucide-react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStaffUser } from "@/lib/api/gestion";
import { getDashboardHeader } from "@/lib/api/tableau-de-bord";
import { dayKey, formatDateLong } from "@/lib/format";
import { can } from "@/lib/permissions";
import { NewLessonButton } from "./new-lesson-button";
import { readDashboardPlanning } from "./planning-data";

const FRAME = "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-3xl border border-line/80 bg-linear-to-br from-brand-soft via-surface to-surface px-3 py-1.5 shadow-card";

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
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <h1 className="text-lg leading-tight font-extrabold tracking-[-0.03em] text-ink">Bonjour, {header.firstName}</h1>
        <p className="text-sm leading-tight text-ink-muted">
          L&apos;essentiel de votre journée à <span className="font-semibold text-ink">{header.schoolName}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="inline-flex h-8 items-center gap-2 rounded-xl border border-line bg-surface px-2 text-sm font-semibold text-ink">
          <CalendarDays className="size-4 shrink-0 text-ink-subtle" aria-hidden />
          <span className="sr-only">Nous sommes le </span>
          <time dateTime={today}>
            {formatDateLong(header.now)} {today.slice(0, 4)}
          </time>
        </p>
        {mayBook && (
          <Suspense fallback={<Skeleton className="h-8 w-32 rounded-xl" />}>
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
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Skeleton className="h-5 w-36 max-w-full" />
        <Skeleton className="h-4 w-56 max-w-full" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-8 w-40 rounded-xl" />
        <Skeleton className="h-8 w-32 rounded-xl" />
      </div>
    </div>
  );
}
