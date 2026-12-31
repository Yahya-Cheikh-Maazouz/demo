"use client";

// The window of a request for documents: the list to ask for on one side, the exact message on the
// other, the actions always in sight. One click records the request and opens the mailbox or the
// phone, then the same window asks whether the message left.

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Copy, Download, ExternalLink, Mail, MessageSquare, Paperclip } from "lucide-react";
import { Dialog, PINNED_ACTIONS } from "@/components/ui/dialog";
import { inputStyles } from "@/components/ui/field";
import { smsHref } from "@/features/moniteur/terrain/model";
import { requestPiecesAction } from "@/features/relances/actions";
import { compact } from "@/features/relances/compact";
import { MailHandOver, MailPreview, PASTE_HINT, type CopyOutcome } from "@/features/relances/formatted-mail";
import { MailboxSelect, useMailbox } from "@/features/relances/mailbox-choice";
import { claimLinkOf, copyMessage, downloadPiecesList, MAILBOXES, newDepositSecret, openMailbox } from "@/features/relances/message-links";
import { CompactButton, ErrorNote, Tag, useRun } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { formatDateShort } from "@/lib/format";
import { requestMailHtml } from "@/lib/request-mail";
import {
  adaptClaimMessage, ageLabel, CLAIM_CHANNEL_LABELS, claimContent, claimMessage, isAwaited, isLocalHost, PIECE_STATE_LABELS, pieceStateOf, PRIORITY_LABELS,
  type ClaimChannel, type ClaimContent, type PendingClaim, type StudentDossier,
} from "@/lib/student-dossier";
import { addressesOf, reminderDelays, type ReminderDelay, type ReminderRecipient } from "@/lib/student-reminders";
import { PIECE_PRIORITY_TONES, PIECE_STATE_TONES } from "./piece-tones";
import { DepositLink, plural, RequestAnswer, stamp, useOrigin, type MailSetup } from "./piece-request-panel";

export type RequestTarget = { open: boolean; pieces: string[]; channel: ClaimChannel };

const ROLES: Record<ReminderRecipient["role"], string> = { eleve: "élève", representant_legal: "représentant légal" };
const CHANNELS = [["sms", MessageSquare], ["email", Mail]] as const;
const reachable = (list: ReminderRecipient[]) => list.flatMap((r) => (r.problem || !r.address ? [] : [{ ...r, address: r.address }]));
const newAttempt = () => ({ requestId: crypto.randomUUID(), ...newDepositSecret() });
const LINK_BUTTON = "text-xs font-semibold text-brand underline underline-offset-2";
/** The whole message shows, without a scroll of its own; `rows` where the browser cannot size it to its content. */
const MESSAGE = cn(inputStyles, "h-auto! min-h-36 resize-none py-2 leading-[1.45] field-sizing-content");
const rowsOf = (text: string) => text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 48)), 1);

