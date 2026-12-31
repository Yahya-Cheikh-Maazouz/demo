"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDateShort, formatTime } from "@/lib/format";
import { requestMailHtml } from "@/lib/request-mail";
import type { StudentDossier } from "@/lib/student-dossier";
import { addressesOf, type ReminderPreparation } from "@/lib/student-reminders";
import { confirmSentAction, notSentAction, paymentReceivedAction, preparationAction, saveDraftAction, sendDirectAction } from "./actions";
import { MailHandOver, MailPreview, PASTE_HINT, type CopyOutcome } from "./formatted-mail";
import { MailboxSelect, useMailbox } from "./mailbox-choice";
import { claimLinkOf, copyMessage, downloadPiecesList, MAILBOXES, newDepositSecret, openMailbox, withClaimLink } from "./message-links";
import { compact, CompactButton, DialogFooter, ErrorNote, ModuleDialog, Tag, useRun } from "./ui";

/** The message is open in the mail software, since now or since an earlier visit. */
type Opened = { draftId: string; href: string | null };
/** `dossier`: only when documents are asked for, to show them in a table with the link to send them. */
type Loaded = { preparation: ReminderPreparation; dossier: StudentDossier | null; mailAddress: string | null; directSend: boolean };

/**
 * « Préparer » and « Forcer l'envoi »: the payment question for a debt, then the e-mail to review.
 * Opening the mailbox proves nothing: the reminder counts once the person says it left.
 */
export function PreparationDialog({ target, onClose }: { target: { caseId: string } | { studentId: string; piecesOnly?: boolean }; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notPaid, setNotPaid] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const { pending, error, run } = useRun();
  const key = "caseId" in target ? target.caseId : target.studentId;
  const byCase = "caseId" in target;
  const piecesOnly = !byCase && target.piecesOnly === true;

  useEffect(() => {
    let current = true;
    preparationAction(byCase ? { caseId: key } : { studentId: key, piecesOnly }).then(
      (result) => {
        if (!current) return;
        if (!result.ok) return setLoadError(result.error);
        const { draft } = result.data.preparation;
        setLoaded(result.data);
        if (draft?.delivery === "ouvert") setOpened({ draftId: draft.id, href: null });
      },
      () => current && setLoadError("Le serveur n'a pas répondu. Fermez puis réessayez."),
    );
    return () => {
      current = false;
    };
  }, [key, byCase, piecesOnly]);

  // One dialog for every step: replacing it by another one would close the new one too.
  const p = loaded?.preparation;
  const subtitle = p ? <>{p.name} · {p.action}</> : undefined;
  // A draft already opened in the mail software was past this question.
  const asking = p?.group === "impaye" && !notPaid && !p.draft;
  const title = asking ? "Avez-vous reçu le paiement ?" : opened ? "Le message est-il parti ?" : "Préparer la relance";
  return (
    <ModuleDialog
      title={title}
      description={asking ? <><strong className="font-semibold">{p.name}</strong> doit <strong className="font-semibold">{formatCurrency(p.amount ?? 0, { round: true })}</strong> (échéance dépassée).</> : subtitle}
      onClose={onClose}
    >
      {!loaded ? (
        <>
          {loadError ? <ErrorNote>{loadError}</ErrorNote> : <p role="status" className="text-sm text-ink-muted">Chargement du message…</p>}
          <DialogFooter><CompactButton onClick={onClose}>Fermer</CompactButton></DialogFooter>
        </>
      ) : asking ? (
        <>
          <ErrorNote>{error}</ErrorNote>
          <DialogFooter>
            <CompactButton tone="outline" disabled={pending} onClick={() => run(() => paymentReceivedAction(p.caseId), onClose)}>Oui, il est payé</CompactButton>
            <CompactButton tone="green" disabled={pending} autoFocus onClick={() => setNotPaid(true)}>Non, préparer la relance</CompactButton>
          </DialogFooter>
        </>
      ) : <MessageEditor {...loaded} opened={opened} setOpened={setOpened} onClose={onClose} />}
    </ModuleDialog>
  );
}

