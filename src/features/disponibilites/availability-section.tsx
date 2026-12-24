import { Button } from "@/components/ui/button";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getStudentProfile } from "@/lib/api/eleve";
import { DAYS } from "@/lib/availability";
import { WeekEditor } from "./week-editor";
import { DayFrame, SHORTCUTS, WeekFrame } from "./week-frame";

/** The student's recorded week, ready to edit. Render inside <Suspense>. */
export async function AvailabilitySection() {
  const { availabilities } = await getStudentProfile();
  return <WeekEditor recorded={availabilities} />;
}

export function AvailabilitySectionSkeleton() {
  return (
    <WeekFrame
      shortcuts={SHORTCUTS.map(({ label }) => (
        <Button key={label} variant="secondary" className="border-brand/40!" disabled>
          {label}
        </Button>
      ))}
      badge={<Skeleton className="h-6 w-16 rounded-full" />}
    >
      <LoadingLabel>Chargement de vos disponibilités…</LoadingLabel>
      {DAYS.map((day) => (
        <DayFrame key={day} day={day} count={<Skeleton className="inline-block h-3 w-12" />}>
          <Skeleton className="h-5 w-full rounded-full" />
          <Skeleton className="mt-[1.4rem] h-(--button-height) w-24 rounded-full" />
        </DayFrame>
      ))}
    </WeekFrame>
  );
}
