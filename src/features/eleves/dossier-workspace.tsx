"use client";

// « Dossier » of the student file: what is validated, the situation that decides the documents, the
// three sections (ANTS documents, training, contract and invoices), then the request to send, the
// ANTS identity and the activity. A refusal is written next to what was refused.

import Link from "next/link";
import { useActionState, useId, useOptimistic, useRef, useState, type ReactNode } from "react";
import {
  BookOpen, ChartNoAxesColumnIncreasing, ChevronDown, Download, Ellipsis, FileText, Flag, FolderClosed, ImageIcon, LockKeyhole, MapPin, Plus, TriangleAlert, UserRound, UsersRound,
  type LucideIcon,
} from "lucide-react";
import { inputStyles } from "@/components/ui/field";
import { INITIAL_CONTRACT_STATE } from "@/features/contrats/action-state";
import { createContractAction } from "@/features/contrats/actions";
import { studentEvaluationHref } from "@/features/evaluation/staff/meta";
import {
  activateLivretAction, antsStatusAction, birthDateAction, ephotoAction, pieceStatusAction, requirePieceAction, saveNephAction, situationAction, validateDossierAction,
} from "@/features/relances/actions";
import { compact } from "@/features/relances/compact";
import { CompactButton, ErrorNote, Tag, useRun } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { formatDateShort, formatTime } from "@/lib/format";
import {
  ANTS_STATUS_LABELS, antsStatuses, isAwaited, PIECE_STATE_LABELS, PIECE_STATUS_LABELS, pieceStateOf, PRIORITY_LABELS, studentFileHref,
  type AntsStatus, type DossierPiece, type DossierStep, type PieceClaim, type PiecePriority, type PieceState, type StudentDossier, type StudentSituation,
} from "@/lib/student-dossier";
import type { DocumentStatus } from "@/lib/types";
import { FileActions, FormerFiles } from "./file-actions";
import { NephCell } from "./list-controls";
import { PieceRequestPanel, type MailSetup } from "./piece-request-panel";
import type { HistoryEvent } from "./student-history";

const CARD = "rounded-xl border border-line bg-surface shadow-[0_6px_14px_-6px_rgb(20_50_45/0.24)]";
const BOX = "rounded-lg border border-line bg-[#f4f9f8] p-2.5";
const INPUT = cn(inputStyles, "h-[34px]! min-h-[34px] rounded-md px-2.5 text-[13px]! max-lg:h-11!");
const SELECT = cn(INPUT, "h-7! min-h-7 w-auto! min-w-[102px] py-0! pr-1!");
const STATUSES = Object.keys(PIECE_STATUS_LABELS) as DocumentStatus[];
const stamp = (iso: string) => `${formatDateShort(iso)} à ${formatTime(iso)}`;
const s = (n: number) => (n > 1 ? "s" : "");

type Rights = { edit: boolean; reveal: boolean; check: boolean };
type TagTone = "success" | "warning" | "danger" | "info" | "neutral";

