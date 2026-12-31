"use client";

// « Modèle de relance », in the right column of « Dossier »: the documents to ask for, the exact
// message, the actions. One click records the request and opens the mailbox or the phone, then the
// same card asks whether the message left. A window only shows the e-mail in its real width.

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type Ref } from "react";
import { Check, Copy, Download, ExternalLink, Eye, Mail, MessageSquare, Paperclip, Plus } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { inputStyles } from "@/components/ui/field";
import { smsHref } from "@/features/moniteur/terrain/model";
import { requestPiecesAction } from "@/features/relances/actions";
import { compact } from "@/features/relances/compact";
import { MailHandOver, MailPreview, PASTE_HINT, type CopyOutcome } from "@/features/relances/formatted-mail";
import { MailboxSelect, useMailbox } from "@/features/relances/mailbox-choice";
import { claimLinkOf, copyMessage, downloadPiecesList, MAILBOXES, newDepositSecret, openMailbox } from "@/features/relances/message-links";
import { CompactButton, ErrorNote, useRun } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { formatDateShort } from "@/lib/format";
import { requestMailHtml } from "@/lib/request-mail";
import {
  adaptClaimMessage, CLAIM_CHANNEL_LABELS, claimContent, claimMessage, isAwaited,
  type ClaimChannel, type ClaimContent, type PendingClaim, type StudentDossier,
} from "@/lib/student-dossier";
import { addressesOf, reminderDelays, type ReminderDelay, type ReminderRecipient } from "@/lib/student-reminders";
import { DepositLink, plural, RequestAnswer, stamp, useLocalSite, useOrigin, type MailSetup } from "./request-parts";

export type RequestTarget = { pieces: string[]; channel: ClaimChannel };

const ROLES: Record<ReminderRecipient["role"], string> = { eleve: "élève", representant_legal: "représentant légal" };
const CHANNELS = [["sms", MessageSquare], ["email", Mail]] as const;
const reachable = (list: ReminderRecipient[]) => list.flatMap((r) => (r.problem || !r.address ? [] : [{ ...r, address: r.address }]));
const newAttempt = () => ({ requestId: crypto.randomUUID(), ...newDepositSecret() });
/** A short message shows whole; an e-mail scrolls here, and « Voir l’e-mail » shows it in full. */
const MESSAGE = cn(inputStyles, "h-auto! min-h-36 max-h-72 resize-y py-2 text-[13px]! leading-[1.45] field-sizing-content");
const rowsOf = (text: string) => Math.min(14, text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 28)), 1));

function Recipients({ list, problem }: { list: ReminderRecipient[]; problem: string | null }) {
  return (
    <ul className="text-xs text-ink-muted">
      {list.map((r) => (
        <li key={r.role} className="break-words">À : <strong className="font-semibold text-ink">{r.address ?? r.name}</strong> ({ROLES[r.role]}){r.problem ? <span className="font-semibold text-danger"> · {r.problem}</span> : r.test && <span className="font-semibold text-warning"> · adresse de test, personne ne la lit</span>}</li>
      ))}
      {list.length === 0 && problem && <li className="font-semibold text-danger">{problem}</li>}
    </ul>
  );
}

/** The e-mail with its table, in the width it is read in. `selected`: the browser refused the copy, it is ready to be copied by hand. */
function MailWindow({ open, html, live, selected = false, onClose }: { open: boolean; html: string; live?: boolean; selected?: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Aperçu de l’e-mail" description={selected ? "Votre navigateur refuse la copie : l’e-mail est sélectionné, copiez-le avec Ctrl + C, ou ⌘ + C sur Mac." : undefined} className="sm:max-w-2xl!">
      <div className="pb-4">{open && <MailPreview html={html} live={live} selected={selected} />}</div>
    </Dialog>
  );
}
const SeeMail = ({ onClick }: { onClick: () => void }) => <CompactButton className="w-full" onClick={onClick}><Eye className="size-3.5" aria-hidden />Voir l’e-mail avec le tableau</CompactButton>;

