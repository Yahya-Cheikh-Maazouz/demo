"use client";

// « Modèle de relance » of « Dossier »: the message asking for the documents, by SMS or e-mail. It is
// recorded first, then opens in the phone's or the school's own software; only the person who sends
// it can say it left.

import { useRouter } from "next/navigation";
import { useId, useState, useSyncExternalStore, type RefObject } from "react";
import { inputStyles } from "@/components/ui/field";
import { smsHref } from "@/features/moniteur/terrain/model";
import { confirmSentAction, notSentAction, requestPiecesAction } from "@/features/relances/actions";
import { compact } from "@/features/relances/compact";
import { gmailHref } from "@/features/relances/preparation-dialog";
import { CompactButton, ErrorNote, Tag, useRun } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { formatDateShort, formatTime } from "@/lib/format";
import { adaptClaimMessage, CLAIM_CHANNEL_LABELS, claimListOf, claimMessage, isAwaited, type ClaimChannel, type ClaimContent, type PendingClaim, type StudentDossier } from "@/lib/student-dossier";
import type { ReminderRecipient } from "@/lib/student-reminders";

/** How an e-mail leaves: from the school's own mailbox, or directly when it is connected. */
export type MailSetup = { address: string | null; directSend: boolean };

const FIELD = cn(inputStyles, "rounded-md px-2.5 text-[13px]!");
const ROLES: Record<ReminderRecipient["role"], string> = { eleve: "élève", representant_legal: "représentant légal" };
const TABS: Array<[ClaimChannel, string]> = [["sms", "SMS"], ["email", "Email"]];
const reachable = (list: ReminderRecipient[]) => list.flatMap((r) => (r.problem || !r.address ? [] : [{ ...r, address: r.address }]));
const never = () => () => {};
const plural = (n: number) => `${n} pièce${n > 1 ? "s" : ""}`;