/** « Saisir… »: the field shows on demand, « Annuler » forgets what was typed. */
function InlineField({ button, label, hint, inputMode, save }: { button: string; label: string; hint: string; inputMode?: "numeric"; save: (value: string) => ReturnType<typeof saveNephAction> }) {
  const id = useId();
  const [value, setValue] = useState<string | null>(null);
  const { pending, error, setError, run } = useRun();
  const close = () => { setValue(null); setError(null); };
  return (
    <>
      <CompactButton small aria-expanded={value !== null} onClick={() => (value === null ? setValue("") : close())}>{button}</CompactButton>
      {value !== null && (
        <form className="mt-2.5" noValidate onSubmit={(e) => { e.preventDefault(); run(() => save(value), close); }}>
          <label htmlFor={id} className="block text-[13px] text-ink">{label}</label>
          <input id={id} autoFocus autoComplete="off" inputMode={inputMode} maxLength={60} value={value} onChange={(e) => setValue(e.target.value)} aria-describedby={`${id}-aide`} className={cn(INPUT, "mt-1")} />
          <p id={`${id}-aide`} className="mt-1 text-xs text-ink-muted">{hint}</p>
          <ErrorNote>{error}</ErrorNote>
          <div className="mt-2 flex gap-2"><CompactButton type="submit" small tone="green" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</CompactButton><CompactButton small onClick={close}>Annuler</CompactButton></div>
        </form>
      )}
    </>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className={cn(CARD, "px-3.5 py-3")}><h2 id={id} className="text-base! leading-6 font-bold text-ink">{title}</h2>{children}</section>;
}

// ---------------------------------------------------------------------------
// Top: progress and situation

function Progress({ dossier: d, onClaimAll }: { dossier: StudentDossier; onClaimAll: (() => void) | null }) {
  const { all, pieces, training, money } = d.counts;
  const complete = all.done === all.total && pieces.undecided === 0;
  const state = complete ? "Dossier complet" : all.done === 0 ? "Dossier à initialiser (Priorité Haute)" : "Dossier à compléter";
  const list = `/gestion/eleves/${encodeURIComponent(d.studentId)}/liste-pieces`;
  return (
    <section aria-label="Avancement du dossier" className={cn(CARD, "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3.5 py-2")}>
      <p className="flex items-center gap-2 text-sm text-ink">
        <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", complete ? "bg-success" : all.done === 0 ? "bg-danger" : "bg-warning")} />
        <span title={`Pièces ${pieces.done}/${pieces.total} · Parcours ${training.done}/${training.total} · Contrats et facturation ${money.done}/${money.total}`}>
          <strong className="font-bold tabular-nums">{all.done} / {all.total} éléments validés</strong> — {state}
          {pieces.undecided > 0 && <span className="text-ink-muted"> · {pieces.undecided} pièce{s(pieces.undecided)} à déterminer</span>}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {onClaimAll && <CompactButton small tone="green" disabled={!d.pieces.some(isAwaited)} onClick={onClaimAll}><Plus className="size-3.5" aria-hidden />Réclamer tout (SMS / Email)</CompactButton>}
        <details className="relative [&_summary]:list-none" onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.open = false; }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
          <summary className={compact("white", true, "cursor-pointer")}><Download className="size-3.5" aria-hidden />Liste (PDF)</summary>
          <div className="absolute right-0 z-20 mt-1 w-52 rounded-lg border border-line-strong bg-surface p-1 text-[13px] shadow-lg max-sm:right-auto max-sm:left-0">
            <a href={list} download className="block rounded-md px-2.5 py-2 text-ink hover:bg-subtle">Toutes les pièces</a>
            <a href={`${list}?filtre=a-fournir`} download className="block rounded-md px-2.5 py-2 text-ink hover:bg-subtle">À fournir uniquement</a>
          </div>
        </details>
      </div>
    </section>
  );
}

const SITUATIONS: Array<[keyof StudentSituation, string]> = [["lodged", "Hébergé chez un tiers"], ["notFirstLicence", "Pas un 1er permis"], ["health", "Problème de santé / handicap déclaré"]];