// ---------------------------------------------------------------------------
// The request is recorded: did the message leave?

function PendingRequest({ dossier: d, request: r, mail, outcome, onOutcome, onDone }: { dossier: StudentDossier; request: PendingClaim; mail: MailSetup; outcome: CopyOutcome; onOutcome: (outcome: CopyOutcome) => void; onDone: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const local = useLocalSite();
  const email = r.channel === CLAIM_CHANNEL_LABELS.email;
  const to = reachable(r.recipients);
  const html = email ? requestMailHtml(r.message, d, r.pieces, r.at) : "";
  const deposit = d.deposit?.requestId === r.id ? d.deposit : null;
  const refused = outcome === "manuel";
  useEffect(() => {
    if (!refused) return;
    field.current?.focus();
    field.current?.select();
  }, [refused]);
  return (
    <div className="mt-1.5 space-y-2.5 text-[13px]">
      <p className="rounded-lg bg-warning-soft px-2.5 py-2 text-ink"><strong className="font-bold">{r.label}</strong> · {r.channel} · {stamp(r.at)}, par {r.by}. Rien n’est compté tant que vous n’avez pas répondu.</p>
      <Recipients list={r.recipients} problem={null} />
      {email
        ? (
          <>
            <MailHandOver mail={{ studentId: d.studentId, to: addressesOf(r.recipients), subject: r.subject, text: r.message, html, account: mail.address }} outcome={outcome} onOutcome={onOutcome} />
            <SeeMail onClick={() => setPreview(true)} />
            <MailWindow open={preview || refused} html={html} live selected={refused} onClose={() => { setPreview(false); if (refused) onOutcome(null); }} />
          </>
        ) : (
          <>
            <textarea ref={field} readOnly aria-label="Message préparé" value={r.message} rows={rowsOf(r.message)} className={cn(MESSAGE, "bg-subtle!")} />
            {outcome && <p role="status" className={cn("rounded-lg px-2.5 py-2", refused ? "bg-danger-soft text-danger" : "bg-success-soft text-brand")}>{refused ? "Votre navigateur refuse la copie : le texte est sélectionné, copiez-le avec Ctrl + C ou par un appui long." : "Texte copié : collez-le dans votre message."}</p>}
            <div className="grid gap-1.5">
              {to.map((x) => <a key={x.address} href={smsHref(x.address, r.message)} className={compact("outline")}>Ouvrir le SMS{to.length > 1 && ` (${ROLES[x.role]})`}</a>)}
              <CompactButton onClick={() => onOutcome(copyMessage(r.message) ? "copie" : "manuel")}><Copy className="size-3.5" aria-hidden />Copier le texte</CompactButton>
              <a href={`/gestion/eleves/${encodeURIComponent(d.studentId)}/liste-pieces?pieces=${r.pieces.join(",")}`} download className={compact()}><Download className="size-3.5" aria-hidden />Télécharger la liste (PDF)</a>
            </div>
          </>
        )}
      {!deposit && !local && !/https?:\/\//.test(r.message) && <p className="rounded-lg bg-subtle px-2.5 py-2 text-ink-muted">Ce message n’a pas de lien pour déposer les pièces. Pour en avoir un, répondez « Non envoyé », puis refaites la demande.</p>}
      {!deposit && r.message.includes("/depot/") && <p className="rounded-lg bg-danger-soft px-2.5 py-2 text-danger">Le lien écrit dans ce message est désactivé. Répondez « Non envoyé », puis refaites la demande.</p>}
      <div className="border-t border-line pt-2.5">
        <p className="mb-1.5 text-sm font-bold text-ink">Le message est-il parti ?</p>
        <RequestAnswer studentId={d.studentId} requestId={r.id} onDone={onDone} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// What to ask for, and the message

type Draft = { text: string; about: ClaimContent };

function RequestForm({ dossier: d, target, onTarget, mail, onOutcome, onDone }: { dossier: StudentDossier; target: RequestTarget; onTarget: (target: RequestTarget) => void; mail: MailSetup; onOutcome: (outcome: CopyOutcome) => void; onDone: () => void }) {
  const id = useId();
  const router = useRouter();
  const origin = useOrigin();
  const local = useLocalSite();
  const { channel } = target;
  const [withLink, setWithLink] = useState(true);
  const [remind, setRemind] = useState(true);
  const [remindIn, setRemindIn] = useState<ReminderDelay>(reminderDelays[0]);
  const [subject, setSubject] = useState(`Pièces à fournir pour votre inscription · ${d.schoolName}`);
  const [drafts, setDrafts] = useState<Partial<Record<ClaimChannel, Draft>>>({});
  const [preview, setPreview] = useState(false);
  // One attempt: the same one again after a lost answer, a new one after a refusal.
  const [attempt, setAttempt] = useState(newAttempt);
  const mailbox = useMailbox();
  const { pending, error, run } = useRun();

  const awaited = d.pieces.filter(isAwaited);
  const chosen = awaited.filter((p) => target.pieces.includes(p.id));
  const choose = (pieces: string[]) => onTarget({ ...target, pieces });
  const { recipients, problem } = d.recipients[channel];
  const link = origin ? claimLinkOf(origin, d.account, recipients, attempt) : null;
  const about = claimContent(channel, chosen, withLink ? link : null, d.office);
  const draft = drafts[channel];
  const text = draft ? adaptClaimMessage(draft.text, draft.about, about) : claimMessage(channel, { firstName: d.profile.firstName, schoolName: d.schoolName }, about);
  const outdated = draft !== undefined && chosen.length > 0 && !text.includes(about.list);
  const asked = chosen.map((p) => p.id);
  const html = requestMailHtml(text, d, asked, d.paper.today);
  const again = chosen.filter((p) => p.claims.length > 0);
  const last = again.flatMap((p) => p.claims.slice(-1)).filter((c) => c.at).sort((a, b) => a.at!.localeCompare(b.at!)).at(-1);
  const direct = channel === "email" && mail.directSend;
  const blocked = pending || problem !== null || chosen.length === 0 || !text.trim();

  function prepare(how: "ouvrir" | "copier") {
    if (blocked) return;
    onOutcome(null);
    const plain = text.trim();
    // During the click, or the browser refuses.
    const copied = (how === "copier" || !direct) && copyMessage(plain, channel === "email" ? html : undefined);
    const save = async () => {
      const result = await requestPiecesAction(d.studentId, {
        requestId: attempt.requestId, channel, pieces: asked, subject, message: text, remindIn: remind ? remindIn : null, deposit: withLink && link?.until ? attempt.secret : null,
      });
      if (!result.ok) {
        if (result.code !== "reseau") setAttempt(newAttempt());
        router.refresh();
      }
      return result;
    };
    const opensMail = how === "ouvrir" && channel === "email" && !direct;
    run(async () => (opensMail ? openMailbox(mailbox, save, ({ data }) => MAILBOXES[mailbox].href({ to: data.to, subject: subject.trim(), body: plain }, mail.address)) : { ...(await save()), opened: false }), ({ opened, data: { to } }) => {
      setAttempt(newAttempt());
      setDrafts({});
      if (channel === "email" && !direct) downloadPiecesList(d.studentId);
      if (how === "copier" || opensMail) onOutcome(!copied ? "manuel" : opened ? "ouvert" : "copie");
      else if (direct) onDone();
      else if (channel === "sms" && to.length === 1) window.location.href = smsHref(to[0], text.trim());
    });
  }

  return (
    <>
      <form noValidate className="mt-1.5 space-y-2.5 text-[13px]" onSubmit={(e) => { e.preventDefault(); prepare("ouvrir"); }}>
        <div role="group" aria-label="Canal de la demande" className="grid h-(--button-height) grid-cols-2 gap-1 rounded-lg bg-subtle p-[3px]">
          {CHANNELS.map(([key, Icon]) => (
            <button key={key} type="button" aria-pressed={channel === key} onClick={() => onTarget({ ...target, channel: key })} className={cn("flex items-center justify-center gap-1.5 rounded-md text-[13px] focus-visible:ring-3 focus-visible:ring-brand/30 focus-visible:outline-none", channel === key ? "bg-surface font-bold text-brand shadow-sm" : "font-medium text-ink-muted")}><Icon className="size-3.5" aria-hidden />{CLAIM_CHANNEL_LABELS[key]}</button>
          ))}
        </div>
        <fieldset>
          <legend className="mb-1 text-xs font-medium text-ink-muted">Pièces incluses ({chosen.length}{chosen.length < awaited.length && ` sur ${awaited.length}`})</legend>
          <div className="flex flex-wrap gap-1">
            {awaited.map((p) => {
              const included = chosen.includes(p);
              const Mark = included ? Check : Plus;
              return (
                <label key={p.id} title={included ? "Retirer de la demande" : "Ajouter à la demande"} className={cn("flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] leading-4 font-semibold has-focus-visible:ring-3 has-focus-visible:ring-brand/30 max-lg:py-2", included ? "bg-danger-soft text-danger" : "bg-subtle text-ink-muted")}>
                  <input type="checkbox" className="sr-only" checked={included} onChange={(e) => choose(awaited.map((x) => x.id).filter((x) => (x === p.id ? e.target.checked : target.pieces.includes(x))))} />
                  <Mark className="size-3 shrink-0" aria-hidden />{p.label}
                </label>
              );
            })}
          </div>
        </fieldset>
        {last && <p className="rounded-lg bg-warning-soft px-2.5 py-1.5 text-xs text-ink"><strong className="font-semibold">Déjà réclamée{again.length > 1 ? "s" : ""} : {plural(again.length)}</strong>, la dernière fois le {stamp(last.at!)}{last.channel && ` par ${last.channel}`}.</p>}
        {channel === "email" && <label className="block text-xs font-medium text-ink-muted">Objet<input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} className={cn(inputStyles, "mt-1")} /></label>}
        <div>
          <label htmlFor={`${id}-message`} className="mb-1 block text-xs font-medium text-ink-muted">Message</label>
          <textarea id={`${id}-message`} maxLength={2000} value={text} rows={rowsOf(text)} aria-describedby={`${id}-a`} onChange={(e) => setDrafts({ ...drafts, [channel]: { text: e.target.value, about } })} className={MESSAGE} />
          {outdated && <p role="status" className="mt-1.5 rounded-md bg-danger-soft px-2.5 py-1.5 text-xs font-medium text-danger">Votre texte ne reprend pas la liste des pièces incluses : vérifiez-le. <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setDrafts({ ...drafts, [channel]: undefined })}>Revenir au texte proposé</button></p>}
          <div id={`${id}-a`} className="mt-1"><Recipients list={recipients} problem={problem} /></div>
        </div>
        {channel === "email" && <SeeMail onClick={() => setPreview(true)} />}
        <div className="space-y-1.5 text-ink">
          <label className="flex items-start gap-2 max-lg:min-h-10"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand" checked={withLink} aria-describedby={`${id}-lien`} onChange={(e) => setWithLink(e.target.checked)} />{link?.until === null ? "Inclure le lien vers son compte élève" : "Inclure le lien de dépôt"}</label>
          <p id={`${id}-lien`} className="pl-6 text-xs text-ink-muted">
            {!withLink ? "Les pièces sont à remettre à l’agence."
              : local ? `Site local : le message propose l’agence à la place du lien.${link?.until ? " Vous pourrez le tester ici." : ""}`
                : link?.until === null ? "L’élève se connecte à son compte et joint ses fichiers dans « Mes documents »."
                  : `Sans compte ni mot de passe, pour ces pièces seulement. Ouvert jusqu’au ${formatDateShort(attempt.until)}.`}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <label className="flex items-center gap-2 max-lg:min-h-10"><input type="checkbox" className="size-4 shrink-0 accent-brand" checked={remind} onChange={(e) => setRemind(e.target.checked)} />Me rappeler de relancer</label>
            <span className="flex items-center gap-2 pl-6">à <select aria-label="Délai du rappel" value={remindIn} disabled={!remind} onChange={(e) => setRemindIn(reminderDelays.find((days) => days === Number(e.target.value)) ?? reminderDelays[0])} className={cn(inputStyles, "w-auto! py-0! pr-6! pl-2!")}>{reminderDelays.map((days) => <option key={days} value={days}>J+{days}</option>)}</select> si incomplet</span>
            {remind && d.remindersPaused && <span className="basis-full pl-6 text-xs text-warning">Rappels suspendus pour cet élève : celui-ci attendra leur reprise.</span>}
          </div>
        </div>
        <ErrorNote>{error}</ErrorNote>
        <div className="grid gap-1.5">
          {channel === "email" && !direct && <MailboxSelect className="w-full!" />}
          <CompactButton type="submit" tone="green" disabled={blocked}>{pending ? "Enregistrement…" : direct ? "Envoyer l’e-mail" : channel === "email" ? <>Ouvrir l’e-mail<ExternalLink className="size-3.5" aria-hidden /></> : "Préparer le SMS"}</CompactButton>
          <CompactButton disabled={blocked} onClick={() => prepare("copier")}><Copy className="size-3.5" aria-hidden />{channel === "email" ? "Copier l’e-mail" : "Copier le texte"}</CompactButton>
        </div>
        {channel === "email" && !blocked && <p className="text-xs text-ink-muted">{direct ? <><Paperclip className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />Pièce jointe : liste des pièces (PDF)</> : PASTE_HINT}</p>}
      </form>
      {channel === "email" && <MailWindow open={preview} html={html} onClose={() => setPreview(false)} />}
    </>
  );
}

/** « Modèle de relance ». `target`: the documents and the channel, chosen here or by a button of the page. */
export function PieceRequestPanel({ dossier: d, target, onTarget, mail, className, ref }: { dossier: StudentDossier; target: RequestTarget; onTarget: (target: RequestTarget | null) => void; mail: MailSetup; className?: string; ref: Ref<HTMLElement> }) {
  const id = useId();
  const [outcome, setOutcome] = useState<CopyOutcome>(null);
  const done = () => { setOutcome(null); onTarget(null); };
  const awaited = d.pieces.filter(isAwaited).length;
  return (
    <section ref={ref} tabIndex={-1} aria-labelledby={id} className={className}>
      <h2 id={id} className="text-base! leading-6 font-bold text-ink">Modèle de relance</h2>
      <p className="text-xs text-ink-muted empty:hidden">{d.pending ? null : awaited > 0 ? `Aperçu de la demande · ${plural(awaited)}` : "Aucune pièce à réclamer : celles qui sont demandées sont déjà reçues ou validées."}</p>
      {d.pending
        ? <PendingRequest key={d.pending.id} dossier={d} request={d.pending} mail={mail} outcome={outcome} onOutcome={setOutcome} onDone={done} />
        : awaited > 0 && <RequestForm dossier={d} target={target} onTarget={onTarget} mail={mail} onOutcome={setOutcome} onDone={done} />}
      {d.remindersPaused
        ? <p className="mt-2 text-xs font-medium text-warning">Rappels suspendus pour cet élève.</p>
        : d.reminder && <p className="mt-2 text-xs text-ink-muted">Rappel prévu le {formatDateShort(d.reminder.at)} · {plural(d.reminder.pieces.length)}</p>}
      {d.deposit && <div className="mt-2.5"><DepositLink key={d.deposit.requestId} studentId={d.studentId} deposit={d.deposit} /></div>}
    </section>
  );
}
