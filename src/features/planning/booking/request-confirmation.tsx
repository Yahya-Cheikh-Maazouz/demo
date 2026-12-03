import { getLessons } from "@/lib/api/eleve";
import { dayKey, formatTimeRange } from "@/lib/format";
import { dayLabel } from "./booking-format";
import { ConfirmationBanner } from "./confirmation-banner";
import { instructorLabel } from "@/lib/planning-motifs";

/**
 * Banner after a booking (?demande=<lesson id>), naming the instructor and the slot, with the
 * lesson's status read from the API. Nothing when the lesson is no longer upcoming (cancelled,
 * past) or not the student's. Render inside <Suspense>.
 */
export async function RequestConfirmation({ requestId, dismissHref }: { requestId: string | null; dismissHref: string }) {
  if (!requestId) return null;
  const { upcoming } = await getLessons();
  const lesson = upcoming.find((l) => l.id === requestId);
  if (!lesson || (lesson.status !== "a_confirmer" && lesson.status !== "confirme")) return null;
  return (
    <ConfirmationBanner
      instructorName={instructorLabel(lesson)}
      slot={`${dayLabel(dayKey(lesson.start))}, ${formatTimeRange(lesson.start, lesson.end)}`}
      meetingPoint={lesson.meetingPoint}
      status={lesson.status}
      durationHours={lesson.durationHours}
      agendaHref={`/eleve/planning/agenda/${encodeURIComponent(lesson.id)}`}
      dismissHref={dismissHref}
    />
  );
}