function Situation({ dossier: d, canEdit }: { dossier: StudentDossier; canEdit: boolean }) {
  const { profile: p } = d;
  const { pending, error, setError, run } = useRun();
  const [situation, setSituation] = useOptimistic(d.situation);
  const [birthDate, setBirthDate] = useState<string | null>(null);
  const typed = birthDate ?? p.birthDate ?? "";
  const missing = "À renseigner";
  const facts: Array<[string, string]> = [
    ["Naissance", p.birthDate ? `${formatDateShort(p.birthDate)}${p.birthPlace ? ` à ${p.birthPlace}` : ""}` : missing], ["Formation", p.training], ["Domicile", p.address || missing], ["Contact", p.contact || missing],
  ];
  return (
    <section aria-label="Situation de l’élève" className="rounded-xl border border-brand/25 bg-success-soft/60 p-3">
      <form noValidate className="flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink" onSubmit={(e) => { e.preventDefault(); run(() => birthDateAction(d.studentId, typed), () => setBirthDate(null)); }}>
        <span className="flex flex-wrap items-center gap-1.5">
          <label className="flex items-center gap-1.5">Date de naissance
            <input type="date" value={typed} disabled={!canEdit || pending} onChange={(e) => { setBirthDate(e.target.value); setError(null); }} className={cn(INPUT, "h-[30px]! min-h-[30px] w-[120px]! px-1.5! text-xs!")} />
          </label>
          {typed !== (p.birthDate ?? "") && <><CompactButton small type="submit" tone="green" disabled={pending || !typed}>Enregistrer</CompactButton><CompactButton small onClick={() => { setBirthDate(null); setError(null); }}>Annuler</CompactButton></>}
        </span>
        <Tag tone={d.age === null ? "warning" : "success"}>{d.age === null ? "Âge à renseigner" : `Élève ${d.age < 18 ? "mineur" : "majeur"} · ${d.age} ans`}</Tag>
        {/* « Santé » is null for who may not read it: the box is not there at all. */}
        {SITUATIONS.filter(([key]) => key !== "health" || situation.health !== null).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 max-lg:min-h-10">
            <input type="checkbox" className="size-4 accent-brand" checked={situation[key] === true} disabled={!canEdit || pending} onChange={(e) => {
              const value = e.target.checked;
              run(() => { setSituation({ ...situation, [key]: value }); return situationAction(d.studentId, key, value); });
            }} />{label}
          </label>
        ))}
      </form>
      <ErrorNote>{error}</ErrorNote>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-0.5 text-[13px]">
        <h2 className="flex items-center gap-1.5 text-[13px]! font-bold text-brand"><UserRound className="size-3.5" aria-hidden />Repris de la fiche élève</h2>
        <p className="flex flex-wrap items-center gap-x-3 text-xs">
          <span className={cn("flex items-center gap-1 font-medium", d.portal ? "text-brand" : "text-warning")}><span aria-hidden className={cn("size-2 rounded-full border border-current", d.portal && "bg-current")} />{d.portal ? "Espace élève relié" : "Espace élève non relié"}</span>
          {canEdit && <Link href={`/gestion/eleves/${encodeURIComponent(d.studentId)}/modifier`} className="text-[13px] text-brand underline underline-offset-2">Modifier la fiche</Link>}
        </p>
      </div>
      <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-1.5 px-0.5">
        {facts.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-[11px] font-medium tracking-wide text-ink-muted uppercase">{label}</dt><dd className="text-[13px] font-semibold break-words text-ink">{value}</dd></div>)}
      </dl>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Sections and lines

const LINE = "grid items-center gap-x-2 gap-y-1.5 px-3 @md:grid-cols-[minmax(0,1fr)_auto] @2xl:grid-cols-[minmax(0,1fr)_98px_88px_192px]";
/** Priority and state: under the name, then two columns once there is room. */
const TAGS = "flex flex-wrap items-center gap-1 @max-2xl:pl-6.5 @2xl:contents";
const ACTIONS = "flex flex-wrap items-center gap-1 [&_a]:px-2! [&_button]:px-2! @max-md:pl-6.5 @md:col-start-2 @md:row-span-2 @md:row-start-1 @md:justify-end @2xl:col-start-4 @2xl:row-span-1";
const NOTHING = <span className="px-1 text-ink-subtle @max-md:hidden" aria-hidden>—</span>;

function Section({ title, badge, children }: { title: string; badge: string; children: ReactNode }) {
  return (
    <details open className="group/section @container rounded-xl border border-brand/60 bg-surface shadow-[0_6px_14px_-6px_rgb(20_50_45/0.24)]">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 rounded-xl px-3 py-2.5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/30">
        <ChevronDown className="size-4 shrink-0 -rotate-90 text-ink-muted transition-transform group-open/section:rotate-0" aria-hidden />
        <FolderClosed className="size-4 shrink-0 text-brand" aria-hidden />
        <h2 className="text-[13px]! font-bold tracking-wide text-brand uppercase">{title}</h2>
        <Tag tone="success" className="rounded-full! px-2!">{badge}</Tag>
      </summary>
      <div aria-hidden className={cn(LINE, "hidden border-t border-line bg-subtle/50 py-2 text-xs font-medium tracking-wide text-ink-muted uppercase @2xl:grid")}>
        <span>Pièce / Document</span><span>Priorité</span><span>Statut</span><span className="text-right">Actions</span>
      </div>
      <ul>{children}</ul>
    </details>
  );
}

const PRIORITY_TONES: Record<PiecePriority, TagTone> = { critique: "danger", haute: "warning", conditionnelle: "neutral" };

function LineTags({ priority, off, tone, status }: { priority: PiecePriority; off?: boolean; tone: TagTone; status: string }) {
  return (
    <div className={TAGS}>
      <span><span className="sr-only">Priorité : </span><Tag tone={off ? "neutral" : PRIORITY_TONES[priority]} className={cn("border-transparent!", off && "line-through opacity-60")}>{PRIORITY_LABELS[priority]}</Tag></span>
      <span><span className="sr-only">Statut : </span><Tag tone={tone} className="border-transparent!">{status}</Tag></span>
    </div>
  );
}

/** « Réclamée 2× · 23/12/2026 à 14:11 · SMS », with every request on hover, focus or touch. */
function ClaimFlag({ claims }: { claims: PieceClaim[] }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const last = claims.at(-1);
  if (!last) return null;
  return (
    <span className="relative mt-1 inline-block max-w-full" onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") setOpen(false); }}>
      <button
        type="button" aria-expanded={open} aria-describedby={open ? id : undefined}
        onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setOpen(true); }} onBlur={() => setOpen(false)} onClick={() => setOpen(true)} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
        className={cn("flex max-w-full items-center gap-1 rounded-md border px-1 py-px text-left text-[11px] leading-4 font-medium focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/30", claims.length >= 3 ? "border-danger/45 bg-danger-soft text-danger" : "border-warning/45 bg-warning-soft text-warning")}
      >
        <Flag className="size-3 shrink-0" aria-hidden /><span>Réclamée {claims.length}×{last.at && ` · ${stamp(last.at)}`}{last.channel && ` · ${last.channel}`}</span>
      </button>
      {open && (
        <span id={id} role="tooltip" className="absolute top-full left-3 z-20 mt-1 block w-max max-w-[min(20rem,80vw)] rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-xs text-ink shadow-lg">
          <span className="block font-semibold">Historique des réclamations :</span>
          {claims.map((c, i) => <span key={i} className="block">{i + 1}. {c.at ? [stamp(c.at), c.channel, c.grouped ? "demande groupée" : "cette pièce seule", c.by].filter(Boolean).join(" · ") : "Demande antérieure au suivi, date non connue"}</span>)}
        </span>
      )}
    </span>
  );
}

