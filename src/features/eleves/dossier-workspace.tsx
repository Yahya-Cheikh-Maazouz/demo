"use client";

// « Dossier » of the student file: the ANTS steps, then identity, supporting documents and activity.
// Every change is saved at once; a refusal is written next to what was refused.

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { Download, FileText, LockKeyhole, Mail } from "lucide-react";
import { inputStyles } from "@/components/ui/field";
import { studentEvaluationHref } from "@/features/evaluation/staff/meta";
import { antsStatusAction, ephotoAction, pieceStatusAction, requirePieceAction, saveNephAction, validateDossierAction } from "@/features/relances/actions";
import { compact } from "@/features/relances/compact";
import { ReminderButton } from "@/features/relances/reminder-button";
import { CompactButton, ErrorNote, Tag, useRun } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import { ANTS_STATUS_LABELS, antsStatuses, PIECE_STATUS_LABELS, studentFileHref, type AntsStatus, type DossierPiece, type StudentDossier } from "@/lib/student-dossier";
import type { DocumentStatus } from "@/lib/types";
import { FileActions, FormerFiles } from "./file-actions";
import { NephCell } from "./list-controls";
import type { HistoryEvent } from "./student-history";

const CARD = "rounded-xl border border-line bg-surface shadow-[0_6px_14px_-6px_rgb(20_50_45/0.24)]";
const BOX = "rounded-lg border border-line bg-[#f4f9f8] p-2.5";
const INPUT = cn(inputStyles, "h-[34px]! min-h-[34px] rounded-md px-2.5 text-[13px]! max-lg:h-11!");
const SELECT = cn(INPUT, "h-7! min-h-7 w-auto! min-w-[102px] py-0! pr-1!");
const TONES: Record<DocumentStatus, "warning" | "info" | "success" | "danger"> = { manquant: "warning", en_verification: "info", valide: "success", refuse: "danger" };
const STATUSES = Object.keys(PIECE_STATUS_LABELS) as DocumentStatus[];
const stamp = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

type Rights = { edit: boolean; reveal: boolean; check: boolean };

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

function AntsSteps({ status }: { status: AntsStatus }) {
  const current = antsStatuses.indexOf(status);
  return (
    <ol aria-label="Étapes du dossier ANTS" className={cn(CARD, "grid gap-3 px-3.5 py-2.5 sm:grid-cols-4")}>
      {antsStatuses.map((key, i) => (
        <li key={key} aria-current={i === current ? "step" : undefined} className="flex items-center gap-2">
          <span className={cn("flex size-[22px] shrink-0 items-center justify-center rounded-full text-xs font-semibold", i === current ? "bg-brand text-on-brand" : "bg-brand-soft text-ink-muted")}>{i + 1}</span>
          <span className={cn("text-[13px] leading-[1.4] font-semibold", i === current ? "text-brand" : "text-ink-muted")}>{ANTS_STATUS_LABELS[key]}</span>
        </li>
      ))}
    </ol>
  );
}

