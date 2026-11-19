import { CalendarX2 } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateShort, formatHours, formatTime } from "@/lib/format";
import type { ParcoursLesson } from "@/lib/types";
import { LESSON_KIND_LABEL } from "./training-meta";

const instructorName = (l: ParcoursLesson) => `${l.instructor.firstName} ${l.instructor.lastName}`;

/**
 * "Mes parcours / Mes trajets" (client's PDF, section 5): Intitulé, Moniteur, Date, Heure, Durée,
 * oldest first, with the total. A table from `sm`, a list of cards on a phone.
 */
export function ParcoursTable({ lessons, headingId }: { lessons: ParcoursLesson[]; headingId: string }) {
  if (lessons.length === 0) {
    return (
      <EmptyState
        icon={CalendarX2}
        title="Aucune leçon effectuée pour l'instant"
        description="Vos leçons et rendez-vous avec l'auto-école apparaîtront ici une fois effectués."
      />
    );
  }
  const total = lessons.reduce((sum, l) => sum + l.durationHours, 0);
  return (
    <>
      <table aria-labelledby={headingId} className="hidden w-full text-left text-sm sm:table">
        <thead className="border-y border-line bg-subtle text-xs font-bold tracking-[0.08em] text-ink-subtle uppercase">
          <tr>
            <th scope="col" className="py-3 pr-3 pl-5 sm:pl-6">
              Intitulé
            </th>
            <th scope="col" className="px-3 py-3">
              Moniteur
            </th>
            <th scope="col" className="px-3 py-3">
              Date
            </th>
            <th scope="col" className="px-3 py-3">
              Heure
            </th>
            <th scope="col" className="py-3 pr-5 pl-3 text-right sm:pr-6">
              Durée
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {lessons.map((l) => (
            <tr key={l.id}>
              <th scope="row" className="py-3 pr-3 pl-5 font-semibold text-ink sm:pl-6">
                {LESSON_KIND_LABEL[l.kind]}
              </th>
              <td className="px-3 py-3 text-ink-muted">{instructorName(l)}</td>
              <td className="px-3 py-3 text-ink tabular-nums">{formatDateShort(l.start)}</td>
              <td className="px-3 py-3 text-ink tabular-nums">{formatTime(l.start)}</td>
              <td className="py-3 pr-5 pl-3 text-right font-semibold text-ink tabular-nums sm:pr-6">{formatHours(l.durationHours)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-line">
          <tr>
            <th scope="row" colSpan={4} className="py-3 pr-3 pl-5 text-right font-semibold text-ink-muted sm:pl-6">
              Total
            </th>
            <td className="py-3 pr-5 pl-3 text-right font-extrabold text-ink tabular-nums sm:pr-6">{formatHours(total)}</td>
          </tr>
        </tfoot>
      </table>

      <ul aria-labelledby={headingId} className="divide-y divide-line border-t border-line sm:hidden">
        {lessons.map((l) => (
          <li key={l.id} className="flex items-start justify-between gap-3 px-5 py-3.5">
            <div className="min-w-0">
              <p className="font-semibold text-ink">{LESSON_KIND_LABEL[l.kind]}</p>
              <p className="mt-0.5 text-sm text-ink-muted">
                <span className="tabular-nums">
                  {formatDateShort(l.start)} · {formatTime(l.start)}
                </span>{" "}
                · {instructorName(l)}
              </p>
            </div>
            <p className="shrink-0 font-bold text-ink tabular-nums">
              <span className="sr-only">Durée : </span>
              {formatHours(l.durationHours)}
            </p>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 px-5 py-3.5">
          <p className="font-semibold text-ink-muted">Total</p>
          <p className="font-extrabold text-ink tabular-nums">{formatHours(total)}</p>
        </li>
      </ul>
    </>
  );
}
