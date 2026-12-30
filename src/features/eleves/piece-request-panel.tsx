"use client";

// Requests for documents of « Dossier »: the card « Modèle de relance », the notice of a request
// waiting for its answer or due again, and the secret deposit link. The window is request-dialog.tsx.
// A message prepared is not a message sent: only the person who sends it can say it left.

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { ExternalLink, Flag } from "lucide-react";
import { CopyLinkField } from "@/features/planning/copy-link-field";
import { confirmSentAction, notSentAction, revokeDepositAction } from "@/features/relances/actions";
import { compact } from "@/features/relances/compact";
import { CompactButton, ErrorNote, useRun } from "@/features/relances/ui";
import { formatDateShort, formatTime } from "@/lib/format";
import { claimContent, isAwaited, isLocalHost, type ClaimChannel, type StudentDossier } from "@/lib/student-dossier";

/** How an e-mail leaves: from the school's own mailbox, or directly when it is connected. */
export type MailSetup = { address: string | null; directSend: boolean };
/** Opens the window: on these documents, on this channel. Nothing said: everything still awaited, by the usual channel. */
export type AskFor = (pieces?: string[], channel?: ClaimChannel) => void;

const never = () => () => {};
/** Address of this site, empty until the browser says it. */
export const useOrigin = () => useSyncExternalStore(never, () => window.location.origin, () => "");
export const stamp = (iso: string) => `${formatDateShort(iso)} à ${formatTime(iso)}`;
export const plural = (n: number) => `${n} pièce${n > 1 ? "s" : ""}`;

/** « Le message est-il parti ? », from the file, the window or the history: all the documents of the request follow at once. */
export function RequestAnswer({ studentId, requestId, onDone, children }: { studentId: string; requestId: string; onDone?: () => void; children?: ReactNode }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {children}
        <CompactButton disabled={pending} onClick={() => run(() => notSentAction(studentId, requestId, null), onDone)}>Non envoyé</CompactButton>
        <CompactButton tone="green" disabled={pending} onClick={() => run(() => confirmSentAction(studentId, requestId), onDone)}>Oui, il est envoyé</CompactButton>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </>
  );
}

/** The secret link of a request: to try as the student, to copy when it is a public address, to close. */
export function DepositLink({ studentId, deposit }: { studentId: string; deposit: NonNullable<StudentDossier["deposit"]> }) {
  const origin = useOrigin();
  const [closing, setClosing] = useState(false);
  const { pending, error, run } = useRun();
  const local = origin !== "" && isLocalHost(new URL(origin).host);
  return (
    <div className="@container rounded-lg border border-line bg-subtle/50 p-2.5 text-[13px]">
      <h3 className="text-[13px]! font-bold text-ink">Lien de dépôt de l’élève</h3>
      <p className="mt-0.5 text-xs text-ink-muted">
        {local ? "Lien local de démonstration : il ne s’ouvre que sur cet ordinateur. " : "Adresse secrète, sans compte, pour les pièces de cette demande seulement. "}
        Ouvert jusqu’au {formatDateShort(deposit.expiresAt)}.
      </p>
      {!local && origin && <div className="mt-2 @max-xs:[&>div]:grid-cols-1!"><CopyLinkField url={`${origin}${deposit.path}`} label="Adresse à transmettre" /></div>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <a href={deposit.path} target="_blank" rel="noopener" className={compact("outline")}><ExternalLink className="size-3.5" aria-hidden />Tester le dépôt élève<span className="sr-only"> (nouvel onglet)</span></a>
        {!closing && <CompactButton onClick={() => setClosing(true)}>Désactiver le lien</CompactButton>}
      </div>
      {closing && (
        <div className="mt-2">
          <p className="text-ink">L’élève ne pourra plus rien déposer avec ce lien. Les fichiers déjà reçus restent.</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <CompactButton tone="danger" disabled={pending} onClick={() => run(() => revokeDepositAction(studentId, deposit.requestId), () => setClosing(false))}>Désactiver</CompactButton>
            <CompactButton onClick={() => setClosing(false)}>Garder le lien</CompactButton>
          </div>
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

/** At the top of « Dossier »: a request that waits for its answer, or documents due again. */
export function RequestNotice({ dossier: d, onAsk }: { dossier: StudentDossier; onAsk: AskFor }) {
  const r = d.pending;
  if (!r && !d.reminder?.due) return null;
  return (
    <section aria-label={r ? "Demande à confirmer" : "Relance à faire"} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-warning/45 bg-warning-soft px-3.5 py-2 text-[13px] text-ink">
      <p className="flex min-w-0 flex-1 basis-72 items-start gap-2">
        <Flag className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        {r
          ? <span><strong className="font-bold">{r.label}</strong> · {r.channel} · {stamp(r.at)}, par {r.by}. Le message est-il parti ?</span>
          : <span><strong className="font-bold">Rappel du {formatDateShort(d.reminder!.at)}</strong> · {plural(d.reminder!.pieces.length)} demandée{d.reminder!.pieces.length > 1 ? "s" : ""} et toujours pas reçue{d.reminder!.pieces.length > 1 ? "s" : ""}.</span>}
      </p>
      {r
        ? <div><RequestAnswer studentId={d.studentId} requestId={r.id}><CompactButton onClick={() => onAsk()}>Voir la demande</CompactButton></RequestAnswer></div>
        : <CompactButton tone="green" onClick={() => onAsk(d.reminder!.pieces)}>Relancer</CompactButton>}
    </section>
  );
}

/** « Modèle de relance »: what the next message asks for, and the two ways to prepare it. */
export function PieceRequestPanel({ dossier: d, onAsk, className }: { dossier: StudentDossier; onAsk: AskFor; className?: string }) {
  const awaited = d.pieces.filter(isAwaited);
  return (
    <section id="demande-pieces" aria-labelledby="demande-pieces-titre" className={className}>
      <h2 id="demande-pieces-titre" className="text-base! leading-6 font-bold text-ink">Modèle de relance</h2>
      {d.pending ? (
        <div className="mt-1.5 text-[13px] text-ink">
          <p><strong className="font-semibold">{d.pending.label}</strong> · {d.pending.channel} · envoi à confirmer</p>
          <CompactButton className="mt-2 w-full" onClick={() => onAsk()}>Voir la demande</CompactButton>
        </div>
      ) : awaited.length === 0 ? (
        <p className="mt-1.5 text-[13px] text-ink-muted">Aucune pièce à réclamer : celles qui sont demandées sont déjà reçues ou validées.</p>
      ) : (
        <>
          <p className="mt-1 text-xs font-medium text-ink-muted">{plural(awaited.length)} à fournir</p>
          <p className="mt-1 text-[13px] leading-5 whitespace-pre-line text-ink">{claimContent("sms", awaited, null, "").list}</p>
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            <CompactButton tone="green" onClick={() => onAsk(undefined, "sms")}>SMS</CompactButton>
            <CompactButton tone="green" onClick={() => onAsk(undefined, "email")}>E-mail</CompactButton>
          </div>
        </>
      )}
      {d.remindersPaused
        ? <p className="mt-2 text-xs font-medium text-warning">Rappels suspendus pour cet élève.</p>
        : d.reminder && <p className="mt-2 text-xs text-ink-muted">Rappel prévu le {formatDateShort(d.reminder.at)} · {plural(d.reminder.pieces.length)}</p>}
      {d.deposit && <div className="mt-2.5"><DepositLink key={d.deposit.requestId} studentId={d.studentId} deposit={d.deposit} /></div>}
    </section>
  );
}
