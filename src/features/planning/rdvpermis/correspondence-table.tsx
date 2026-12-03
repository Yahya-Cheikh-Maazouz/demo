"use client";

import { useDeferredValue, useId, useState } from "react";
import Link from "next/link";
import { CircleCheck, CircleX, Search, TriangleAlert, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/components/ui/tone";
import { NephValue } from "@/features/profil/neph-value";
import type { NephCorrespondence, NephCorrespondenceState } from "@/lib/rdvpermis-types";
import { studentFileHref } from "./href";

const STATES: Record<NephCorrespondenceState, { label: string; tone: Tone; icon: LucideIcon; action: string }> = {
  prete: { label: "Correspondance prête", tone: "success", icon: CircleCheck, action: "Vérifier" },
  neph_manquant: { label: "NEPH manquant", tone: "danger", icon: CircleX, action: "Associer" },
  a_controler: { label: "À contrôler", tone: "warning", icon: TriangleAlert, action: "Associer" },
};

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

function StateBadge({ row }: { row: NephCorrespondence }) {
  const meta = STATES[row.state];
  return (
    <div className="space-y-1">
      <Badge tone={meta.tone} icon={meta.icon}>
        {meta.label}
      </Badge>
      {row.reason && <p className="text-xs text-ink-muted">{row.reason}</p>}
    </div>
  );
}

function ActionLink({ row }: { row: NephCorrespondence }) {
  const action = STATES[row.state].action;
  return (
    <Link
      href={studentFileHref(row.studentId)}
      aria-label={`${action} le NEPH de ${row.name} dans son dossier`}
      className="inline-flex h-11 items-center rounded-xl px-3 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft"
    >
      {action}
    </Link>
  );
}

function Neph({ neph }: { neph: string | null }) {
  return neph ? <NephValue neph={neph} /> : <span className="text-sm text-ink-subtle italic">Non renseigné</span>;
}

/**
 * « Élèves et numéros NEPH »: the state of each active student's NEPH before the first official
 * synchronisation, filtered by name, file number or NEPH. NEPH masked by default. A table from
 * `sm`, cards on a phone.
 */
export function CorrespondenceTable({ rows }: { rows: NephCorrespondence[] }) {
  const searchId = useId();
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const needle = fold(deferred.trim());
  const digits = deferred.replace(/\D/g, "");
  const shown = needle
    ? rows.filter(
        (r) => fold(r.name).includes(needle) || r.fileReference.includes(deferred.trim()) || (digits.length >= 3 && (r.neph ?? "").includes(digits)),
      )
    : rows;

  return (
    <div className="space-y-3">
      <div className="relative sm:max-w-xs">
        <label htmlFor={searchId} className="sr-only">
          Rechercher un élève par nom, dossier ou NEPH
        </label>
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
        <input
          id={searchId}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Nom, dossier ou NEPH"
          className="block h-11 w-full rounded-xl border border-line-strong bg-surface pr-3 pl-10 text-base text-ink placeholder:text-ink-subtle focus:border-brand focus:ring-4 focus:ring-brand/15 focus:outline-none sm:text-sm"
        />
      </div>
      <p role="status" className="sr-only">
        {shown.length} élève{shown.length > 1 ? "s" : ""} affiché{shown.length > 1 ? "s" : ""}
      </p>

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-muted">Aucun élève ne correspond à « {search} ».</p>
      ) : (
        <>
          <ul className="space-y-2 sm:hidden" aria-label="Élèves et numéros NEPH">
            {shown.map((row) => (
              <li key={row.studentId} className="rounded-2xl border border-line p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{row.name}</p>
                    <p className="text-xs text-ink-muted">
                      Dossier {row.fileReference} · Permis {row.permis}
                    </p>
                  </div>
                  <ActionLink row={row} />
                </div>
                <div className="mt-2 text-sm">
                  <Neph neph={row.neph} />
                </div>
                <div className="mt-2">
                  <StateBadge row={row} />
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-line sm:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Élèves et numéros NEPH</caption>
              <thead className="bg-subtle text-xs font-semibold tracking-wide text-ink-muted uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2.5">
                    Élève
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    NEPH
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Permis
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    État
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((row) => (
                  <tr key={row.studentId} className="align-top">
                    <th scope="row" className="px-3 py-2.5 font-normal">
                      <span className="block font-semibold text-ink">{row.name}</span>
                      <span className="block text-xs text-ink-muted">Dossier {row.fileReference}</span>
                    </th>
                    <td className="px-3 py-2.5">
                      <Neph neph={row.neph} />
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-ink">{row.permis}</td>
                    <td className="px-3 py-2.5">
                      <StateBadge row={row} />
                    </td>
                    <td className="px-1 py-0.5">
                      <ActionLink row={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
