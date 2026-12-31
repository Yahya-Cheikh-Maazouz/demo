// The exam convocation slip (« Bordereau de convocation des candidats », épreuve pratique), laid out
// like the official form: 3 A4 copies (Préfecture, Direction Départementale Interministérielle,
// école de conduite) per group of 15 candidates. The establishment box comes from Réglages →
// Identité of the school; the result columns stay blank (filled in by the examiner). Server-safe.

import type { ReactNode } from "react";
import { PrintStyle } from "@/components/ui/print-style";
import { cn } from "@/lib/cn";
import { formatDate, formatDateShort, formatTime } from "@/lib/format";
import type { RdvPermisSlip, RdvPermisSlipCandidate } from "@/lib/rdvpermis-types";

const ROWS = 15;

const COPIES = [
  "Exemplaire 1 : Préfecture",
  "Exemplaire 2 : Direction Départementale Interministérielle",
  "Exemplaire 3 : école de conduite",
] as const;

/**
 * Paper rules, only while a slip page is displayed: A4 portrait, the shell of the gestion space
 * (side bar, top bar, tab bar, banners) hidden, one copy per page. The dev overlay never prints.
 */
const BORDEREAU_PRINT_CSS = `@media print{
@page{size:A4 portrait;margin:10mm}
body:has([data-bordereau-page]){background:none}
body:has([data-bordereau-page]) :is(aside,header,nav):not([data-bordereau-page] *){display:none!important}
body:has([data-bordereau-page]) main{max-width:none!important;padding:0!important;margin:0!important}
body:has([data-bordereau-page]) main>:not([data-bordereau-page]):not(:has([data-bordereau-page])){display:none!important}
body:has([data-bordereau-page]) nextjs-portal{display:none!important}
[data-bordereau-sheet]{break-after:page;break-inside:avoid}
[data-bordereau-sheet]:last-of-type{break-after:auto}
}`;

/** Frame of the print page: width and paper rules. */
export function BordereauPage({ children }: { children: ReactNode }) {
  return (
    <div data-bordereau-page className="w-full print:mx-auto print:max-w-[210mm]">
      <PrintStyle css={BORDEREAU_PRINT_CSS} />
      {children}
    </div>
  );
}

const line = "border border-ink-muted";
const labelCell = cn(line, "bg-subtle px-1.5 py-1 text-center text-[0.82em] font-bold leading-tight text-ink");
const valueCell = cn(line, "px-1.5 py-1 text-center align-middle");

function SchoolBox({ school }: { school: RdvPermisSlip["school"] }) {
  return (
    <div className="space-y-0.5 text-center text-[0.86em] leading-snug">
      <p className="font-extrabold uppercase">{school.legalName || "Raison sociale à renseigner"}</p>
      {school.addressLines.map((l) => (
        <p key={l}>{l}</p>
      ))}
      <p className="font-semibold">SIRET : {school.siret || "à renseigner"}</p>
      {school.vatNumber && <p>TVA : {school.vatNumber}</p>}
      {(school.phone || school.email) && <p className="text-[0.92em]">{[school.phone && `Tél. ${school.phone}`, school.email].filter(Boolean).join(" · ")}</p>}
    </div>
  );
}

function CandidateRow({ index, candidate }: { index: number; candidate: RdvPermisSlipCandidate | undefined }) {
  const cell = cn(line, "px-1.5 align-middle");
  return (
    <tr className="h-[2.45em] print:h-[7.4mm]">
      <th scope="row" className={cn(cell, "text-center font-semibold text-ink-muted")}>
        {index}
      </th>
      <td className={cn(cell, "font-semibold tracking-wide tabular-nums")}>{candidate?.neph ?? ""}</td>
      <td className={cell}>
        {candidate && (
          <>
            <span className="font-bold">{candidate.birthName}</span> {candidate.firstName}
          </>
        )}
      </td>
      <td className={cn(cell, "text-center tabular-nums")}>{candidate ? formatDateShort(candidate.birthDate) : ""}</td>
      <td className={cell}>{candidate?.birthPlace ?? ""}</td>
      <td className={cell} />
      <td className={cell} />
      <td className={cn(cell, "text-center font-bold")}>{candidate?.filiere ?? ""}</td>
      <td className={cell} />
    </tr>
  );
}

