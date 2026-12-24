// The training contract as a document (C11): the same content, in the same order, as the model
// « Contrat d'enseignement de la conduite V1 » — legal header, title and track, the Établissement /
// Référence / Statut / Validité table, the school's identity lines, Articles 1 to 6, the special
// conditions, the signatures (2 or 3 columns, « Lu et approuvé », server timestamps), the
// certification block (reference, SHA-256, device), then the avenants. Everything comes already
// worded from the view-model (@/lib/contract-document): this component only lays it out.
//
// Server-safe and shared by the gestion, élève and parent spaces. On screen a paper-like card,
// readable at 390 px (tables become cards); on paper (A4) the frame goes and the tables come back.
// Text sizes are in `em` so the whole document scales down for print from one font size.

import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { Ban, CalendarClock, CircleCheck, Clock, FilePen, Lock, ShieldAlert, ShieldCheck, TriangleAlert, Undo2, type LucideIcon } from "lucide-react";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import {
  TO_COMPLETE,
  type ContractDocumentModel,
  type DocumentCertification,
  type DocumentInstalmentRow,
  type DocumentLineRow,
  type DocumentRow,
  type DocumentSignatureColumn,
  type DocumentTotalRow,
} from "@/lib/contract-document";
import { BilanDocument } from "@/features/evaluation/bilan-document";
import { CONTRACT_STATUS_LABELS } from "@/lib/contract-rules";
import { initials } from "@/lib/format";
import type { ContractRubric, ContractStatus } from "@/lib/types";
import { SignatureDrawing } from "../signature/signature-drawing";
import { amendmentAnchor } from "./meta";

// ---------------------------------------------------------------------------
// Shared styles

/** Small capitals of the table headings (« ÉTABLISSEMENT », « CODE »…). */
const caps = "text-[0.76em] font-bold tracking-[0.08em] uppercase print:text-[0.8em]";
/** Label cells: the brand's soft tint, like the model's light green. */
const labelCell = "bg-brand-soft text-ink print:bg-[#e1f1eb] print:text-[#142c25]";
/** Grid whose 1px gaps draw the cell borders (gap on a `bg-line` grid). */
const ruledGrid = "grid gap-px overflow-hidden rounded-xl border border-line bg-line print:rounded-none print:border-[#8bb9a8] print:bg-[#8bb9a8]";
const cellPad = "px-3 py-2 print:px-[0.4rem] print:py-[0.35rem]";

/** Where each rubric is completed; given only to those who can edit the draft. */
export type DocumentLinks = Partial<Record<ContractRubric["id"], string>>;

/** A text of the model, its « À compléter » highlighted and leading to the field. */
function Filled({ text, href }: { text: string; href?: string }) {
  const parts = text.split(TO_COMPLETE);
  const mark = "rounded bg-warning-soft px-1 font-semibold text-warning";
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 &&
        (href ? (
          <Link href={href} className={cn(mark, "underline underline-offset-2")}>
            {TO_COMPLETE}
          </Link>
        ) : (
          <mark className={mark}>{TO_COMPLETE}</mark>
        ))}
      {part}
    </Fragment>
  ));
}

function Lines({ lines, emphasisFirst = false, href }: { lines: string[]; emphasisFirst?: boolean; href?: string }) {
  return (
    <>
      {lines.map((line, i) => (
        <span key={i} className={cn("block", emphasisFirst && i === 0 && "font-bold")}>
          <Filled text={line} href={href} />
        </span>
      ))}
    </>
  );
}

/** « Article 1 — … »: a dark band, as the model's article titles. */
function ArticleTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="mt-8 rounded-lg bg-sidebar px-3.5 py-2 text-[0.82em] leading-snug font-bold tracking-[0.06em] text-white uppercase break-after-avoid print:mt-2.5 print:rounded-none print:bg-[#174f3f] print:px-2 print:py-[0.28rem] print:text-[0.9em] print:text-white"
    >
      {children}
    </h2>
  );
}

function SubTitle({ id, children, uppercase = true }: { id?: string; children: ReactNode; uppercase?: boolean }) {
  return (
    <h3 id={id} className={cn("mt-4 text-[0.82em] font-bold tracking-[0.04em] text-ink break-after-avoid print:mt-1.5", uppercase && "uppercase")}>
      {children}
    </h3>
  );
}