const PIECE_ICONS: Record<string, LucideIcon> = {
  "doc-identite": UserRound, "doc-ephoto": ImageIcon, "doc-domicile": MapPin, "doc-hebergement": MapPin, "doc-representant": UsersRound, "doc-jdc": Flag, "doc-medical": TriangleAlert, "doc-accord": UsersRound, "doc-hebergeant": UserRound,
};
const STATE_TONES: Record<PieceState, TagTone> = { a_reclamer: "danger", en_attente: "warning", a_controler: "info", validee: "success", a_corriger: "danger", non_requis: "neutral", a_determiner: "warning" };
const RESERVED = "Pièce réservée au gérant et au secrétariat habilités.";
const ORIGINS = { eleve: "Espace élève", bureau: "Agence" };

function pieceNote(p: DossierPiece): string {
  const parts = (...texts: Array<string | false | null>) => texts.filter(Boolean).join(" · ");
  if (p.need !== "requis") return p.detail;
  const reminder = p.remindAt && `Prochain rappel le ${formatDateShort(p.remindAt).slice(0, 5)}`;
  switch (p.status) {
    case "refuse": return parts(`Motif : ${p.rejectionReason ?? "à préciser"}`, reminder);
    case "en_verification": return parts(p.receivedAt ? `Reçue le ${stamp(p.receivedAt)}` : "Reçue", p.file && ORIGINS[p.file.origin]);
    case "valide": return p.checkedAt ? parts(`Validée le ${stamp(p.checkedAt)}`, p.checkedBy) : p.detail;
    default: return reminder || p.detail;
  }
}

