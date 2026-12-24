import type { ReactNode } from "react";
import { CircleHelp, Clock3 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { DAY_END, DAY_START, type Day } from "@/lib/availability";

/** The client gave the names only: the hours of « Matinée » and « Soirée » are still to be confirmed. */
export const SHORTCUTS = [
  { label: "Journée entière", start: DAY_START, end: DAY_END },
  { label: "Matinée", start: 7 * 60, end: 12 * 60 },
  { label: "Soirée", start: 17 * 60, end: 21 * 60 },
];

/** The page's two cards, after the client's mockup: title with the shortcuts, then the usual week. */
export function WeekFrame({ shortcuts, badge, children }: { shortcuts: ReactNode; badge: ReactNode; children: ReactNode }) {
  return (
    <>
      <Card className="bg-linear-to-br from-surface to-brand-soft px-4 py-3.5 sm:px-[17px]">
        <PageHeader
          className="mb-0!"
          eyebrow="Mon planning"
          title="Mes disponibilités"
          description="Faites glisser les poignées pour indiquer précisément les horaires qui vous conviennent."
          actions={shortcuts}
        />
      </Card>

      <Card className="mt-3.5 overflow-clip">
        <div className="flex items-center gap-2.5 border-b border-line bg-subtle/40 px-3.5 py-2.5 sm:px-4">
          <Clock3 className="size-4 shrink-0 text-brand" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="text-[13px] leading-5 font-bold text-ink">Votre semaine type</h2>
            <p className="text-xs text-ink-muted">De 7 h à 21 h · pas de 30 minutes</p>
          </div>
          {badge}
        </div>
        {children}
        <p className="flex items-start gap-2 bg-subtle/40 px-3.5 py-2.5 text-[13px] text-ink-muted sm:items-center sm:px-4">
          <CircleHelp className="mt-0.5 size-3.5 shrink-0 text-brand sm:mt-0" aria-hidden />
          Ces disponibilités restent indicatives. L’auto-école confirmera chaque leçon selon le planning réel.
        </p>
      </Card>
    </>
  );
}

/** One day: name and count on the left (above the track on a phone), so that the seven tracks line up. */
export function DayFrame({ day, count, children }: { day: Day; count: ReactNode; children: ReactNode }) {
  return (
    <section
      aria-labelledby={`jour-${day}`}
      className="grid gap-x-0 gap-y-2.5 border-b border-line px-4 pt-3 pb-2 sm:grid-cols-[92px_minmax(0,1fr)] sm:px-[15px]"
    >
      <div className="flex items-baseline justify-between gap-2 sm:block">
        <h3 id={`jour-${day}`} className="text-sm font-bold text-ink sm:text-[13px]">
          {day}
        </h3>
        <div className="text-xs text-ink-muted">{count}</div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
