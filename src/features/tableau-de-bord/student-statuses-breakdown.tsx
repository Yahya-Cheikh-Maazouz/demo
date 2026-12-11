"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import type { DashboardPipelineStatus, DashboardStudentStatuses } from "@/lib/types";
import { DialogFooter, DialogRow, DialogRowList } from "./dialog-rows";
import { plural } from "./links";

type Status = DashboardStudentStatuses["statuses"][number];

/**
 * One swatch color per status, from the planning's motif tokens where the status matches a motif
 * (code, conduite, examen); « prospect » gray (not a student yet). The legend always names them.
 */
const STATUS_SWATCH: Record<DashboardPipelineStatus, string> = {
  prospect: "bg-motif-indisponibilite",
  inscrit: "bg-motif-evaluation",
  code: "bg-motif-code",
  conduite: "bg-motif-conduite",
  examen_planifie: "bg-motif-examen",
};

const STATUS_HELP: Record<DashboardPipelineStatus, string> = {
  prospect: "Futurs élèves (devis, contrat à signer). La liste des prospects arrivera avec la nouvelle page Élèves.",
  inscrit: "Dossier ouvert, formation pas encore commencée (évaluation, devis ou contrat en cours).",
  code: "En formation au code ou code obtenu, sans leçon de conduite.",
  conduite: "Au moins une leçon de conduite effectuée ou prévue.",
  examen_planifie: "Un examen pratique est au planning.",
};

const students = (count: number) => plural(count, "élève", "élèves");

/**
 * The segmented bar (decorative: its parts are named by the legend) and the legend, whose
 * statuses with students open the list of them in a dialog.
 */
export function StudentStatusesBreakdown({ statuses, total }: { statuses: Status[]; total: number }) {
  const [openKey, setOpenKey] = useState<DashboardPipelineStatus | null>(null);
  const open = statuses.find((s) => s.key === openKey) ?? null;
  const drawn = statuses.filter((s) => s.count > 0);

  return (
    <div className="flex flex-1 flex-col px-3 pt-1.5 pb-2">
      <div aria-hidden className="flex h-2 gap-0.5">
        {total === 0 || drawn.length === 0 ? (
          <span className="h-full flex-1 rounded-full bg-subtle" />
        ) : (
          drawn.map((s) => (
            <span key={s.key} className={cn("h-full min-w-1 basis-0 rounded-full", STATUS_SWATCH[s.key])} style={{ flexGrow: s.count }} />
          ))
        )}
      </div>

      {/* The rows share the height the card is given by its row, instead of leaving it blank below. */}
      <ul className="mt-2 grid flex-1 gap-x-3 sm:grid-cols-2">
        {statuses.map((s) => {
          const content = (
            <>
              <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", STATUS_SWATCH[s.key])} />
              <span className="min-w-0 flex-1 text-sm text-ink">{s.label}</span>
              <span className="sr-only"> : </span>
              <span className="text-sm font-bold text-ink tabular-nums">{s.count}</span>
            </>
          );
          return (
            <li key={s.key}>
              {s.count > 0 ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setOpenKey(s.key)}
                  className="group -mx-2 flex min-h-7 w-[calc(100%+1rem)] items-center gap-1.5 rounded-xl px-2 text-left transition-colors hover:bg-subtle"
                >
                  {content}
                  <span className="sr-only"> {s.count > 1 ? "élèves" : "élève"}, voir la liste</span>
                  <ArrowRight className="size-3.5 shrink-0 text-ink-subtle transition-colors group-hover:text-ink" aria-hidden />
                </button>
              ) : (
                <div className="flex min-h-7 items-center gap-1.5 pr-6">
                  {content}
                  <span className="sr-only"> élève</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <Dialog
        open={open !== null}
        onClose={() => setOpenKey(null)}
        title={open ? `${open.label} · ${students(open.count)}` : ""}
        description={open ? STATUS_HELP[open.key] : undefined}
        footer={
          <DialogFooter onClose={() => setOpenKey(null)}>
            <ButtonLink href="/gestion/eleves">
              Liste des élèves
              <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
          </DialogFooter>
        }
      >
        {open && (
          <DialogRowList label={`Élèves au statut ${open.label}`} empty="Aucun élève à ce statut." count={open.students.length}>
            {open.students.map((s) => (
              <DialogRow key={s.id} title={s.name} detail={s.office} href={s.href} srAction="ouvrir le dossier" />
            ))}
          </DialogRowList>
        )}
      </Dialog>
    </div>
  );
}