function PieceRow({ studentId, piece: p, rights: { edit, check: canCheck }, onClaim }: { studentId: string; piece: DossierPiece; rights: Rights; onClaim: (() => void) | null }) {
  const id = useId();
  const [more, setMore] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const { pending, error, setError, run } = useRun();
  const set = (status: DocumentStatus, why = "", paper = false) => run(() => pieceStatusAction(studentId, p.id, status, why, paper), () => setReason(null));
  const state = pieceStateOf(p);
  const asked = p.need === "requis";
  const toCheck = state === "a_controler";
  const Icon = PIECE_ICONS[p.id] ?? FileText;
  const deposit = edit && asked && state !== "validee" && (
    <FileActions depositOnly studentId={studentId} documentId={p.id} label={p.label} current={p.file?.id ?? null} download={null} why={RESERVED} locked={p.sensitive && !canCheck ? RESERVED : null} />
  );
  const hasMore = (asked && canCheck) || p.formerFiles.length > 0;
  return (
    <li className="border-t border-line py-2">
      <div className={LINE}>
        <div className="flex min-w-0 items-start gap-2.5">
          <Icon className="mt-1 size-4 shrink-0 text-ink-muted" aria-hidden />
          <div className="min-w-0">
            <h3 className={cn("text-[13px]! leading-5 text-ink", asked ? "font-semibold" : "font-medium")}>{p.label}{p.sensitive && asked && <LockKeyhole className="ml-1 inline size-3 align-baseline text-ink-subtle" role="img" aria-label="Visible du gérant et du secrétariat uniquement" />}</h3>
            <p className="text-xs break-words text-ink-muted">
              {pieceNote(p)}
              {p.file && <> · <a href={studentFileHref(studentId, p.id, p.file.id)} download aria-label={`Télécharger : ${p.label} (${p.file.fileName})`} className="inline-block max-w-full truncate align-bottom text-brand underline underline-offset-2">{p.file.fileName}</a></>}
            </p>
            <ClaimFlag claims={p.claims} />
          </div>
        </div>
        <LineTags priority={p.priority} off={p.need === "non_requis"} tone={STATE_TONES[state]} status={PIECE_STATE_LABELS[state]} />
        <div className={ACTIONS}>
          {state === "a_determiner" && p.id === "doc-hebergement" && edit && <>
            <CompactButton small disabled={pending} aria-label={`Exiger : ${p.label}`} onClick={() => run(() => situationAction(studentId, "lodged", true))}>Exiger</CompactButton>
            <CompactButton small disabled={pending} aria-label={`Non concerné : ${p.label}`} onClick={() => run(() => situationAction(studentId, "lodged", false))}>Non concerné</CompactButton>
          </>}
          {isAwaited(p) && onClaim && <CompactButton small aria-label={`Réclamer : ${p.label}`} onClick={onClaim}>Réclamer</CompactButton>}
          {(isAwaited(p) || (toCheck && !canCheck)) && deposit}
          {toCheck && canCheck && <>
            <CompactButton small tone="green" disabled={pending} aria-label={`Valider : ${p.label}`} onClick={() => set("valide")}>Valider</CompactButton>
            <CompactButton small disabled={pending} aria-label={`À corriger : ${p.label}`} onClick={() => setReason("")}>À corriger</CompactButton>
          </>}
          {hasMore
            ? <CompactButton small aria-expanded={more} aria-controls={id} aria-label={`État et versions : ${p.label}`} title="État et versions" onClick={() => setMore(!more)}><Ellipsis className="size-4" aria-hidden /></CompactButton>
            : !asked && state !== "a_determiner" && NOTHING}
        </div>
      </div>
      {more && (
        <div id={id} className="mx-3 mt-2 rounded-lg border border-line bg-subtle/50 px-2.5 py-2">
          {canCheck && asked && (
            <div className="flex flex-wrap items-center gap-1.5">
              <CompactButton small disabled={pending || toCheck || p.status === "valide"} title="Copie papier remise à l’agence : aucun fichier n’est créé" aria-label={`Marquer reçue : ${p.label}`} onClick={() => set("en_verification", "", true)}>Marquer reçue</CompactButton>
              <select aria-label={`État : ${p.label}`} value={reason === null ? p.status : "refuse"} disabled={pending} className={SELECT} onChange={(e) => {
                const next = e.target.value as DocumentStatus;
                setError(null);
                if (next === "refuse" && p.status !== "refuse") setReason("");
                else if (next === p.status) setReason(null);
                else set(next);
              }}>
                {STATUSES.map((key) => <option key={key} value={key}>{PIECE_STATUS_LABELS[key]}</option>)}
              </select>
              {toCheck && deposit}
            </div>
          )}
          <FormerFiles studentId={studentId} documentId={p.id} files={p.formerFiles} title="Versions précédentes" />
        </div>
      )}
      {reason !== null && (
        <form className="mx-3 mt-2" noValidate onSubmit={(e) => { e.preventDefault(); set("refuse", reason); }}>
          <label className="block text-[13px] text-ink">Ce qui ne va pas <span className="text-ink-muted">(l’élève le verra)</span>
            <input autoFocus value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Photo floue, document expiré…" className={cn(INPUT, "mt-1 max-w-none!")} />
          </label>
          <div className="mt-2 flex gap-2"><CompactButton type="submit" small tone="green" disabled={pending}>Demander la correction</CompactButton><CompactButton small onClick={() => { setReason(null); setError(null); }}>Annuler</CompactButton></div>
        </form>
      )}
      {error && <div className="mx-3"><ErrorNote>{error}</ErrorNote></div>}
    </li>
  );
}