/** The message is open somewhere: it counts as sent once the person says so. */
function PendingRequest({ studentId, request: r, mail }: { studentId: string; request: PendingClaim; mail: MailSetup }) {
  const { pending, error, run } = useRun();
  const [copied, setCopied] = useState(false);
  const email = r.channel === CLAIM_CHANNEL_LABELS.email;
  const to = reachable(r.recipients);
  return (
    <div className="mt-2.5 space-y-2.5 text-[13px]">
      <p className="rounded-md bg-warning-soft px-2.5 py-2 text-ink"><strong className="font-semibold">{r.channel} à confirmer.</strong> Demande préparée le {formatDateShort(r.at)} à {formatTime(r.at)} par {r.by}.{r.published && " Elle est déjà visible dans l’espace élève."}</p>
      <p className="max-h-40 overflow-y-auto rounded-md border border-line bg-subtle/60 px-2.5 py-2 whitespace-pre-line text-ink-muted">{r.message}</p>
      <div className="flex flex-wrap gap-1.5">
        {email
          ? <a href={gmailHref(to.map((x) => x.address), r.subject, r.message, mail.address)} target="_blank" rel="noopener noreferrer" className={compact("white", true)}>Ouvrir dans Gmail</a>
          : to.map((x) => <a key={x.address} href={smsHref(x.address, r.message)} className={compact("white", true)}>Ouvrir le SMS{to.length > 1 && ` (${ROLES[x.role]})`}</a>)}
        <CompactButton small onClick={() => navigator.clipboard?.writeText(r.message).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Message copié" : "Copier le message"}</CompactButton>
      </div>
      <p className="font-semibold text-ink">Le message est-il parti ?</p>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-1.5">
        <CompactButton tone="green" disabled={pending} onClick={() => run(() => confirmSentAction(studentId, r.id))}>Oui, il est envoyé</CompactButton>
        <CompactButton disabled={pending} onClick={() => run(() => notSentAction(studentId, r.id, null))}>Non envoyé</CompactButton>
      </div>
    </div>
  );
}

function RequestForm({ dossier: d, target, onAll, mail, field }: { dossier: StudentDossier; target: string | null; onAll: () => void; mail: MailSetup; field: RefObject<HTMLTextAreaElement | null> }) {
  const id = useId();
  const router = useRouter();
  const origin = useSyncExternalStore(never, () => window.location.origin, () => "");
  const [channel, setChannel] = useState<ClaimChannel>("sms");
  const [wantsLink, setWantsLink] = useState(true);
  const [remind, setRemind] = useState(true);
  const [subject, setSubject] = useState(`Pièces à fournir pour votre inscription · ${d.schoolName}`);
  const [draft, setDraft] = useState<{ text: string; about: ClaimContent } | null>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const { pending, error, run } = useRun();

  const awaited = d.pieces.filter(isAwaited);
  const targeted = awaited.filter((p) => p.id === target);
  const pieces = targeted.length > 0 ? targeted : awaited;
  const ids = pieces.map((p) => p.id);
  const portal = d.portal && wantsLink;
  const about: ClaimContent = { list: claimListOf(ids), link: portal ? `${origin}${d.depositPath}` : null };
  const first = d.pieces.every((p) => p.claims.length === 0 && p.status === "manquant");
  const text = draft ? adaptClaimMessage(draft.text, draft.about, about) : claimMessage({ ...d.profile, schoolName: d.schoolName, first }, about, ids.length);
  // The list changed while the message was on screen: said until someone looks at it again.
  const [seen, setSeen] = useState({ list: about.list, changed: false });
  if (seen.list !== about.list) setSeen({ list: about.list, changed: true });
  const { recipients, problem } = d.recipients[channel];

  function send() {
    // The tab opens during the click, or the browser blocks it.
    const tab = channel === "email" && !mail.directSend ? window.open("", "_blank") : null;
    if (tab) tab.opener = null;
    run(async () => {
      const result = await requestPiecesAction(d.studentId, { requestId, channel, pieces: ids, subject, message: text, portal, remind }).catch((reason: unknown) => { tab?.close(); throw reason; });
      if (!result.ok) {
        tab?.close();
        // Without an answer the same request is tried again: it cannot be written twice.
        if (result.code !== "reseau") setRequestId(crypto.randomUUID());
        router.refresh();
      }
      return result;
    }, () => {
      const to = reachable(recipients).map((r) => r.address);
      setRequestId(crypto.randomUUID());
      setDraft(null);
      setSeen({ list: about.list, changed: false });
      onAll();
      if (tab) tab.location.href = gmailHref(to, subject.trim(), text.trim(), mail.address);
      else if (channel === "sms" && to.length === 1) {
        void navigator.clipboard?.writeText(text.trim()).catch(() => {});
        window.location.href = smsHref(to[0], text.trim());
      }
    });
  }

  if (awaited.length === 0) return <p className="mt-2 text-[13px] text-ink-muted">Aucune pièce à réclamer : celles qui sont demandées sont déjà reçues ou validées.</p>;
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
      <p className="text-xs font-medium text-ink-muted">Aperçu de la demande · {plural(ids.length)}</p>
      <div role="group" aria-label="Canal de la demande" className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-subtle p-1">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={channel === key} onClick={() => setChannel(key)} className={cn("min-h-8 rounded-md text-[13px] font-medium focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/30 max-lg:min-h-11", channel === key ? "bg-surface font-bold text-brand shadow-sm" : "text-ink-muted")}>{label}</button>
        ))}
      </div>
      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium text-ink-muted">Pièces incluses ({ids.length})</p>
        {targeted.length > 0 && awaited.length > 1 && <button type="button" onClick={onAll} className="text-xs font-semibold text-brand underline underline-offset-2">Toutes les pièces</button>}
      </div>
      <ul className="mt-1 flex flex-wrap gap-1">{pieces.map((p) => <li key={p.id}><Tag tone="danger" className="border-transparent!">{p.short}</Tag></li>)}</ul>
      {seen.changed && <p role="status" className="mt-2 rounded-md bg-brand-soft px-2 py-1.5 text-[13px] text-brand">{text.includes(about.list) ? "Message mis à jour : la liste des pièces a changé." : "La liste des pièces a changé : vérifiez votre message."}</p>}
      {channel === "email" && (
        <label className="mt-2 block text-xs font-medium text-ink-muted">Objet
          <input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} className={cn(FIELD, "mt-1 h-[34px]! min-h-[34px] max-lg:h-11!")} />
        </label>
      )}
      <label htmlFor={`${id}-message`} className="sr-only">Message</label>
      <textarea ref={field} id={`${id}-message`} rows={9} maxLength={2000} value={text} aria-describedby={`${id}-a`} onChange={(e) => { setDraft({ text: e.target.value, about }); setSeen({ list: about.list, changed: false }); }} className={cn(FIELD, "mt-2 min-h-36 bg-subtle/60 py-2 leading-[1.45]")} />
      <ul id={`${id}-a`} className="mt-1 text-xs text-ink-muted">
        {recipients.map((r) => <li key={r.role} className="break-words">À : {r.address ?? r.name} ({ROLES[r.role]}){r.problem && <span className="font-semibold text-danger"> · {r.problem}</span>}</li>)}
      </ul>
      {problem && recipients.length === 0 && <p className="mt-1 text-xs font-semibold text-danger">{problem}</p>}
      <div className="mt-2.5 space-y-1.5 text-[13px] text-ink">
        <label className={cn("flex items-start gap-2 max-lg:min-h-10", !d.portal && "text-ink-subtle")}><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand" checked={portal} disabled={!d.portal} onChange={(e) => setWantsLink(e.target.checked)} />Inclure le lien de dépôt (espace élève)</label>
        {!d.portal && <p className="pl-6 text-xs text-ink-muted">Espace élève non relié : la demande n’y sera pas visible. Les pièces sont à remettre à l’agence.</p>}
        <label className="flex items-start gap-2 max-lg:min-h-10"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand" checked={remind} onChange={(e) => setRemind(e.target.checked)} />Me rappeler de relancer à J+3 si incomplet</label>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <CompactButton type="submit" tone="green" disabled={pending || problem !== null || !text.trim()} className="mt-3 w-full">{pending ? "Enregistrement…" : "Envoyer la demande"}</CompactButton>
    </form>
  );
}

export function PieceRequestPanel({ dossier: d, target, onAll, mail, field, className }: {
  dossier: StudentDossier;
  /** « Réclamer » on one line: this document only. Null: everything still awaited. */
  target: string | null;
  onAll: () => void;
  mail: MailSetup;
  /** Focused by « Réclamer ». */
  field: RefObject<HTMLTextAreaElement | null>;
  className?: string;
}) {
  return (
    <section id="demande-pieces" aria-labelledby="demande-pieces-titre" className={className}>
      <h2 id="demande-pieces-titre" className="text-base! leading-6 font-bold text-ink">Modèle de relance</h2>
      {d.pending ? <PendingRequest key={d.pending.id} studentId={d.studentId} request={d.pending} mail={mail} /> : <RequestForm dossier={d} target={target} onAll={onAll} mail={mail} field={field} />}
    </section>
  );
}