function MessageEditor({ preparation: p, dossier, mailAddress, directSend, opened, setOpened, onClose }: Loaded & { opened: Opened | null; setOpened: (opened: Opened) => void; onClose: () => void }) {
  const [secret] = useState(newDepositSecret);
  // A draft keeps the link it was saved with.
  const link = dossier && !p.draft ? claimLinkOf(window.location.origin, dossier.account, p.recipients, secret) : null;
  const deposit = link?.until ? secret.secret : null;
  const [subject, setSubject] = useState(p.subject);
  const [body, setBody] = useState(() => (link ? withClaimLink(p.body, link) : p.body));
  const [editing, setEditing] = useState(false);
  const [outcome, setOutcome] = useState<CopyOutcome>(null);
  const mailbox = useMailbox();
  const { pending, error, run } = useRun();
  const blocked = p.problem ?? p.wait;
  const date = p.draft?.at ?? dossier?.paper.today ?? "";
  const html = dossier && requestMailHtml(body, dossier, p.pieces, date);
  const text = body.trim();

  function open() {
    // Before the new tab takes the focus.
    const copied = html !== null && copyMessage(text, html);
    const hrefOf = (to: string[]) => MAILBOXES[mailbox].href({ to, subject: subject.trim(), body: text }, mailAddress);
    run(() => openMailbox(mailbox, () => saveDraftAction(p.caseId, { subject, body, opened: true, deposit }), ({ data }) => hrefOf(data.to)), ({ data, opened: tab }) => {
      if (html) {
        setOutcome(!copied ? "manuel" : tab ? "ouvert" : "copie");
        downloadPiecesList(p.studentId);
      }
      setOpened({ draftId: data.draftId, href: hrefOf(data.to) });
    });
  }

  return (
    <>
      <div className="space-y-3 text-[13px]">
        <p className="flex flex-wrap items-center gap-2">
          <Tag tone={p.tone}>{p.summary}</Tag>
          <span className="text-ink-muted">{p.lastContact ? `Dernier contact : ${formatDateShort(p.lastContact.date)} · ${p.lastContact.channel}` : "Aucun contact auparavant"}</span>
        </p>
        <ul aria-label="Destinataires" className="rounded-lg border border-line px-3 py-2">
          {p.recipients.map((r) => (
            <li key={r.role} className="flex flex-wrap justify-between gap-x-3">
              <span><span className="font-semibold">{r.name}</span> <span className="text-ink-muted">· {r.role === "eleve" ? "Élève" : "Représentant légal"}</span></span>
              <span className={r.problem ? "font-medium text-danger" : "text-ink-muted"}>{r.problem ?? r.address}</span>
            </li>
          ))}
          {p.recipients.length === 0 && <li className="font-medium text-danger">{p.problem}</li>}
        </ul>
        {p.recipients.some((r) => r.problem) && <Link href={`/gestion/eleves/${p.studentId}/modifier`} className="font-semibold text-brand underline">Corriger les coordonnées dans la fiche</Link>}

        {opened && html ? (
          <>
            <MailHandOver mail={{ studentId: p.studentId, to: addressesOf(p.recipients), subject: subject.trim(), text, html, account: mailAddress }} outcome={outcome} onOutcome={setOutcome} />
            <MailPreview html={html} live selected={outcome === "manuel"} />
          </>
        ) : opened ? (
          <p className="text-ink-muted">Votre messagerie contient le message prêt à envoyer. Envoyez-le, puis indiquez-le ici. Sans votre confirmation, la relance n&apos;est pas comptée.
            {opened.href && <> <a href={opened.href} target={opened.href.startsWith("mailto:") ? undefined : "_blank"} rel="noreferrer" className="font-semibold text-brand underline">Rouvrir la messagerie</a></>}
          </p>
        ) : (
          <>
            {p.draft && (
              <p className="rounded-lg bg-warning-soft px-3 py-2 text-ink-muted">
                Brouillon de {p.draft.by}, le {formatDateShort(p.draft.at)} à {formatTime(p.draft.at)}{p.draft.error ? ` · Échec : ${p.draft.error}` : ""}
              </p>
            )}
            <label className="block font-semibold">Objet
              <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} className={cn(inputStyles, "mt-1 font-normal")} />
            </label>
            {html && (
              <p className="flex items-baseline justify-between gap-2 font-semibold">{editing ? "Texte de l’e-mail" : "Aperçu de l’e-mail"}
                <button type="button" className="font-semibold text-brand underline underline-offset-2" onClick={() => setEditing(!editing)}>{editing ? "Voir l’aperçu" : "Modifier le texte"}</button>
              </p>
            )}
            {html && !editing ? <MailPreview html={html} /> : (
              <label className="block font-semibold"><span className={cn(html && "sr-only")}>Message</span>
                <textarea autoFocus value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={11} className={cn(inputStyles, "mt-1 h-auto py-2 font-normal")} />
              </label>
            )}
            {html && !directSend && !blocked && <p className="rounded-lg bg-info-soft px-3 py-2 text-ink-muted">{PASTE_HINT}</p>}
            {p.wait && <p className="rounded-lg bg-info-soft px-3 py-2 text-ink-muted">{p.wait}</p>}
            {!directSend && !mailAddress && !html && (
              <p className="text-ink-muted">L&apos;envoi direct n&apos;est pas connecté : le message s&apos;ouvre dans votre messagerie. <Link href="/gestion/automatisations?vue=messagerie" className="font-semibold text-brand underline">Régler ma messagerie</Link></p>
            )}
          </>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {opened ? (
        <DialogFooter>
          <CompactButton tone="danger" disabled={pending} onClick={() => run(() => notSentAction(p.studentId, opened.draftId, "Envoi refusé par la messagerie"), onClose)}>L&apos;envoi a échoué</CompactButton>
          <CompactButton disabled={pending} onClick={() => run(() => notSentAction(p.studentId, opened.draftId, null), onClose)}>Pas encore envoyé</CompactButton>
          <CompactButton tone="green" disabled={pending} autoFocus={!html} onClick={() => run(() => confirmSentAction(p.studentId, opened.draftId), onClose)}>Oui, il est envoyé</CompactButton>
        </DialogFooter>
      ) : (
        <DialogFooter>
          <CompactButton disabled={pending} onClick={() => run(() => saveDraftAction(p.caseId, { subject, body, opened: false, deposit }), onClose)}>Garder en brouillon</CompactButton>
          {directSend ? (
            <CompactButton tone="green" disabled={pending || blocked !== null} onClick={() => run(() => sendDirectAction(p.caseId, { subject, body, deposit }), onClose)}>{pending ? "Envoi…" : "Envoyer"}</CompactButton>
          ) : (
            <>
              <MailboxSelect />
              <button type="button" className={compact("green")} disabled={pending || blocked !== null} onClick={open}>Ouvrir l’e-mail<ExternalLink className="size-3.5" aria-hidden /></button>
            </>
          )}
        </DialogFooter>
      )}
    </>
  );
}