const STEP_ICONS: Record<DossierStep["id"], LucideIcon> = { evaluation: ChartNoAxesColumnIncreasing, livret: BookOpen, devis: FileText, contrat: FileText, acompte: FileText };

function StepRow({ studentId, step: x }: { studentId: string; step: DossierStep }) {
  const [note, setNote] = useState<string | null>(null);
  const { pending, error, run } = useRun();
  const [contract, createContract, creating] = useActionState(createContractAction, INITIAL_CONTRACT_STATE);
  const Icon = STEP_ICONS[x.id];
  const problem = error ?? (contract.status === "error" ? contract.message : null);
  return (
    <li className="border-t border-line py-2">
      <div className={LINE}>
        <div className="flex min-w-0 items-start gap-2.5">
          <Icon className="mt-1 size-4 shrink-0 text-ink-muted" aria-hidden />
          <div className="min-w-0"><h3 className="text-[13px]! leading-5 font-semibold text-ink">{x.label}</h3><p className="text-xs break-words text-ink-muted">{x.detail}</p></div>
        </div>
        <LineTags priority={x.priority} tone={x.tone} status={x.status} />
        <div className={ACTIONS}>
          {x.actions.map((a) => {
            const name = `${a.label} : ${x.label}`;
            if ("href" in a) return <Link key={a.label} href={a.href} aria-label={name} className={compact("white", true)}>{a.label}</Link>;
            if ("blocked" in a) return <CompactButton key={a.label} small aria-disabled title={a.blocked} aria-label={`${name}. ${a.blocked}`} className="opacity-50" onClick={() => setNote(a.blocked)}>{a.label}</CompactButton>;
            if (a.action === "livret") return <CompactButton key={a.label} small disabled={pending} aria-label={name} onClick={() => run(() => activateLivretAction(studentId))}>{a.label}</CompactButton>;
            return <form key={a.label} action={createContract}><input type="hidden" name="studentId" value={studentId} /><CompactButton small type="submit" disabled={creating} aria-label={name}>{creating ? "Création…" : a.label}</CompactButton></form>;
          })}
          {x.actions.length === 0 && NOTHING}
        </div>
      </div>
      <p role="status" className={cn("mx-3 text-xs text-ink-muted", note ? "mt-1.5" : "sr-only")}>{note}</p>
      {problem && <div className="mx-3"><ErrorNote>{problem}</ErrorNote></div>}
    </li>
  );
}