function Recipients({ list, problem }: { list: ReminderRecipient[]; problem: string | null }) {
  return (
    <ul className="text-xs text-ink-muted">
      {list.map((r) => (
        <li key={r.role} className="break-words">À : <strong className="font-semibold text-ink">{r.address ?? r.name}</strong> ({ROLES[r.role]}){r.problem ? <span className="font-semibold text-danger"> · {r.problem}</span> : r.test ? <span className="font-semibold text-warning"> · adresse de test, personne ne la lit</span> : " · canal accepté"}</li>
      ))}
      {list.length === 0 && problem && <li className="font-semibold text-danger">{problem}</li>}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// The request is recorded: did the message leave?

function PendingRequest({ dossier: d, request: r, mail, outcome, onOutcome, onClose }: { dossier: StudentDossier; request: PendingClaim; mail: MailSetup; outcome: CopyOutcome; onOutcome: (outcome: CopyOutcome) => void; onClose: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const email = r.channel === CLAIM_CHANNEL_LABELS.email;
  const to = reachable(r.recipients);
  const html = email ? requestMailHtml(r.message, d, r.pieces, r.at) : "";
  const deposit = d.deposit?.requestId === r.id ? d.deposit : null;
  useEffect(() => {
    if (outcome !== "manuel") return;
    field.current?.focus();
    field.current?.select();
  }, [outcome]);
  return (
    <>
      <div className="grid gap-x-5 gap-y-3 text-[13px] lg:grid-cols-2">
        <div className="min-w-0 space-y-2.5">
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-ink"><strong className="font-bold">{r.label}</strong> · {r.channel} · {stamp(r.at)}, par {r.by}. Envoi à confirmer : rien n’est compté tant que vous n’avez pas répondu.</p>
          <Recipients list={r.recipients} problem={null} />
          {email
            ? <MailHandOver mail={{ studentId: d.studentId, to: addressesOf(r.recipients), subject: r.subject, text: r.message, html, account: mail.address }} outcome={outcome} onOutcome={onOutcome} />
            : (
              <>
                {outcome && <p role="status" className={cn("rounded-lg px-3 py-2", outcome === "copie" ? "bg-success-soft text-brand" : "bg-danger-soft text-danger")}>{outcome === "copie" ? "Texte copié : collez-le dans votre message." : "Votre navigateur refuse la copie : le texte est sélectionné, copiez-le avec Ctrl + C ou par un appui long."}</p>}
                <div className="flex flex-wrap gap-1.5">
                  {to.map((x) => <a key={x.address} href={smsHref(x.address, r.message)} className={compact("outline")}>Ouvrir le SMS{to.length > 1 && ` (${ROLES[x.role]})`}</a>)}
                  <CompactButton onClick={() => onOutcome(copyMessage(r.message) ? "copie" : "manuel")}><Copy className="size-3.5" aria-hidden />Copier le texte</CompactButton>
                </div>
              </>
            )}
          {!email && <p className="text-xs text-ink-muted">
            <a href={`/gestion/eleves/${encodeURIComponent(d.studentId)}/liste-pieces?pieces=${r.pieces.join(",")}`} download className="font-semibold text-brand underline underline-offset-2"><Download className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />Télécharger la liste (PDF)</a>
            {" : à imprimer ou à remettre à l’agence."}
          </p>}
          {deposit && <DepositLink studentId={d.studentId} deposit={deposit} />}
          {!/https?:\/\//.test(r.message) && <p className="rounded-lg bg-subtle px-3 py-2 text-ink-muted">Ce message n’a pas de lien pour déposer les pièces. Pour en avoir un, répondez « Non envoyé », puis refaites la demande.</p>}
          {!deposit && r.message.includes("/depot/") && <p className="rounded-lg bg-danger-soft px-3 py-2 text-danger">Le lien écrit dans ce message est désactivé. Répondez « Non envoyé », puis refaites la demande.</p>}
        </div>
        <div className="min-w-0">
          {email && <p className="mb-1.5 break-words text-ink"><span className="text-xs font-medium text-ink-muted">Objet : </span>{r.subject}</p>}
          {email
            ? <MailPreview html={html} live selected={outcome === "manuel"} />
            : <textarea ref={field} readOnly aria-label="Message préparé" value={r.message} rows={rowsOf(r.message)} className={cn(MESSAGE, "bg-subtle!")} />}
        </div>
      </div>
      <div className={cn(PINNED_ACTIONS, "mt-3 justify-between!")}>
        <p className="text-sm font-bold text-ink">Le message est-il parti ?</p>
        <div><RequestAnswer studentId={d.studentId} requestId={r.id} onDone={onClose}><CompactButton onClick={onClose}>Plus tard</CompactButton></RequestAnswer></div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// What to ask for, and the message

type Draft = { text: string; about: ClaimContent };

function RequestForm({ dossier: d, target, onTarget, mail, onOutcome, onClose }: { dossier: StudentDossier; target: RequestTarget; onTarget: (target: RequestTarget) => void; mail: MailSetup; onOutcome: (outcome: CopyOutcome) => void; onClose: () => void }) {
  const id = useId();
  const router = useRouter();
  const origin = useOrigin();
  const { channel } = target;
  const [withLink, setWithLink] = useState(true);
  const [remind, setRemind] = useState(true);
  const [remindIn, setRemindIn] = useState<ReminderDelay>(reminderDelays[0]);
  const [subject, setSubject] = useState(`Pièces à fournir pour votre inscription · ${d.schoolName}`);
  const [drafts, setDrafts] = useState<Partial<Record<ClaimChannel, Draft>>>({});
  const [editing, setEditing] = useState(false);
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
  const shown = channel === "email" && !editing;
  const again = chosen.filter((p) => p.claims.length > 0);
  const last = again.flatMap((p) => p.claims.slice(-1)).filter((c) => c.at).sort((a, b) => a.at!.localeCompare(b.at!)).at(-1);
  const direct = channel === "email" && mail.directSend;
  const blocked = pending || problem !== null || chosen.length === 0 || !text.trim();
  const received = d.pieces.filter((p) => p.need === "requis").length - awaited.length;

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
      setEditing(false);
      if (channel === "email" && !direct) downloadPiecesList(d.studentId);
      if (how === "copier" || opensMail) onOutcome(!copied ? "manuel" : opened ? "ouvert" : "copie");
      else if (direct) onClose();
      else if (channel === "sms" && to.length === 1) window.location.href = smsHref(to[0], text.trim());
    });
  }

  if (awaited.length === 0) return <p className="pb-4 text-sm text-ink-muted">Aucune pièce à réclamer : celles qui sont demandées sont déjà reçues ou validées.</p>;
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); prepare("ouvrir"); }}>
      <div className="grid gap-x-5 gap-y-3 lg:grid-cols-2">
        <div className="min-w-0">
          <table className="w-full border-collapse text-left text-[13px]">
            <caption className="sr-only">Pièces à demander</caption>
            <thead className="border-b border-line-strong text-[11px] tracking-wide text-ink-muted uppercase">
              <tr>
                <th scope="col" className="w-7 py-1.5"><input type="checkbox" aria-label="Toutes les pièces à fournir" className="size-4 align-middle accent-brand" checked={chosen.length === awaited.length} ref={(box) => { if (box) box.indeterminate = chosen.length > 0 && chosen.length < awaited.length; }} onChange={(e) => choose(e.target.checked ? awaited.map((p) => p.id) : [])} /></th>
                <th scope="col" className="w-6 py-1.5 font-semibold">N°</th>
                <th scope="col" className="py-1.5 font-semibold">Pièce</th>
                <th scope="col" className="w-px py-1.5 pr-2 font-semibold">Priorité</th>
                <th scope="col" className="w-px py-1.5 pr-2 font-semibold">Statut</th>
                <th scope="col" className="w-[4.5rem] py-1.5 font-semibold max-sm:hidden">Reçu</th>
              </tr>
            </thead>
            <tbody>
              {awaited.map((p) => {
                const state = pieceStateOf(p);
                const rank = chosen.indexOf(p) + 1;
                return (
                  <tr key={p.id} className={cn("border-b border-line align-top", rank === 0 && "text-ink-subtle")}>
                    <td className="py-1.5"><input id={`${id}-${p.id}`} type="checkbox" className="size-4 align-middle accent-brand" checked={rank > 0} onChange={(e) => choose(awaited.map((x) => x.id).filter((x) => (x === p.id ? e.target.checked : target.pieces.includes(x))))} /></td>
                    <td className="py-1.5 font-bold tabular-nums">{rank || "–"}</td>
                    <td className="py-1.5 pr-2"><label htmlFor={`${id}-${p.id}`} className={cn("block cursor-pointer leading-5 font-semibold", rank > 0 && "text-ink")}>{p.label}</label><span className="block text-xs text-ink-muted">{p.detail}</span></td>
                    <td className="py-1.5 pr-2"><Tag tone={PIECE_PRIORITY_TONES[p.priority]} className="border-transparent! whitespace-nowrap">{PRIORITY_LABELS[p.priority]}</Tag></td>
                    <td className="py-1.5 pr-2"><Tag tone={PIECE_STATE_TONES[state]} className="border-transparent! whitespace-nowrap">{PIECE_STATE_LABELS[state]}</Tag></td>
                    <td className="py-1.5 text-xs text-ink-muted tabular-nums max-sm:hidden">{p.receivedAt ? formatDateShort(p.receivedAt) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-ink-muted">
            <strong className="font-semibold text-ink">{plural(chosen.length)} dans la demande</strong> · {d.counts.pieces.done}/{d.counts.pieces.total} pièces validées
            {received > 0 && ` · ${received} déjà reçue${received > 1 ? "s" : ""}`} · {d.counts.pieces.notRequired} non requise{d.counts.pieces.notRequired > 1 ? "s" : ""}, jamais demandée{d.counts.pieces.notRequired > 1 ? "s" : ""}
          </p>
          {last && <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-ink"><strong className="font-semibold">Déjà réclamée{again.length > 1 ? "s" : ""} : {plural(again.length)}</strong>, la dernière fois le {stamp(last.at!)}{last.channel && ` par ${last.channel}`}. Ce message sera une relance.</p>}
          <div className="mt-3 space-y-2 text-[13px] text-ink">
            <div>
              <label className="flex items-center gap-2 max-lg:min-h-10"><input type="checkbox" className="size-4 shrink-0 accent-brand" checked={withLink} aria-describedby={`${id}-lien`} onChange={(e) => setWithLink(e.target.checked)} />{link?.until === null ? "Inclure le lien vers son compte élève" : "Inclure le lien de dépôt"}</label>
              <p id={`${id}-lien`} className="pl-6 text-xs text-ink-muted">
                {!withLink ? "Les pièces sont à remettre à l’agence."
                  : link?.until === null ? "L’élève se connecte à son compte et joint ses fichiers dans « Mes documents »."
                    : `Sans compte ni mot de passe, pour ces pièces seulement. Ouvert jusqu’au ${formatDateShort(attempt.until)}, vous pouvez le désactiver.`}
                {withLink && link && isLocalHost(new URL(link.url).host) && " Lien de démonstration : il ne s’ouvre que sur cet ordinateur, le message le précise."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <label className="flex items-center gap-2 max-lg:min-h-10"><input type="checkbox" className="size-4 shrink-0 accent-brand" checked={remind} onChange={(e) => setRemind(e.target.checked)} />Me rappeler de relancer à</label>
              <select aria-label="Délai du rappel" value={remindIn} disabled={!remind} onChange={(e) => setRemindIn(reminderDelays.find((days) => days === Number(e.target.value)) ?? reminderDelays[0])} className={cn(inputStyles, "w-auto! py-0! pr-6! pl-2!")}>{reminderDelays.map((days) => <option key={days} value={days}>J+{days}</option>)}</select>
              <span>si incomplet</span>
              {remind && d.remindersPaused && <span className="basis-full pl-6 text-xs text-warning">Rappels suspendus pour cet élève : celui-ci attendra leur reprise.</span>}
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <div role="group" aria-label="Canal de la demande" className="grid h-(--button-height) grid-cols-2 gap-1 rounded-lg bg-subtle p-[3px]">
            {CHANNELS.map(([key, Icon]) => (
              <button key={key} type="button" aria-pressed={channel === key} onClick={() => onTarget({ ...target, channel: key })} className={cn("flex items-center justify-center gap-1.5 rounded-md text-[13px] focus-visible:ring-3 focus-visible:ring-brand/30 focus-visible:outline-none", channel === key ? "bg-surface font-bold text-brand shadow-sm" : "font-medium text-ink-muted")}><Icon className="size-3.5" aria-hidden />{CLAIM_CHANNEL_LABELS[key]}</button>
            ))}
          </div>
          <div id={`${id}-a`} className="mt-2"><Recipients list={recipients} problem={problem} /></div>
          {channel === "email" && <label className="mt-2 flex items-center gap-2.5 text-xs font-medium text-ink-muted">Objet<input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} className={cn(inputStyles, "min-w-0 flex-1")} /></label>}
          <div className="mt-2 mb-1 flex items-baseline justify-between gap-2 text-xs font-medium text-ink-muted">
            {shown ? <span>Aperçu de l’e-mail</span> : <label htmlFor={`${id}-message`}>Message{channel === "email" && " · la liste numérotée devient le tableau"}</label>}
            {channel === "email" && <button type="button" className={LINK_BUTTON} onClick={() => setEditing(!editing)}>{editing ? "Voir l’aperçu" : "Modifier le texte"}</button>}
          </div>
          {shown
            ? <MailPreview html={html} />
            : <textarea id={`${id}-message`} maxLength={2000} value={text} rows={rowsOf(text)} aria-describedby={`${id}-a`} onChange={(e) => setDrafts({ ...drafts, [channel]: { text: e.target.value, about } })} className={MESSAGE} />}
          {direct && <p className="mt-1.5 text-xs text-ink-muted"><Paperclip className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />Pièce jointe : liste des pièces (PDF)</p>}
          {outdated && <p role="status" className="mt-1.5 rounded-md bg-danger-soft px-2.5 py-1.5 text-xs font-medium text-danger">Votre texte ne reprend pas la liste des pièces cochées : vérifiez-le. <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setDrafts({ ...drafts, [channel]: undefined })}>Revenir au texte proposé</button></p>}
        </div>
      </div>
      <div className={cn(PINNED_ACTIONS, "mt-3 max-sm:[&>button]:flex-1")}>
        {error && <div className="basis-full"><ErrorNote>{error}</ErrorNote></div>}
        {channel === "email" && !direct && !blocked && <p className="min-w-0 flex-1 basis-72 text-xs text-ink-muted max-sm:basis-full">{PASTE_HINT}</p>}
        <CompactButton onClick={onClose} className="max-sm:hidden">Annuler</CompactButton>
        <CompactButton disabled={blocked} onClick={() => prepare("copier")}><Copy className="size-3.5" aria-hidden />{channel === "email" ? "Copier l’e-mail" : "Copier le texte"}</CompactButton>
        {channel === "email" && !direct && <MailboxSelect />}
        <CompactButton type="submit" tone="green" disabled={blocked}>{pending ? "Enregistrement…" : direct ? "Envoyer l’e-mail" : channel === "email" ? <>Ouvrir l’e-mail<ExternalLink className="size-3.5" aria-hidden /></> : "Préparer le SMS"}</CompactButton>
      </div>
    </form>
  );
}

export function RequestDialog({ dossier: d, target, onTarget, mail }: { dossier: StudentDossier; target: RequestTarget; onTarget: (target: RequestTarget) => void; mail: MailSetup }) {
  const [outcome, setOutcome] = useState<CopyOutcome>(null);
  const close = () => { setOutcome(null); onTarget({ ...target, open: false }); };
  return (
    <Dialog
      open={target.open} onClose={close} pinned
      title={d.pending ? "Demande préparée" : "Demander les pièces"}
      description={`${d.schoolName} · ${d.profile.name} (${ageLabel(d.age)}) · ${d.profile.training} · ${formatDateShort(d.paper.today)}`}
      className="sm:max-w-[68rem]! backdrop:bg-[#0c2b27]/55 backdrop:backdrop-blur-[3px]"
    >
      {d.pending
        ? <PendingRequest key={d.pending.id} dossier={d} request={d.pending} mail={mail} outcome={outcome} onOutcome={setOutcome} onClose={close} />
        : <RequestForm dossier={d} target={target} onTarget={onTarget} mail={mail} onOutcome={setOutcome} onClose={close} />}
    </Dialog>
  );
}