function Column({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className={cn(CARD, "px-[17px] py-3.5", className)}><h2 id={id} className="text-base! leading-6 font-bold text-ink">{title}</h2>{children}</section>;
}

function Identity({ dossier: d, name, rights }: { dossier: StudentDossier; name: string; rights: Rights }) {
  const { pending, error, run } = useRun();
  return (
    <Column title="Identité et certification ANTS">
      <div id="neph" className={cn(BOX, "mt-3 scroll-mt-60 target:border-brand target:ring-3 target:ring-brand/20")}>
        <h3 className="text-[15px] font-bold text-ink">Numéro NEPH</h3>
        <div className="my-1 text-sm font-semibold text-ink">{d.nephMasked ? <NephCell studentId={d.studentId} name={name} masked={d.nephMasked} canReveal={rights.reveal} /> : "À renseigner"}</div>
        {rights.edit && <InlineField button={d.nephMasked ? "Corriger le NEPH" : "Saisir le NEPH"} label="Numéro NEPH" hint="12 chiffres." inputMode="numeric" save={(value) => saveNephAction(d.studentId, value)} />}
        <label className="mt-2 block text-[13px] text-ink">Changer le statut
          <select value={d.status} disabled={!rights.edit || pending || d.nephMasked !== null} onChange={(e) => { const next = e.target.value as AntsStatus; run(() => antsStatusAction(d.studentId, next)); }} className={cn(INPUT, "mt-1")}>
            {antsStatuses.map((key) => <option key={key} value={key}>{ANTS_STATUS_LABELS[key]}</option>)}
          </select>
        </label>
        {d.nephMasked !== null && <p className="mt-1 text-xs text-ink-muted">Le NEPH attribué valide le dossier ANTS.</p>}
        <ErrorNote>{error}</ErrorNote>
        <a href="https://permisdeconduire.ants.gouv.fr/" target="_blank" rel="noopener noreferrer" className="mt-2.5 inline-block text-[13px] text-brand underline underline-offset-2">Ouvrir France Titres <span aria-hidden>↗</span><span className="sr-only">(nouvel onglet)</span></a>
      </div>
      <div className={cn(BOX, "mt-2.5")}>
        <h3 className="text-[15px] font-bold text-ink">E-photo ANTS</h3>
        <p className="my-1 text-sm font-semibold break-all text-ink">{d.ephotoCode ?? "Code à renseigner"}</p>
        {rights.edit && <InlineField button={d.ephotoCode ? "Modifier le code" : "Saisir le code"} label="Code photo-signature" hint="Lettres et chiffres imprimés sur la planche." save={(value) => ephotoAction(d.studentId, value)} />}
      </div>
    </Column>
  );
}

const RESERVED = "Pièce d’identité : réservée au gérant et au secrétariat habilités.";
const ORIGINS = { eleve: "Espace élève", bureau: "Agence" };

function PieceRow({ studentId, piece: p, rights: { edit, check: canCheck } }: { studentId: string; piece: DossierPiece; rights: Rights }) {
  const [reason, setReason] = useState<string | null>(null);
  const { pending, error, setError, run } = useRun();
  const set = (status: DocumentStatus, why = "", paper = false) => run(() => pieceStatusAction(studentId, p.id, status, why, paper), () => setReason(null));
  const hidden = p.sensitive && !canCheck && !p.file;
  const received = p.status === "en_verification" || p.status === "valide";
  const trace = p.checkedAt ? `${PIECE_STATUS_LABELS[p.status]} le ${stamp(p.checkedAt)} · ${p.checkedBy}` : p.receivedAt ? `Déposée le ${stamp(p.receivedAt)}` : null;
  return (
    <li className="border-t border-line py-2.5">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="mr-1 flex size-7 items-center justify-center rounded-md bg-brand-soft text-brand"><FileText className="size-4" aria-hidden /></span>
        <h3 className="text-sm font-semibold text-ink">{p.label}</h3>
        <Tag tone={TONES[p.status]}>{PIECE_STATUS_LABELS[p.status]}</Tag>
        {p.sensitive && <LockKeyhole className="size-3.5 text-ink-subtle" role="img" aria-label="Visible du gérant et du secrétariat uniquement" />}
      </div>
      <p className="mt-1 text-xs break-words text-ink-muted">{[p.file ? `${p.file.fileName} (${ORIGINS[p.file.origin]})` : hidden ? "Fichier réservé" : "Aucun fichier", trace].filter(Boolean).join(" · ")}</p>
      {p.status === "refuse" && p.rejectionReason && <p className="mt-1 text-xs text-danger">Motif : {p.rejectionReason}</p>}
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {canCheck && <>
          <CompactButton small disabled={pending || received} title="Copie papier remise à l’agence : aucun fichier n’est créé" aria-label={`Marquer reçue : ${p.label}`} onClick={() => set("en_verification", "", true)}>Marquer reçue</CompactButton>
          <select aria-label={`État : ${p.label}`} value={reason === null ? p.status : "refuse"} disabled={pending} className={SELECT} onChange={(e) => {
            const next = e.target.value as DocumentStatus;
            setError(null);
            if (next === "refuse" && p.status !== "refuse") setReason("");
            else if (next === p.status) setReason(null);
            else set(next);
          }}>
            {STATUSES.map((key) => <option key={key} value={key}>{PIECE_STATUS_LABELS[key]}</option>)}
          </select>
        </>}
        <FileActions
          studentId={studentId} documentId={p.id} label={p.label} current={p.file?.id ?? null} why={hidden ? RESERVED : "Aucun fichier"}
          download={p.file && { href: studentFileHref(studentId, p.id, p.file.id), name: p.file.fileName }}
          locked={!edit ? undefined : hidden ? RESERVED : p.status === "valide" ? "Pièce contrôlée : passez-la « À remplacer » pour déposer une nouvelle version." : null}
        />
      </div>
      <FormerFiles studentId={studentId} documentId={p.id} files={p.formerFiles} title="Versions précédentes" />
      {reason !== null && (
        <form className="mt-2" noValidate onSubmit={(e) => { e.preventDefault(); set("refuse", reason); }}>
          <label className="block text-[13px] text-ink">Ce qui ne va pas <span className="text-ink-muted">(l’élève le verra)</span>
            <input autoFocus value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Photo floue, document expiré…" className={cn(INPUT, "mt-1 max-w-none!")} />
          </label>
          <div className="mt-2 flex gap-2"><CompactButton type="submit" small tone="green" disabled={pending}>Demander le remplacement</CompactButton><CompactButton small onClick={() => { setReason(null); setError(null); }}>Annuler</CompactButton></div>
        </form>
      )}
      <ErrorNote>{error}</ErrorNote>
    </li>
  );
}

function ConditionalPieces({ dossier: d, canEdit }: { dossier: StudentDossier; canEdit: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <details className="group border-t border-line pt-2.5">
      <summary className="cursor-pointer text-[13px] font-medium text-brand">Pièces selon la situation de l’élève</summary>
      {d.age === null && <p className="mt-2 rounded-md bg-warning-soft px-2.5 py-1.5 text-[13px] text-ink"><Link href={`/gestion/eleves/${d.studentId}/modifier`} className="font-semibold text-brand underline">Complétez la date de naissance</Link> : elle détermine les pièces à demander.</p>}
      <ErrorNote>{error}</ErrorNote>
      <ul className="mt-1 divide-y divide-line">
        {d.conditional.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0"><span className="block text-sm font-semibold text-ink">{c.label}</span><span className="block text-xs text-ink-muted">{c.hint}{c.applies === false && " · sans objet pour cet élève"}</span></span>
            {c.required ? <Tag tone="success">Exigée</Tag> : canEdit && <CompactButton small disabled={pending || c.applies === false || d.age === null} aria-label={`Exiger : ${c.label}`} onClick={() => run(() => requirePieceAction(d.studentId, c.id))}>Exiger</CompactButton>}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Activity({ dossier: d, events, canCheck }: { dossier: StudentDossier; events: HistoryEvent[]; canCheck: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <Column title="Activité et actions du dossier">
      <div className="mt-2.5 space-y-2 border-t border-line pt-2.5">
        <a href={`/gestion/eleves/${d.studentId}/dossier-ants`} download className={compact("white", false, "h-auto! w-full px-2! whitespace-normal!")}><Download className="size-4 shrink-0" aria-hidden />Télécharger le récapitulatif</a>
        {canCheck && (d.validated
          ? <p className="text-[13px] text-ink-muted">Dossier validé le {formatDate(d.validated.at)} par {d.validated.by}.</p>
          : <CompactButton tone="outline" className="w-full" disabled={pending} onClick={() => run(() => validateDossierAction(d.studentId))}>Valider le dossier</CompactButton>)}
        <ErrorNote>{error}</ErrorNote>
      </div>
      {events.length === 0 ? <p className="mt-2 text-[13px] text-ink-muted">Aucune activité enregistrée.</p> : (
        <>
          <ol className="mt-2 divide-y divide-line">
            {events.slice(0, 6).map((e) => <li key={e.id} className="py-1.5 text-[13px]"><p className="font-semibold text-ink">{e.title}{e.status && ` · ${e.status}`}</p><p className="text-xs text-ink-muted">{stamp(e.at)} · {e.detail}</p></li>)}
          </ol>
          <Link href={`/gestion/eleves/${d.studentId}?onglet=historique&filtre=dossier`} className="mt-1 inline-block text-[13px] font-semibold text-brand hover:underline">Tout l’historique du dossier</Link>
        </>
      )}
    </Column>
  );
}

export function DossierWorkspace({ dossier: d, name, events, prepared, rights }: { dossier: StudentDossier; name: string; events: HistoryEvent[]; prepared: boolean; rights: Rights }) {
  const count = (...statuses: DocumentStatus[]) => d.pieces.filter((p) => statuses.includes(p.status)).length;
  const checked = count("valide");
  const missing = count("manquant", "refuse");
  const percent = d.pieces.length ? Math.round((checked / d.pieces.length) * 100) : 0;
  const deposited = d.pieces.filter((p) => p.file?.origin === "eleve");
  const waiting = deposited.filter((p) => p.status !== "valide");
  const settled = deposited.filter((p) => p.status === "valide");
  const deposits = (pieces: DossierPiece[]) => <ul className="mt-0.5 space-y-0.5 text-[13px] text-ink-muted">{pieces.map((p) => <li key={p.id}><strong className="font-semibold text-ink">{p.label}</strong> · <a href={studentFileHref(d.studentId, p.id, p.file!.id)} download className="text-brand underline underline-offset-2">{p.file!.fileName}</a>{p.file!.at && ` · ${stamp(p.file!.at)}`} · {ORIGINS.eleve} · {p.status === "en_verification" ? "à contrôler" : PIECE_STATUS_LABELS[p.status].toLowerCase()}</li>)}</ul>;
  return (
    <div className="space-y-3">
      <section aria-labelledby="depots-titre" className={cn(CARD, "px-[17px] py-3")}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h2 id="depots-titre" className="text-base! font-bold text-ink">Pièces envoyées par l’élève {deposited.length > 0 && <Tag tone={waiting.length > 0 ? "warning" : "success"} className="ml-1 align-middle">{deposited.length} pièce{deposited.length > 1 ? "s" : ""}</Tag>}</h2>
            {deposited.length === 0 && <p className="mt-0.5 text-[13px] text-ink-muted">Aucune pièce déposée depuis l’application pour cet élève.</p>}
            {waiting.length > 0 && deposits(waiting)}
            {settled.length > 0 && <details className="mt-0.5 text-[13px]"><summary className="cursor-pointer font-medium text-brand">Déjà contrôlées ({settled.length})</summary>{deposits(settled)}</details>}
          </div>
          <div className="w-60 max-w-full">
            <p className="flex justify-between text-[13px]"><span className="text-ink-muted">Complétude</span><strong className="font-bold text-ink tabular-nums">{percent} %</strong></p>
            <div role="progressbar" aria-label="Complétude du dossier" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-1 h-1.5 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} /></div>
            <p className="mt-1 text-xs text-ink-muted">{checked} / {d.pieces.length} contrôlées · {count("en_verification")} à contrôler · {missing} manquante{missing > 1 ? "s" : ""}</p>
          </div>
        </div>
        <dl className="mt-2.5 grid gap-2 border-t border-line pt-2.5 text-[13px] sm:grid-cols-2">
          <div><dt className="inline font-semibold text-ink">Conduite : </dt><dd className="inline text-ink-muted"><Tag tone={d.driving.allowed ? "success" : "warning"}>{d.driving.allowed ? "Autorisée" : "À autoriser"}</Tag> <Link href={studentEvaluationHref(d.studentId)} className="hover:text-brand hover:underline">{d.driving.reason}</Link></dd></div>
          <div><dt className="inline font-semibold text-ink">Examen : </dt><dd className="inline text-ink-muted"><Tag tone={d.examBlockers.length ? "danger" : "success"}>{d.examBlockers.length ? "Réservation bloquée" : "Réservable"}</Tag> {d.examBlockers.join(", ")}</dd></div>
        </dl>
      </section>

      <AntsSteps status={d.status} />

      <div className="grid items-start gap-3 lg:grid-cols-[241fr_398fr_229fr]">
        <Identity dossier={d} name={name} rights={rights} />
        <Column title="Pièces justificatives requises">
          <Tag tone="success">{d.pieces.length - missing} / {d.pieces.length} reçues</Tag>
          {rights.edit && <div className="mt-1 mb-2.5 flex justify-end"><ReminderButton studentId={d.studentId} prepared={prepared} piecesOnly small disabled={missing === 0}><Mail className="size-3.5" aria-hidden />Relancer pour les pièces manquantes</ReminderButton></div>}
          <ul className={rights.edit ? undefined : "mt-2.5"}>{d.pieces.map((p) => <PieceRow key={p.id} studentId={d.studentId} piece={p} rights={rights} />)}</ul>
          <ConditionalPieces dossier={d} canEdit={rights.edit} />
        </Column>
        <Activity dossier={d} events={events} canCheck={rights.check} />
      </div>
    </div>
  );
}