/** « Exiger »: the two documents nobody asks for by default. */
function ExtraPieces({ dossier: d }: { dossier: StudentDossier }) {
  const { pending, error, run } = useRun();
  const possible = d.conditional.filter((c) => c.applies !== false);
  if (possible.length === 0) return null;
  return (
    <li className="border-t border-line px-3 py-2">
      <details>
        <summary className="cursor-pointer text-[13px] font-medium text-brand">Autres pièces à exiger ({possible.length})</summary>
        <ul className="divide-y divide-line">
          {possible.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-1.5">
              <span className="min-w-0"><span className="block text-[13px] font-semibold text-ink">{c.label}</span><span className="block text-xs text-ink-muted">{c.hint}{c.applies === null && " · âge à renseigner"}</span></span>
              <CompactButton small disabled={pending || c.applies === null} aria-label={`Exiger : ${c.label}`} onClick={() => run(() => requirePieceAction(d.studentId, c.id))}>Exiger</CompactButton>
            </li>
          ))}
        </ul>
        <ErrorNote>{error}</ErrorNote>
      </details>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Right column

function Identity({ dossier: d, name, rights }: { dossier: StudentDossier; name: string; rights: Rights }) {
  const { pending, error, run } = useRun();
  return (
    <Column title="Identité & certification ANTS">
      <div id="neph" className={cn(BOX, "mt-2 scroll-mt-60 target:border-brand target:ring-3 target:ring-brand/20")}>
        <h3 className="text-[15px] font-bold text-ink">Numéro NEPH</h3>
        <div className="my-1 text-sm font-semibold text-ink">{d.nephMasked ? <NephCell studentId={d.studentId} name={name} masked={d.nephMasked} canReveal={rights.reveal} /> : "À renseigner"}</div>
        {rights.edit && <InlineField button={d.nephMasked ? "Corriger le NEPH" : "Saisir le NEPH"} label="Numéro NEPH" hint="12 chiffres." inputMode="numeric" save={(value) => saveNephAction(d.studentId, value)} />}
        <label className="mt-2 block text-[13px] text-ink">Statut du dossier ANTS
          <select value={d.status} disabled={!rights.edit || pending || d.nephMasked !== null} onChange={(e) => { const next = e.target.value as AntsStatus; run(() => antsStatusAction(d.studentId, next)); }} className={cn(INPUT, "mt-1")}>
            {antsStatuses.map((key) => <option key={key} value={key}>{ANTS_STATUS_LABELS[key]}</option>)}
          </select>
        </label>
        {d.nephMasked !== null && <p className="mt-1 text-xs text-ink-muted">Le NEPH attribué valide le dossier ANTS.</p>}
        <ErrorNote>{error}</ErrorNote>
        <a href="https://permisdeconduire.ants.gouv.fr/" target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-[13px] text-brand underline underline-offset-2">Ouvrir France Titres <span aria-hidden>↗</span><span className="sr-only">(nouvel onglet)</span></a>
      </div>
      <div className={cn(BOX, "mt-2")}>
        <h3 className="text-[15px] font-bold text-ink">E-photo ANTS</h3>
        <p className="my-1 text-sm font-semibold break-all text-ink">{d.ephotoCode ?? "Code à renseigner"}</p>
        {rights.edit && <InlineField button={d.ephotoCode ? "Modifier le code" : "Saisir le code"} label="Code photo-signature" hint="Lettres et chiffres imprimés sur la planche." save={(value) => ephotoAction(d.studentId, value)} />}
      </div>
      <dl className="mt-2.5 space-y-1.5 text-[13px]">
        <div><dt className="inline font-semibold text-ink">Conduite : </dt><dd className="inline text-ink-muted"><Tag tone={d.driving.allowed ? "success" : "warning"}>{d.driving.allowed ? "Autorisée" : "À autoriser"}</Tag> <Link href={studentEvaluationHref(d.studentId)} className="hover:text-brand hover:underline">{d.driving.reason}</Link></dd></div>
        <div><dt className="inline font-semibold text-ink">Examen : </dt><dd className="inline text-ink-muted"><Tag tone={d.examBlockers.length ? "danger" : "success"}>{d.examBlockers.length ? "Réservation bloquée" : "Réservable"}</Tag> {d.examBlockers.join(", ")}</dd></div>
      </dl>
    </Column>
  );
}

