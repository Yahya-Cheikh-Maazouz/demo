import { CalendarClock } from "lucide-react";
import type { DraftOccurrence } from "@/lib/types";
import { shortDay } from "./availability";

/**
 * The driving lesson compared with the student's usual week. Discreet on purpose: a preference never
 * blocks a booking; the conflicts are in AvailabilityFeedback. Series: each date on its own day.
 */
export function StudentPreference({ occurrences }: { occurrences: DraftOccurrence[] }) {
  const compared = occurrences.flatMap((o) => (o.preference ? [{ date: o.date, ...o.preference }] : []));
  if (compared.length === 0) return null;
  const outside = compared.filter((o) => o.status === "hors_plage");
  const [first] = compared;
  const ofDay = `${first.day.toLowerCase()} : ${first.ranges.length > 0 ? first.ranges.join(", ") : "aucune plage"}`;

  let text: string;
  if (first.status === "non_renseigne") text = "Disponibilités non renseignées";
  else if (compared.length === 1) text = outside.length === 0 ? `Dans les disponibilités de l'élève (${ofDay})` : `Hors des disponibilités de l'élève, au moins en partie (${ofDay})`;
  else if (outside.length === 0) text = "Toutes les séances sont dans les disponibilités de l'élève";
  else text = `${outside.length} séance${outside.length > 1 ? "s" : ""} sur ${compared.length} hors des disponibilités de l'élève, au moins en partie : ${outside.map((o) => shortDay(o.date)).join(", ")}`;

  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-[13px] text-ink-muted">
      <CalendarClock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>
        {text}
        {outside.length > 0 && <span className="text-ink-subtle"> · à titre indicatif, la réservation reste possible</span>}
      </span>
    </p>
  );
}
