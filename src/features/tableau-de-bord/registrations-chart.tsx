"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { DashboardRegistrations } from "@/lib/types";
import { ChartViewport, ColumnTooltip, Gridlines, PLOT_HEIGHT, YAxis } from "./chart-parts";
import { axisTicks, percentOf, tooltipAlign } from "./chart-scale";
import { DialogFooter, DialogRow, DialogRowList } from "./dialog-rows";
import { plural } from "./links";

type Month = DashboardRegistrations["months"][number];

const registrations = (count: number) => plural(count, "inscription", "inscriptions");

/**
 * « Inscriptions par mois »: one column per month, January to December. A month with
 * registrations is a button (tooltip on hover and focus, the list of students in a dialog); months
 * to come stay empty. The same numbers are in a visually hidden table.
 */
export function RegistrationsChart({ year, months }: { year: number; months: Month[] }) {
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const open = months.find((m) => m.month === openMonth) ?? null;
  const ticks = axisTicks(Math.max(0, ...months.map((m) => m.count)));
  const top = ticks[ticks.length - 1];
  const current = months.findLast((m) => !m.future)?.month;

  return (
    <div className="flex flex-1 flex-col px-3 pt-2 pb-2">
      <ChartViewport>
        <div className="flex flex-1 gap-2">
          <YAxis ticks={ticks} format={String} className="w-4" />
          <div className={cn("relative min-w-0 flex-1", PLOT_HEIGHT)}>
            <Gridlines ticks={ticks} />
            <div role="group" aria-label={`Inscriptions par mois en ${year}`} className="absolute inset-0 grid grid-cols-12">
              {months.map((m, index) => {
                const height = percentOf(m.count, top);
                if (m.future || m.count === 0) return <div key={m.month} aria-hidden />;
                return (
                  <button
                    key={m.month}
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`${m.label} : ${registrations(m.count)}, voir les élèves`}
                    onClick={() => setOpenMonth(m.month)}
                    className="group relative flex h-full items-end justify-center rounded-md"
                  >
                    <span
                      aria-hidden
                      className="w-3/5 max-w-6 rounded-t-[4px] bg-brand transition-colors group-hover:bg-brand-strong"
                      style={{ height: `${height}%` }}
                    />
                    <ColumnTooltip bottom={height} align={tooltipAlign(index, months.length)}>
                      <span className="font-bold">{m.label}</span> · {registrations(m.count)}
                    </ColumnTooltip>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div aria-hidden className="ml-6 grid grid-cols-12 pt-2 text-center text-xs leading-none">
          {months.map((m) => (
            <span key={m.month} className={cn(m.month === current ? "font-bold text-ink" : "text-ink-subtle")}>
              <span className="@min-[28rem]:hidden">{m.shortLabel.charAt(0).toUpperCase()}</span>
              <span className="hidden @min-[28rem]:inline">{m.shortLabel}</span>
            </span>
          ))}
        </div>
      </ChartViewport>

      {/* A table ignores the 1 px width of sr-only: its wrapper clips it (no page overflow on a phone). */}
      <div className="sr-only">
        <table>
          <caption>Inscriptions par mois en {year}</caption>
          <thead>
            <tr>
              <th scope="col">Mois</th>
              <th scope="col">Inscriptions</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <th scope="row">{m.label}</th>
                <td>{m.future ? "à venir" : m.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog
        open={open !== null}
        onClose={() => setOpenMonth(null)}
        title={open ? `Inscriptions · ${open.label}` : ""}
        description={open ? `${plural(open.count, "élève inscrit", "élèves inscrits")} ce mois-là.` : undefined}
        footer={
          <DialogFooter onClose={() => setOpenMonth(null)}>
            <ButtonLink href="/gestion/eleves">
              Liste des élèves
              <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
          </DialogFooter>
        }
      >
        {open && (
          <DialogRowList label={`Élèves inscrits en ${open.label}`} empty="Aucune inscription ce mois-là." count={open.students.length}>
            {open.students.map((s) => (
              <DialogRow key={s.id} title={s.name} detail={`Inscription le ${formatDate(s.enrolledAt)}`} href={s.href} srAction="ouvrir le dossier" />
            ))}
          </DialogRowList>
        )}
      </Dialog>
    </div>
  );
}
