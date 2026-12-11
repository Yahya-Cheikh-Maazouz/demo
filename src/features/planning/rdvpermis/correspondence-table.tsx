"use client";

import { useDeferredValue, useId, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { CircleCheck, CircleX, LayoutGrid, Search, Table2, TriangleAlert, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/components/ui/tone";
import { NephValue } from "@/features/profil/neph-value";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";
import type { NephCorrespondence, NephCorrespondenceState } from "@/lib/rdvpermis-types";
import { studentFileHref } from "./href";

const STATES: Record<NephCorrespondenceState, { label: string; tone: Tone; icon: LucideIcon; action: string }> = {
  prete: { label: "Correspondance prête", tone: "success", icon: CircleCheck, action: "Vérifier" },
  neph_manquant: { label: "NEPH manquant", tone: "danger", icon: CircleX, action: "Associer" },
  a_controler: { label: "À contrôler", tone: "warning", icon: TriangleAlert, action: "Associer" },
};

const EASE_OUT = "ease-[cubic-bezier(0.23,1,0.32,1)]";

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

function StateBadge({ row }: { row: NephCorrespondence }) {
  const meta = STATES[row.state];
  return (
    <div className="space-y-0.5">
      <Badge tone={meta.tone} icon={meta.icon}>
        {meta.label}
      </Badge>
      {row.reason && <p className="text-xs leading-tight text-ink-muted">{row.reason}</p>}
    </div>
  );
}

function ActionLink({ row }: { row: NephCorrespondence }) {
  const action = STATES[row.state].action;
  return (
    <Link
      href={studentFileHref(row.studentId)}
      aria-label={`${action} le NEPH de ${row.name} dans son dossier`}
      className="inline-flex h-11 items-center rounded-lg px-3 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft lg:h-9"
    >
      {action}
    </Link>
  );
}

function Neph({ neph }: { neph: string | null }) {
  return neph ? <NephValue neph={neph} /> : <span className="text-sm text-ink-subtle italic">Non renseigné</span>;
}

/** One student per row (name and file, NEPH, state, action), the columns lined up from `sm`. */
function Rows({ rows, label }: { rows: NephCorrespondence[]; label: string }) {
  return (
    <ul aria-label={label} className="space-y-1.5">
      {rows.map((row) => (
        <li
          key={row.studentId}
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-line px-3 py-2 sm:grid sm:grid-cols-[minmax(0,1fr)_12rem_10.5rem_auto]"
        >
          <div className="min-w-0 basis-full leading-tight">
            <p className="text-sm font-semibold text-ink">{row.name}</p>
            <p className="text-xs text-ink-muted">
              Dossier {row.fileReference} · Permis {row.permis}
            </p>
          </div>
          <div className="text-sm">
            <Neph neph={row.neph} />
          </div>
          <StateBadge row={row} />
          <div className="ml-auto sm:ml-0">
            <ActionLink row={row} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Ready correspondences as a cloud of students: nothing to do, one click opens the file to check it. */
function ReadyCloud({ rows, labelledBy }: { rows: NephCorrespondence[]; labelledBy: string }) {
  return (
    <ul aria-labelledby={labelledBy} className="flex flex-wrap gap-1.5">
      {rows.map((row, index) => {
        const [first = "", ...rest] = row.name.split(" ");
        const neph = row.neph ? `NEPH se terminant par ${row.neph.slice(-2)}` : "NEPH non renseigné";
        return (
          <li
            key={row.studentId}
            style={{ "--i": index } as CSSProperties}
            className={cn(
              "transition-[opacity,translate] delay-[calc(var(--i)*20ms)] duration-300 starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none",
              EASE_OUT,
            )}
          >
            <Link
              href={studentFileHref(row.studentId)}
              title={`${neph} · dossier ${row.fileReference} · permis ${row.permis}`}
              aria-label={`${row.name}, correspondance prête, ${neph}, dossier ${row.fileReference} : vérifier dans son dossier`}
              className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line bg-surface pr-2.5 pl-1 text-xs font-medium text-ink transition-[background-color,border-color,scale] duration-150 ease-out hover:border-success/40 hover:bg-subtle active:scale-[0.97] motion-reduce:active:scale-100 lg:h-7"
            >
              <span aria-hidden className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-[10px] font-bold text-success">
                {initials(first, rest.join(" "))}
              </span>
              {row.name}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * « Élèves et numéros NEPH »: the state of each active student's NEPH before the first official
 * synchronisation. The students to process come first, one per row; the ready ones fold into a
 * cloud under a progress bar, so the tab fits one screen, and « Tableau complet » lists them as
 * rows. The search (name, file number or NEPH) lists every match as a row. NEPH masked by default.
 */
export function CorrespondenceTable({ rows, heading }: { rows: NephCorrespondence[]; heading: ReactNode }) {
  const searchId = useId();
  const readyId = useId();
  const [search, setSearch] = useState("");
  const [fullTable, setFullTable] = useState(false);
  const deferred = useDeferredValue(search);
  const needle = fold(deferred.trim());
  const digits = deferred.replace(/\D/g, "");
  const found = needle
    ? rows.filter(
        (r) => fold(r.name).includes(needle) || r.fileReference.includes(deferred.trim()) || (digits.length >= 3 && (r.neph ?? "").includes(digits)),
      )
    : null;
  const ready = rows.filter((r) => r.state === "prete");
  const toProcess = rows.filter((r) => r.state !== "prete");

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">{heading}</div>
        <div className="relative w-full sm:w-72">
          <label htmlFor={searchId} className="sr-only">
            Rechercher un élève par nom, dossier ou NEPH
          </label>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input
            id={searchId}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Nom, dossier ou NEPH"
            className="block h-11 w-full rounded-lg border border-line-strong bg-surface pr-3 pl-9 text-base text-ink placeholder:text-ink-subtle focus:border-brand focus:ring-4 focus:ring-brand/15 focus:outline-none sm:text-sm lg:h-9"
          />
        </div>
      </div>
      <p role="status" className="sr-only">
        {found && `${found.length} élève${found.length > 1 ? "s" : ""} trouvé${found.length > 1 ? "s" : ""}`}
      </p>

      {found ? (
        found.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line-strong px-4 py-4 text-center text-sm text-ink-muted">Aucun élève ne correspond à « {search} ».</p>
        ) : (
          <Rows rows={found} label="Élèves trouvés" />
        )
      ) : (
        <>
          <div className="space-y-1.5">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
              À traiter
              <span
                className={cn(
                  "rounded-full px-1.5 leading-5 font-bold tabular-nums",
                  toProcess.length > 0 ? "bg-warning-soft text-warning" : "bg-success-soft text-success",
                )}
              >
                {toProcess.length}
              </span>
            </h4>
            {toProcess.length === 0 ? (
              <p className="text-sm text-ink-muted">Aucun NEPH à traiter : toutes les correspondances sont prêtes.</p>
            ) : (
              <Rows rows={toProcess} label="Élèves à traiter" />
            )}
          </div>

          {ready.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-3">
                <h4 id={readyId} className="shrink-0 text-xs font-semibold text-ink-muted">
                  Prêtes
                </h4>
                <span aria-hidden className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-subtle">
                  <span
                    style={{ "--p": ready.length / rows.length } as CSSProperties}
                    className={cn(
                      "block h-full origin-left scale-x-[var(--p)] rounded-full bg-success transition-[scale] duration-700 starting:scale-x-0 motion-reduce:transition-none",
                      EASE_OUT,
                    )}
                  />
                </span>
                <span className="shrink-0 text-xs font-semibold text-ink tabular-nums">
                  {ready.length} / {rows.length}
                </span>
                <button
                  type="button"
                  onClick={() => setFullTable((full) => !full)}
                  className="-my-2 inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-brand transition-colors hover:bg-brand-soft lg:-my-1 lg:h-7"
                >
                  {fullTable ? <LayoutGrid className="size-3.5" aria-hidden /> : <Table2 className="size-3.5" aria-hidden />}
                  {fullTable ? "Vue compacte" : "Tableau complet"}
                </button>
              </div>
              {fullTable ? <Rows rows={ready} label="Correspondances prêtes" /> : <ReadyCloud rows={ready} labelledBy={readyId} />}
            </div>
          )}
        </>
      )}
    </div>
  );
}