/** Two-column label / value table (Article 1), two pairs per row from `sm` and on paper. */
function RowsTable({ rows, label, links }: { rows: DocumentRow[]; label: string; links?: DocumentLinks }) {
  const odd = rows.length % 2 === 1;
  return (
    <dl aria-label={label} className={cn(ruledGrid, "mt-2 sm:grid-cols-2 print:mt-1 print:grid-cols-2")}>
      {rows.map((row, i) => (
        <div
          key={`${row.label}-${i}`}
          className={cn(
            "grid grid-cols-[minmax(6.5rem,34%)_minmax(0,1fr)] bg-surface",
            odd && i === rows.length - 1 && "sm:col-span-2 sm:grid-cols-[minmax(6.5rem,17%)_minmax(0,1fr)] print:col-span-2 print:grid-cols-[17%_minmax(0,1fr)]",
          )}
        >
          <dt className={cn(cellPad, labelCell, "font-semibold")}>{row.label}</dt>
          <dd className={cn(cellPad, "min-w-0 wrap-break-word", row.emphasis && "font-bold")}>
            <Lines lines={row.lines.length > 0 ? row.lines : ["—"]} href={row.rubric && links?.[row.rubric]} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

// ---------------------------------------------------------------------------
// Article 3: lines and totals

function LinesTable({ rows, caption }: { rows: DocumentLineRow[]; caption: string }) {
  return (
    <>
      {/* Phone: one card per line. The table takes over from `sm`, and always on paper. */}
      <ul aria-label={caption} className="mt-3 space-y-2 sm:hidden print:hidden">
        {rows.map((row) => (
          <li key={row.code} className="rounded-xl border border-line p-3">
            <p className="text-[0.8em] font-semibold text-ink-subtle">{row.code}</p>
            <div className="mt-0.5 flex items-start justify-between gap-3">
              <p className="min-w-0 font-semibold">{row.label}</p>
              <p className="shrink-0 font-bold tabular-nums">
                <span className="sr-only">Total TTC : </span>
                {row.totalTtc}
              </p>
            </div>
            <p className="mt-1 text-[0.9em] text-ink-muted tabular-nums">
              {row.quantity} × {row.unitPriceHt} HT · TVA {row.vatRate}
            </p>
          </li>
        ))}
      </ul>
      <div className="mt-3 hidden overflow-hidden rounded-xl border border-line sm:block print:mt-1 print:block print:rounded-none print:border-[#8bb9a8]">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className={cn(labelCell, caps)}>
              <th scope="col" className={cn(cellPad, "w-[11%]")}>
                Code
              </th>
              <th scope="col" className={cellPad}>
                Désignation des prestations
              </th>
              <th scope="col" className={cn(cellPad, "w-[13%]")}>
                Qté
              </th>
              <th scope="col" className={cn(cellPad, "w-[13%] text-right")}>
                Prix unit. HT
              </th>
              <th scope="col" className={cn(cellPad, "w-[8%] text-right")}>
                TVA
              </th>
              <th scope="col" className={cn(cellPad, "w-[14%] text-right")}>
                Total TTC
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line print:divide-[#8bb9a8]">
            {rows.map((row) => (
              <tr key={row.code} className="break-inside-avoid align-top">
                <td className={cn(cellPad, "whitespace-nowrap text-ink-muted")}>{row.code}</td>
                <th scope="row" className={cn(cellPad, "font-semibold")}>
                  {row.label}
                </th>
                <td className={cn(cellPad, "tabular-nums")}>{row.quantity}</td>
                <td className={cn(cellPad, "text-right whitespace-nowrap tabular-nums")}>{row.unitPriceHt}</td>
                <td className={cn(cellPad, "text-right whitespace-nowrap tabular-nums")}>{row.vatRate}</td>
                <td className={cn(cellPad, "text-right font-bold whitespace-nowrap tabular-nums")}>{row.totalTtc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function TotalsTable({ totals, label }: { totals: DocumentTotalRow[]; label: string }) {
  if (totals.length === 0) return null;
  return (
    <dl aria-label={label} className="mt-3 ml-auto w-full max-w-sm overflow-hidden rounded-xl border border-line break-inside-avoid sm:w-80 print:mt-1 print:w-[42%] print:rounded-none print:border-[#8bb9a8]">
      {totals.map((row) => (
        <div
          key={row.label}
          className={cn("flex items-baseline justify-between gap-4 border-b border-line last:border-b-0", cellPad, row.emphasis && cn(labelCell, "font-extrabold"))}
        >
          <dt className={cn(row.emphasis ? "uppercase" : "font-semibold text-ink-muted")}>{row.label}</dt>
          <dd className="font-bold whitespace-nowrap tabular-nums">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** « Tarifs unitaires hors forfait : … » with its label in bold, as in the model. */
function UnitPrices({ text }: { text: string }) {
  if (!text) return null;
  const at = text.indexOf(" : ");
  return (
    <p className="mt-3 print:mt-1">
      {at > 0 ? (
        <>
          <strong className="font-bold">{text.slice(0, at)} :</strong>
          {text.slice(at + 2)}
        </>
      ) : (
        text
      )}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Article 4: schedule

const INSTALMENT_META: Record<DocumentInstalmentRow["statusKind"], { icon: LucideIcon; className: string }> = {
  payee: { icon: CircleCheck, className: "text-success" },
  programmee: { icon: CalendarClock, className: "text-info" },
  en_retard: { icon: TriangleAlert, className: "text-danger" },
  remplacee: { icon: Undo2, className: "text-ink-muted" },
  prevue: { icon: Clock, className: "text-ink-muted" },
};

function InstalmentStatus({ row }: { row: DocumentInstalmentRow }) {
  const meta = INSTALMENT_META[row.statusKind];
  const Icon = meta.icon;
  return (
    <span className={cn("inline-flex items-center gap-1.5 font-bold uppercase", meta.className)}>
      <Icon className="size-[1.05em] shrink-0" aria-hidden />
      {row.status}
    </span>
  );
}

function InstalmentsTable({ rows, caption, href }: { rows: DocumentInstalmentRow[]; caption: string; href?: string }) {
  if (rows.length === 0) {
    return (
      <p className="mt-3 rounded-xl border border-dashed border-line-strong px-3 py-3 text-ink-muted">
        <Filled text={`Échéancier : ${TO_COMPLETE}`} href={href} />
      </p>
    );
  }
  return (
    <>
      <ul aria-label={caption} className="mt-3 space-y-2 sm:hidden print:hidden">
        {rows.map((row) => (
          <li key={row.instalment} className="rounded-xl border border-line p-3">
            <div className="flex items-start justify-between gap-3">
              <p className="font-bold tabular-nums">
                <span className="sr-only">Échéance </span>
                {row.instalment}
              </p>
              <p className="shrink-0 font-bold tabular-nums">{row.amount}</p>
            </div>
            <p className="mt-1 text-[0.9em]">
              <InstalmentStatus row={row} />
            </p>
            <p className="mt-1 text-[0.9em] text-ink-muted">
              <Lines lines={row.lines} />
            </p>
          </li>
        ))}
      </ul>
      <div className="mt-3 hidden overflow-hidden rounded-xl border border-line sm:block print:mt-1 print:block print:rounded-none print:border-[#8bb9a8]">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className={cn(labelCell, caps)}>
              <th scope="col" className={cn(cellPad, "w-[13%]")}>
                Échéance
              </th>
              <th scope="col" className={cn(cellPad, "w-[22%]")}>
                Statut
              </th>
              <th scope="col" className={cn(cellPad, "w-[20%]")}>
                Montant
              </th>
              <th scope="col" className={cellPad}>
                Date / mode
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line print:divide-[#8bb9a8]">
            {rows.map((row) => (
              <tr key={row.instalment} className="break-inside-avoid align-top">
                <th scope="row" className={cn(cellPad, "font-bold tabular-nums")}>
                  {row.instalment}
                </th>
                <td className={cn(cellPad, "text-[0.92em]")}>
                  <InstalmentStatus row={row} />
                </td>
                <td className={cn(cellPad, "font-bold whitespace-nowrap tabular-nums")}>{row.amount}</td>
                <td className={cn(cellPad, "text-[0.92em]")}>
                  <Lines lines={row.lines} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Signatures and certification

function SignatureColumns({ columns, label }: { columns: DocumentSignatureColumn[]; label: string }) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(ruledGrid, "mt-3 break-inside-avoid print:mt-1", columns.length >= 3 ? "sm:grid-cols-3 print:grid-cols-3" : "sm:grid-cols-2 print:grid-cols-2")}
    >
      {columns.map((column) => (
        <section key={column.heading} aria-label={column.heading} className="flex min-w-0 flex-col bg-surface">
          <h3 className={cn(cellPad, labelCell, caps)}>{column.heading}</h3>
          <div className="flex flex-1 flex-col px-3 py-3 print:px-2 print:py-1.5">
            <p className="font-bold wrap-break-word">{column.name || "À renseigner"}</p>
            <p className="text-[0.88em] text-ink-muted">
              <Lines lines={column.lines} />
            </p>
            {column.mention && <p className="mt-1.5 text-[0.88em]">{column.mention}</p>}
            <div className="mt-2 flex min-h-[5.5em] flex-1 items-center print:mt-1 print:min-h-[3em]">
              {column.drawing ? (
                <SignatureDrawing drawing={column.drawing} label={`Signature de ${column.name}`} className="max-h-[6.5em] w-auto max-w-full" />
              ) : (
                <p className="flex min-h-[5.5em] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong px-2 text-center text-[0.85em] font-semibold text-ink-subtle print:min-h-[3em]">
                  <Clock className="size-[1.1em] shrink-0" aria-hidden />
                  En attente de signature
                </p>
              )}
            </div>
            {column.signedAt && <p className="mt-2 text-[0.82em] text-ink-muted">{column.signedAt}</p>}
          </div>
        </section>
      ))}
    </div>
  );
}

function Certification({ certification, reference, id }: { certification: DocumentCertification | null; reference: string; id: string }) {
  if (!certification) {
    return (
      <section aria-labelledby={id} className="mt-4 rounded-xl border border-dashed border-line-strong px-3 py-3 break-inside-avoid print:mt-2 print:rounded-none print:border-[#8bb9a8]">
        <h3 id={id} className={cn(caps, "text-ink-muted")}>
          Certification numérique et scellement d&apos;intégrité — {reference}
        </h3>
        <p className="mt-1 text-[0.9em] text-ink-muted">
          Le document sera scellé à la dernière signature : empreinte SHA-256 de son contenu et des signatures, date de scellement et appareil.
        </p>
      </section>
    );
  }
  const Verified = certification.verified ? ShieldCheck : ShieldAlert;
  return (
    <section aria-labelledby={id} className="mt-4 overflow-hidden rounded-xl border border-brand/40 break-inside-avoid print:mt-2 print:rounded-none print:border-[#8bb9a8]">
      <h3 id={id} className={cn(cellPad, labelCell, caps)}>
        {certification.title}
      </h3>
      <div className={cn(cellPad, "border-b border-line print:border-[#8bb9a8]")}>
        <p className="font-bold">Empreinte SHA-256 :</p>
        <p className="font-mono text-[0.88em] leading-relaxed break-all">{certification.sha256}</p>
      </div>
      <div className={cn(cellPad, "space-y-0.5 text-[0.88em] text-ink-muted")}>
        <p>{certification.device}</p>
        <p>{certification.sealedAt}</p>
        <p className={cn("flex items-start gap-1.5 font-semibold", certification.verified ? "text-success" : "text-danger")}>
          <Verified className="mt-[0.15em] size-[1.1em] shrink-0" aria-hidden />
          {certification.verification}
        </p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Status and watermark

const STATUS_ICONS: Record<ContractStatus, LucideIcon> = { brouillon: FilePen, a_signer: FilePen, signe_verrouille: Lock, annule: Ban };

function statusIconOf(label: string): LucideIcon {
  const entry = (Object.entries(CONTRACT_STATUS_LABELS) as Array<[ContractStatus, string]>).find(([, l]) => l === label);
  return entry ? STATUS_ICONS[entry[0]] : FilePen;
}

/**
 * « BROUILLON » across the document until it is signed and verrouillé. On paper it is fixed, so
 * it is printed on every page. Decorative: the status is written in the summary table.
 */
function Watermark({ text }: { text: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-around overflow-hidden select-none print:fixed">
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className={cn(
            "rotate-[-28deg] text-[clamp(3.5rem,15vw,8.5rem)] leading-none font-extrabold tracking-[0.18em] whitespace-nowrap text-ink/6 uppercase",
            i > 0 && "print:hidden",
            i > 1 && "max-sm:hidden",
          )}
        >
          {text}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Document

/** « Auto-école Dupont » → its first two words, for the logo square of the annex. */
function schoolWords(name: string): [string, string] {
  const [first = "", second = ""] = name.split(/\s+/);
  return [first, second];
}

export function ContractDocument({ model, status, links, className }: { model: ContractDocumentModel; status: ContractStatus; links?: DocumentLinks; className?: string }) {
  const watermark = status === "annule" ? CONTRACT_STATUS_LABELS.annule : model.watermark;
  const StatusIcon = STATUS_ICONS[status];
  const { summary } = model;
  const legalName = summary.establishment[0] ?? "";
  // Beside a form, the page already has its title.
  const Title = links ? "h2" : "h1";
  const [firstLine, ...otherLines] = model.schoolLines;

  return (
    <div className={cn("space-y-6", className)}>
    <article
      data-print-scope="contract"
      aria-labelledby="contrat-titre"
      className={cn(
        "relative overflow-hidden rounded-3xl border border-line bg-surface px-4 py-6 text-[14px] leading-normal text-ink shadow-card [print-color-adjust:exact] sm:px-8 sm:py-9 sm:text-[15px] lg:px-10",
        "print:overflow-visible print:rounded-none print:border-0 print:p-0 print:text-[10px] print:leading-[1.32] print:shadow-none",
      )}
    >
      {watermark && <Watermark text={watermark} />}

      <header className="text-center">
        <p className="text-[0.74em] font-semibold tracking-widest text-ink-muted uppercase">{model.legalHeader}</p>
        {model.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- served by the school's own route, any size
          <img src={model.logoUrl} alt={`Logo de ${legalName}`} className="mx-auto mt-4 h-12 w-auto max-w-40 object-contain print:mt-2 print:h-10" />
        )}
        <Title id="contrat-titre" className="mt-3 text-[1.75em] leading-tight font-extrabold tracking-tight text-balance uppercase sm:text-[1.95em] print:mt-2 print:text-[1.7em]">
          {model.title}
        </Title>
        <p className="mt-1.5 font-bold text-balance text-ink-muted print:mt-1">{model.subtitle}</p>
      </header>

      <dl
        aria-label="Établissement, référence, statut et validité du contrat"
        className={cn(ruledGrid, "mt-6 grid-cols-2 sm:grid-cols-[1.6fr_1fr_1.15fr_1fr] print:mt-2.5 print:grid-cols-[1.6fr_1fr_1.15fr_1fr]")}
      >
        <div className="col-span-2 bg-surface sm:col-span-1 print:col-span-1">
          <dt className={cn(cellPad, labelCell, caps)}>Établissement</dt>
          <dd className={cellPad}>
            <Lines lines={summary.establishment} />
          </dd>
        </div>
        <div className="bg-surface">
          <dt className={cn(cellPad, labelCell, caps)}>Référence</dt>
          <dd className={cn(cellPad, "font-semibold whitespace-nowrap tabular-nums")}>{summary.reference}</dd>
        </div>
        <div className="bg-surface">
          <dt className={cn(cellPad, labelCell, caps)}>Statut</dt>
          <dd className={cn(cellPad, "flex items-start gap-1.5 font-bold uppercase")}>
            <StatusIcon className="mt-[0.2em] size-[1em] shrink-0" aria-hidden />
            {summary.status}
          </dd>
        </div>
        <div className="col-span-2 bg-surface sm:col-span-1 print:col-span-1">
          <dt className={cn(cellPad, labelCell, caps)}>Validité</dt>
          <dd className={cellPad}>
            <Lines lines={summary.validity} href={links?.evaluation} />
          </dd>
        </div>
      </dl>

      <div className="mt-4 space-y-1 text-[0.9em] text-ink-muted print:mt-1.5 print:space-y-0">
        {firstLine && (
          <p>
            {legalName && firstLine.startsWith(legalName) ? (
              <>
                <strong className="font-bold text-ink uppercase">{legalName}</strong>
                <Filled text={firstLine.slice(legalName.length)} href={links?.auto_ecole} />
              </>
            ) : (
              <Filled text={firstLine} href={links?.auto_ecole} />
            )}
          </p>
        )}
        {otherLines.map((line) => (
          <p key={line}>
            <Filled text={line} href={links?.auto_ecole} />
          </p>
        ))}
      </div>

      <section aria-labelledby="contrat-article-1">
        <ArticleTitle id="contrat-article-1">{model.article1.title}</ArticleTitle>
        <SubTitle>{model.article1.school.title}</SubTitle>
        <RowsTable rows={model.article1.school.rows} label={model.article1.school.title} links={links} />
        <SubTitle>{model.article1.candidate.title}</SubTitle>
        <RowsTable rows={model.article1.candidate.rows} label={model.article1.candidate.title} links={links} />
      </section>

      <section aria-labelledby="contrat-article-2">
        <ArticleTitle id="contrat-article-2">{model.article2.title}</ArticleTitle>
        <p className="mt-3 print:mt-1.5">{model.article2.paragraph}</p>
        <div
          className={cn(
            ruledGrid,
            "mt-3 break-inside-avoid print:mt-1",
            model.article2.boxes.length >= 3 ? "sm:grid-cols-3 print:grid-cols-3" : "sm:grid-cols-2 print:grid-cols-2",
          )}
        >
          {model.article2.boxes.map((box) => (
            <section key={box.title} aria-label={box.title} className="bg-surface">
              <h3 className={cn(cellPad, labelCell, caps)}>{box.title}</h3>
              <p className={cellPad}>
                <Lines lines={box.lines} emphasisFirst href={box.rubric && links?.[box.rubric]} />
              </p>
            </section>
          ))}
        </div>
        <p className="mt-3 print:mt-1.5">{model.article2.forecast}</p>
      </section>

      <section aria-labelledby="contrat-article-3">
        <ArticleTitle id="contrat-article-3">{model.article3.title}</ArticleTitle>
        {model.article3.rows.length > 0 ? (
          <LinesTable rows={model.article3.rows} caption="Prestations incluses" />
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-line-strong px-3 py-3 text-ink-muted">
            <Filled text={`Formule : ${TO_COMPLETE}`} href={links?.formule} />
          </p>
        )}
        <UnitPrices text={model.article3.unitPrices} />
        <TotalsTable totals={model.article3.totals} label="Décompte financier" />
      </section>

      <section aria-labelledby="contrat-article-4" className="print:break-before-page">
        <ArticleTitle id="contrat-article-4">{model.article4.title}</ArticleTitle>
        <InstalmentsTable rows={model.article4.rows} caption="Échéancier de paiement" href={links?.echeancier} />
        <p className="mt-2 text-[0.85em] text-ink-muted print:mt-1">{model.article4.note}</p>
      </section>

      <section aria-labelledby="contrat-article-5">
        <ArticleTitle id="contrat-article-5">{model.article5.title}</ArticleTitle>
          <SubTitle uppercase={false}>{model.article5.cancellation.title}</SubTitle>
        <p className="mt-1 print:mt-0.5">{model.article5.cancellation.text}</p>
          <SubTitle uppercase={false}>{model.article5.validity.title}</SubTitle>
        <p className="mt-1 print:mt-0.5">
          <Filled text={model.article5.validity.text} href={links?.controle} />
        </p>
      </section>

      <section aria-labelledby="contrat-article-6">
        <ArticleTitle id="contrat-article-6">{model.article6.title}</ArticleTitle>
        <p className="mt-3 print:mt-1">{model.article6.text}</p>
      </section>

      {model.specialConditions && (
        <section aria-labelledby="contrat-conditions">
          <ArticleTitle id="contrat-conditions">{model.specialConditions.title}</ArticleTitle>
          <p className="mt-3 whitespace-pre-line">{model.specialConditions.text}</p>
        </section>
      )}

      <section aria-labelledby="contrat-signatures">
        <ArticleTitle id="contrat-signatures">{model.signatures.title}</ArticleTitle>
        <SignatureColumns columns={model.signatures.columns} label="Signatures du contrat" />
        <Certification certification={model.certification} reference={summary.reference} id="contrat-certification" />
      </section>
      </article>

      {model.annex && (
        <section aria-label="Annexe : fiche d'évaluation de départ" data-print-scope="contract" className="print:break-before-page">
          <BilanDocument bilan={model.annex.sheet} schoolName={model.annex.schoolName} initials={initials(...schoolWords(model.annex.schoolName))} />
        </section>
      )}

      {model.amendments.map((amendment) => {
        const anchor = amendmentAnchor(amendment.reference);
        const AmendmentIcon = statusIconOf(amendment.status);
        return (
          <article
            key={amendment.reference}
            data-print-scope="amendments"
            className="relative overflow-hidden rounded-3xl border border-line bg-surface px-4 py-6 text-[14px] leading-normal text-ink shadow-card [print-color-adjust:exact] sm:px-8 sm:py-9 sm:text-[15px] lg:px-10 print:overflow-visible print:rounded-none print:border-0 print:p-0 print:text-[10px] print:leading-[1.32] print:shadow-none"
          >
            <section
              id={anchor}
              aria-labelledby={`${anchor}-titre`}
              className="mt-12 scroll-mt-24 border-t-2 border-dashed border-line-strong pt-2 print:mt-0 print:border-0 print:pt-0"
            >
            <ArticleTitle id={`${anchor}-titre`}>{amendment.title}</ArticleTitle>
            <dl className={cn(ruledGrid, "mt-3 grid-cols-2 sm:grid-cols-[1fr_1.2fr_2.4fr] print:grid-cols-[1fr_1.2fr_2.4fr]")}>
              <div className="bg-surface">
                <dt className={cn(cellPad, labelCell, caps)}>Référence</dt>
                <dd className={cn(cellPad, "font-semibold tabular-nums")}>{amendment.reference}</dd>
              </div>
              <div className="bg-surface">
                <dt className={cn(cellPad, labelCell, caps)}>Statut</dt>
                <dd className={cn(cellPad, "flex items-start gap-1.5 font-bold uppercase")}>
                  <AmendmentIcon className="mt-[0.2em] size-[1em] shrink-0" aria-hidden />
                  {amendment.status}
                </dd>
              </div>
              <div className="col-span-2 bg-surface sm:col-span-1 print:col-span-1">
                <dt className={cn(cellPad, labelCell, caps)}>Objet</dt>
                <dd className={cellPad}>
                  {amendment.reason}
                  <span className="block text-[0.88em] text-ink-muted">Avenant au contrat {summary.reference}, dont les autres clauses restent inchangées.</span>
                </dd>
              </div>
            </dl>
            {amendment.rows.length > 0 && (
              <>
                <LinesTable rows={amendment.rows} caption={`Prestations de l'avenant ${amendment.reference}`} />
                <TotalsTable totals={amendment.totals} label={`Décompte de l'avenant ${amendment.reference}`} />
              </>
            )}
            {amendment.schedule.length > 0 && (
              <>
                <SubTitle>{amendment.scheduleTitle}</SubTitle>
                <InstalmentsTable rows={amendment.schedule} caption={`${amendment.scheduleTitle} — ${amendment.reference}`} />
              </>
            )}
            <SubTitle>Signatures</SubTitle>
            <SignatureColumns columns={amendment.signatures} label={`Signatures de l'avenant ${amendment.reference}`} />
            <Certification certification={amendment.certification} reference={amendment.reference} id={`${anchor}-certification`} />
            </section>
          </article>
        );
      })}
    </div>
  );
}

export function ContractDocumentSkeleton() {
  return (
    <div className="rounded-3xl border border-line bg-surface px-4 py-6 shadow-card sm:px-8 sm:py-9 lg:px-10">
      <LoadingLabel>Chargement du contrat…</LoadingLabel>
      <Skeleton className="mx-auto h-3 w-80 max-w-full" />
      <Skeleton className="mx-auto mt-4 h-9 w-md max-w-full" />
      <Skeleton className="mx-auto mt-2 h-5 w-96 max-w-full" />
      <Skeleton className="mt-7 h-20 w-full rounded-xl" />
      <div className="mt-4 space-y-1.5">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="mt-8">
          <Skeleton className="h-9 w-full rounded-lg" />
          <Skeleton className="mt-4 h-4 w-56" />
          <Skeleton className="mt-2 h-28 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}