function Activity({ dossier: d, events, canCheck }: { dossier: StudentDossier; events: HistoryEvent[]; canCheck: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <Column title="Activité du dossier">
      {events.length === 0 ? <p className="mt-1.5 text-[13px] text-ink-muted">Aucune activité enregistrée.</p> : (
        <>
          <ol className="mt-1 divide-y divide-line">
            {events.slice(0, 6).map((e) => <li key={e.id} className="py-1.5 text-xs"><p className="text-ink-muted">{stamp(e.at)}</p><p className="text-[13px] font-semibold text-ink">{e.title}</p><p className="text-ink-muted">{[e.status, e.detail].filter(Boolean).join(" · ")}</p></li>)}
          </ol>
          <Link href={`/gestion/eleves/${d.studentId}?onglet=historique`} className="mt-1 inline-block text-[13px] font-semibold text-brand hover:underline">Tout l’historique</Link>
        </>
      )}
      <div className="mt-2.5 space-y-2 border-t border-line pt-2.5">
        <a href={`/gestion/eleves/${d.studentId}/dossier-ants`} download className={compact("white", false, "h-auto! w-full px-2! whitespace-normal!")}><Download className="size-4 shrink-0" aria-hidden />Télécharger le récapitulatif</a>
        {canCheck && (d.validated
          ? <p className="text-[13px] text-ink-muted">Dossier validé le {formatDateShort(d.validated.at)} par {d.validated.by}.</p>
          : <CompactButton tone="outline" className="w-full" disabled={pending} onClick={() => run(() => validateDossierAction(d.studentId))}>Valider le dossier</CompactButton>)}
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Column>
  );
}

export function DossierWorkspace({ dossier: d, name, events, mail, rights }: {
  dossier: StudentDossier;
  name: string;
  events: HistoryEvent[];
  /** Null: the reader may not write to the students. */
  mail: MailSetup | null;
  rights: Rights;
}) {
  const [target, setTarget] = useState<string | null>(null);
  const message = useRef<HTMLTextAreaElement>(null);
  const claim = (id: string | null) => {
    setTarget(id);
    document.getElementById("demande-pieces")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    message.current?.focus({ preventScroll: true });
  };
  const { pieces, training, money } = d.counts;
  const canClaim = rights.edit && mail !== null;
  return (
    <div className="@container">
      <div className="space-y-2.5">
        <Progress dossier={d} onClaimAll={canClaim ? () => claim(null) : null} />
        <Situation dossier={d} canEdit={rights.edit} />
        <div className="grid items-start gap-2.5 @[46rem]:grid-cols-[minmax(0,1fr)_236px] @[56rem]:grid-cols-[minmax(0,1fr)_252px]">
          <div className="min-w-0 space-y-2.5">
            <Section title="Pièces obligatoires ANTS" badge={`${pieces.done} / ${pieces.total} validé${s(pieces.done)} · ${pieces.notRequired} non requise${s(pieces.notRequired)}${pieces.undecided ? ` · ${pieces.undecided} à déterminer` : ""}`}>
              {d.pieces.map((p) => <PieceRow key={p.id} studentId={d.studentId} piece={p} rights={rights} onClaim={canClaim ? () => claim(p.id) : null} />)}
              {rights.edit && <ExtraPieces dossier={d} />}
            </Section>
            <Section title="Pédagogie & parcours" badge={`${training.done} / ${training.total} validé · livret conditionnel`}>{d.training.map((x) => <StepRow key={x.id} studentId={d.studentId} step={x} />)}</Section>
            <Section title="Contrats & facturation" badge={`${money.done} / ${money.total} validé${s(money.done)}`}>{d.money.map((x) => <StepRow key={x.id} studentId={d.studentId} step={x} />)}</Section>
          </div>
          <div className="min-w-0 space-y-2.5">
            {canClaim && <PieceRequestPanel dossier={d} target={target} onAll={() => setTarget(null)} mail={mail} field={message} className={cn(CARD, "scroll-mt-60 px-3.5 py-3")} />}
            <Identity dossier={d} name={name} rights={rights} />
            <Activity dossier={d} events={events} canCheck={rights.check} />
          </div>
        </div>
      </div>
    </div>
  );
}