function UnitsBox({ label }: { label: string }) {
  return (
    <div className="flex min-h-[3.4em] flex-col justify-between px-1.5 py-1">
      <p className="font-bold">{label} :</p>
      <p aria-hidden className="mb-1 border-b border-dotted border-ink-muted" />
    </div>
  );
}

function Sheet({ slip, candidates, firstIndex, copy, copyIndex, part }: {
  slip: RdvPermisSlip;
  candidates: RdvPermisSlipCandidate[];
  firstIndex: number;
  copy: (typeof COPIES)[number];
  copyIndex: number;
  /** « Feuille 2 / 2 » when there are more than 15 candidates. */
  part: string | null;
}) {
  const titleId = `bordereau-${copyIndex + 1}-${firstIndex}`;
  return (
    <article
      data-bordereau-sheet
      aria-labelledby={titleId}
      className={cn(
        "relative overflow-x-auto rounded-2xl border border-line bg-surface p-4 text-[11px] leading-normal text-ink shadow-card [print-color-adjust:exact] sm:p-5 sm:text-[12px]",
        "print:overflow-visible print:rounded-none print:border-0 print:p-0 print:text-[9pt] print:shadow-none",
      )}
    >
      <div className="min-w-[44rem] print:min-w-0">
        <header className="text-center">
          <h2 id={titleId} className="text-[1.3em] font-extrabold tracking-tight uppercase underline underline-offset-2">
            Épreuve pratique de l&apos;examen du permis de conduire
            <span className="sr-only"> · {copy}</span>
          </h2>
          <p className="mt-1 text-[1.12em] font-bold uppercase">Bordereau de convocation des candidats</p>
        </header>

        <table className="mt-4 w-full table-fixed border-collapse">
          <colgroup>
            <col className="w-[30%]" />
            <col className="w-[30%]" />
            <col className="w-[40%]" />
          </colgroup>
          <tbody>
            <tr>
              <th scope="col" className={labelCell}>
                Préfecture <span className="font-semibold">(du centre d&apos;examen)</span>
              </th>
              <th scope="col" className={labelCell}>
                Centre d&apos;examen
              </th>
              <th scope="col" className={labelCell}>
                N° d&apos;agrément et cachet de l&apos;établissement
              </th>
            </tr>
            <tr className="h-[2.6em]">
              <td className={valueCell}>{slip.prefecture}</td>
              <td className={valueCell}>{slip.centreName}</td>
              <td className={cn(valueCell, "text-[1.35em] font-extrabold tracking-wide")}>{slip.school.approvalNumber}</td>
            </tr>
            <tr>
              <th scope="col" className={labelCell}>
                Groupe de permis
              </th>
              <th scope="col" className={labelCell}>
                Date et Heure de convocation
              </th>
              <td rowSpan={4} className={cn(line, "px-2 py-2 align-middle")}>
                <SchoolBox school={slip.school} />
              </td>
            </tr>
            <tr className="h-[2.6em]">
              <td className={cn(valueCell, "text-[1.5em] font-extrabold")}>{slip.permis}</td>
              <td className={cn(valueCell, "font-semibold")}>
                {slip.convocation && (
                  <time dateTime={slip.convocation}>
                    {formatDate(slip.convocation)} à {formatTime(slip.convocation)}
                  </time>
                )}
              </td>
            </tr>
            <tr>
              <th scope="col" className={labelCell}>
                N° de convocation et Clef
              </th>
              <th scope="col" className={labelCell}>
                Nb d&apos;unités attribuées
              </th>
            </tr>
            <tr className="h-[2.6em]">
              <td className={valueCell} />
              <td className={cn(valueCell, "text-[1.2em] font-bold")}>{slip.units}</td>
            </tr>
          </tbody>
        </table>

        <h3 className="mt-3 text-center text-[1.12em] font-extrabold uppercase">
          Liste des candidats{part && <span className="ml-2 text-[0.85em] font-semibold normal-case">({part})</span>}
        </h3>
        <table className="mt-1 w-full table-fixed border-collapse">
          <colgroup>
            <col className="w-[4%]" />
            <col className="w-[17%]" />
            <col className="w-[23%]" />
            <col className="w-[10%]" />
            <col className="w-[18%]" />
            <col className="w-[7%]" />
            <col className="w-[5%]" />
            <col className="w-[7%]" />
            <col className="w-[9%]" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className={labelCell}>
                <span className="sr-only">Ligne</span>
              </th>
              <th scope="col" className={labelCell}>
                NEPH
              </th>
              <th scope="col" className={labelCell}>
                NOM de naissance et prénom
              </th>
              <th scope="col" className={labelCell}>
                Date de naissance
              </th>
              <th scope="col" className={labelCell}>
                Lieu de naissance
              </th>
              <th scope="col" className={labelCell}>
                Indice*
              </th>
              <th scope="col" className={labelCell}>
                HC**
              </th>
              <th scope="col" className={labelCell}>
                Filière***
              </th>
              <th scope="col" className={labelCell}>
                Résultat
              </th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: ROWS }, (_, i) => (
              <CandidateRow key={i} index={firstIndex + i} candidate={candidates[i]} />
            ))}
          </tbody>
        </table>

        <div className={cn(line, "grid grid-cols-[26%_38%_36%] border-t-0")}>
          <div className="divide-y divide-ink-muted border-r border-ink-muted">
            <UnitsBox label="Unités annulées" />
            <UnitsBox label="Unités non-honorées" />
            <UnitsBox label="Unités absentes" />
          </div>
          <div className="space-y-1.5 border-r border-ink-muted px-2 py-1.5 text-[0.86em] leading-snug">
            <p>* ajouter P/P pour les candidats présentés en première épreuve circulation des catégories moto et groupe lourd.</p>
            <p>** mettre une croix pour les candidats se présentant à une épreuve hors circulation.</p>
            <p>
              *** indiquer CA pour les candidats ayant suivi une formation en AAC et CS pour les candidats ayant effectué une période de
              conduite supervisée.
            </p>
          </div>
          <div className="px-2 py-1.5">
            <p className="font-bold">Nom de l&apos;expert :</p>
            <div aria-hidden className="mt-3 space-y-4">
              <p className="border-b border-dotted border-ink-muted" />
              <p className="border-b border-dotted border-ink-muted" />
              <p className="border-b border-dotted border-ink-muted" />
            </div>
          </div>
        </div>

        <p className="mt-2 text-right text-[1em] font-semibold italic">{copy}</p>
      </div>
    </article>
  );
}

/** Every page of the slip: 3 copies of each group of 15 candidates (one group at least). */
export function BordereauDocument({ slip }: { slip: RdvPermisSlip }) {
  const groups: RdvPermisSlipCandidate[][] = [];
  for (let i = 0; i < Math.max(slip.candidates.length, 1); i += ROWS) groups.push(slip.candidates.slice(i, i + ROWS));
  return (
    <div className="space-y-8 print:space-y-0">
      {groups.flatMap((group, g) =>
        COPIES.map((copy, c) => (
          <Sheet
            key={`${g}-${c}`}
            slip={slip}
            candidates={group}
            firstIndex={g * ROWS + 1}
            copy={copy}
            copyIndex={c}
            part={groups.length > 1 ? `feuille ${g + 1} sur ${groups.length}` : null}
          />
        )),
      )}
    </div>
  );
}

/** Same size as one copy, while the slip loads. */
export function BordereauDocumentSkeleton() {
  return <div aria-hidden className="h-[60rem] animate-pulse rounded-2xl bg-line/70" />;
}
