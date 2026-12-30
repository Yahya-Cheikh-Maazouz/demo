"use client";

// « Envoyer pour signature »: who signs, at which address, and the exact message with their own
// secret link. Nothing leaves from here: the message goes from the school's mailbox.

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Copy, ExternalLink, Eye, Link2 } from "lucide-react";
import { Dialog, PINNED_ACTIONS } from "@/components/ui/dialog";
import { inputStyles } from "@/components/ui/field";
import { stamp, useOrigin } from "@/features/eleves/piece-request-panel";
import { MailboxSelect, useMailbox } from "@/features/relances/mailbox-choice";
import { copyMessage, MAILBOXES, newLinkSecret, openMailbox, openOnceSaved } from "@/features/relances/message-links";
import { CompactButton, ErrorNote, useRun } from "@/features/relances/ui";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDate } from "@/lib/format";
import { QUOTE_SIGNER_LABELS } from "@/lib/quote-rules";
import { isLocalHost } from "@/lib/student-dossier";
import type { BillingDocument, QuoteInvitation, QuoteSignerRole } from "@/lib/types";
import { staffDocumentHref } from "./meta";
import { inviteSignerAction } from "./quote-actions";

export type QuoteToSend = Pick<BillingDocument, "number" | "title" | "totals" | "validUntil"> & {
  version: number;
  clientName: string;
  schoolName: string;
  /** The school's own mailbox, for Gmail to open the right account. */
  mailAddress: string | null;
  signers: Array<{ role: QuoteSignerRole; name: string; signed: boolean }>;
  invitations: QuoteInvitation[];
};

type Done = { tone: "success" | "danger"; text: string };

function messageOf(q: QuoteToSend, signer: { role: QuoteSignerRole; name: string }, url: string, until: string, local: boolean): string {
  const whose = signer.role === "eleve" ? "Votre devis" : `Le devis de ${q.clientName}`;
  return [
    `Bonjour ${signer.name},`,
    `${whose} ${q.number} est prêt : ${q.title}, ${formatCurrency(toEuros(q.totals.totalTtc))} TTC.`,
    `Lisez-le en entier, puis signez-le en ligne, sans compte ni mot de passe :\n${url}`,
    `Ce lien est personnel et reste ouvert jusqu’au ${formatDate(until)}.${local ? " Lien de démonstration : il ne s’ouvre que sur l’ordinateur de l’auto-école." : ""}`,
    `À bientôt,\n${q.schoolName}`,
  ].join("\n\n");
}

function Invitation({ quote: q, signer, invitation, origin, onClose }: { quote: QuoteToSend; signer: QuoteToSend["signers"][number]; invitation: QuoteInvitation; origin: string; onClose: () => void }) {
  const id = useId();
  const router = useRouter();
  const mailbox = useMailbox();
  const { pending, error, run } = useRun();
  const [secret, setSecret] = useState(newLinkSecret);
  const [typed, setTyped] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLTextAreaElement>(null);

  const { link, until, fileEmail } = invitation;
  const email = typed ?? invitation.email;
  const path = link?.path ?? `/devis/${secret}`;
  const url = `${origin}${path}`;
  const local = isLocalHost(new URL(origin).host);
  const text = messageOf(q, signer, url, until, local);

  /** Records the link displayed, then tells what was done, never that something left. */
  async function record(how: "email" | "copie" | "lien") {
    const result = await inviteSignerAction(q.number, { role: signer.role, version: q.version, token: path.slice("/devis/".length), how, email });
    if (!result.ok) {
      const wrong = "fieldErrors" in result ? result.fieldErrors?.email : undefined;
      setEmailError(wrong ?? null);
      if (wrong) field.current?.focus();
      else router.refresh();
    }
    return result;
  }
  function start() {
    setDone(null);
    setEmailError(null);
  }
  const finish = (next: Done) => {
    setSecret(newLinkSecret());
    setDone(next);
  };
  const byHand = (what: string): Done => {
    preview.current?.focus();
    preview.current?.select();
    return { tone: "danger", text: `Votre navigateur refuse la copie : ${what} avec Ctrl + C ou par un appui long.` };
  };

  function prepareMail() {
    start();
    const subject = `Devis ${q.number} à signer · ${q.schoolName}`;
    run(() => openMailbox(mailbox, () => record("email"), ({ data }) => MAILBOXES[mailbox].href({ to: [data.email], subject, body: text }, q.mailAddress)), ({ opened }) =>
      finish(opened
        ? { tone: "success", text: "E-mail préparé dans votre messagerie : relisez-le, puis envoyez-le vous-même." }
        : { tone: "danger", text: "Votre navigateur a bloqué l’ouverture de la messagerie : autorisez les fenêtres de ce site, ou copiez le message." }));
  }
  function copy(how: "copie" | "lien") {
    start();
    // During the click, or the browser refuses.
    const copied = copyMessage(how === "copie" ? text : url);
    run(() => record(how), () => finish(!copied ? byHand(how === "copie" ? "le message est sélectionné, copiez-le" : "le lien est dans le message sélectionné, copiez-le")
      : { tone: "success", text: how === "copie" ? "Message copié : collez-le dans un e-mail, un SMS ou WhatsApp." : "Lien copié." }));
  }
  function openView() {
    start();
    run(() => openOnceSaved(() => record("lien"), () => url), ({ opened }) => finish(opened
      ? { tone: "success", text: "Vue de l’élève ouverte dans un nouvel onglet. Sa signature s’affichera ici sans recharger." }
      : { tone: "danger", text: "Votre navigateur a bloqué le nouvel onglet : autorisez les fenêtres de ce site, ou copiez le lien." }));
  }

  const unknown = !email.trim();
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); prepareMail(); }}>
      <div className="grid gap-x-5 gap-y-3 lg:grid-cols-2">
        <div className="min-w-0 space-y-3 text-[13px]">
          <div>
            <label htmlFor={`${id}-email`} className="text-sm font-semibold text-ink">E-mail de {signer.name}</label>
            <input
              ref={field} id={`${id}-email`} type="email" autoComplete="off" value={email} onChange={(e) => { setTyped(e.target.value); setEmailError(null); }}
              aria-invalid={emailError ? true : undefined} aria-describedby={`${id}-email-aide`} placeholder="prenom.nom@exemple.fr" className={cn(inputStyles, "mt-1")}
            />
            <p id={`${id}-email-aide`} className={cn("mt-1 text-xs", emailError ? "font-semibold text-danger" : unknown ? "font-semibold text-warning" : "text-ink-muted")}>
              {emailError ?? (unknown ? "Aucune adresse dans la fiche : saisissez-la, ou copiez le message."
                : email.trim() === fileEmail ? "Adresse de la fiche."
                  : fileEmail ? <>Pour ce message seulement : la fiche garde {fileEmail}. <button type="button" className="font-semibold text-brand underline underline-offset-2" onClick={() => { setTyped(fileEmail); setEmailError(null); }}>Reprendre celle de la fiche</button></>
                    : "Pour ce message seulement : la fiche n’est pas modifiée.")}
            </p>
          </div>
          <div>
            <span className="text-sm font-semibold text-ink">Canal</span>
            <div className="mt-1 flex flex-wrap items-center gap-2"><span className="text-ink">E-mail, avec</span><MailboxSelect /></div>
            <p className="mt-1 text-xs text-ink-muted">Rien ne part tout seul : l’e-mail s’ouvre rempli, vous l’envoyez. Pour un SMS, copiez le message.</p>
          </div>
          <dl className="space-y-1 rounded-lg bg-subtle px-3 py-2 text-ink">
            {([
              ["Lien", link ? `créé le ${stamp(link.createdAt)}` : "pas encore créé"],
              ["Durée de validité", `jusqu’au ${formatDate(until)}`],
              ["Message", link?.preparedAt ? `préparé le ${stamp(link.preparedAt)}` : "pas encore préparé"],
              ["Page du signataire", link?.openedAt ? `ouverte le ${stamp(link.openedAt)}` : "pas encore ouverte"],
              ["Accord", "en attente"],
            ] as const).map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-x-3"><dt className="text-ink-muted">{label}</dt><dd className="font-semibold">{value}</dd></div>)}
          </dl>
          <div className="flex flex-wrap gap-1.5">
            <CompactButton disabled={pending} onClick={openView}><Eye className="size-3.5" aria-hidden />Ouvrir la vue élève de démonstration</CompactButton>
            <CompactButton disabled={pending} onClick={() => copy("lien")}><Link2 className="size-3.5" aria-hidden />Copier le lien de démonstration</CompactButton>
          </div>
          <p className="text-xs text-ink-muted">{local ? "Lien local : il ne s’ouvre que sur cet ordinateur. Pour signer sur un autre appareil, l’application doit être en ligne." : "Ce lien s’ouvre sur tout appareil. Qui le possède peut signer : ne le donnez qu’au signataire."}</p>
        </div>
        <div className="min-w-0">
          <label htmlFor={`${id}-message`} className="text-sm font-semibold text-ink">Aperçu du message</label>
          <textarea ref={preview} id={`${id}-message`} readOnly value={text} rows={15} className={cn(inputStyles, "mt-1 h-auto! resize-none bg-subtle! py-2 leading-[1.45] field-sizing-content")} />
        </div>
      </div>
      <div className={cn(PINNED_ACTIONS, "mt-3 max-sm:[&>button]:flex-1")}>
        {error && !emailError && <div className="basis-full"><ErrorNote>{error}</ErrorNote></div>}
        {done && <p role="status" className={cn("basis-full rounded-lg px-3 py-2 text-[13px]", done.tone === "success" ? "bg-success-soft text-brand" : "bg-danger-soft text-danger")}>{done.text}</p>}
        <CompactButton onClick={onClose}>Fermer</CompactButton>
        <CompactButton disabled={pending} onClick={() => copy("copie")}><Copy className="size-3.5" aria-hidden />Copier le message</CompactButton>
        <CompactButton type="submit" tone="green" disabled={pending}>{pending ? "Préparation…" : <>Préparer l’e-mail<ExternalLink className="size-3.5" aria-hidden /></>}</CompactButton>
      </div>
    </form>
  );
}

/** Open while the address of the page says `?envoyer=1`. */
export function QuoteSendDialog({ quote: q }: { quote: QuoteToSend }) {
  const router = useRouter();
  const origin = useOrigin();
  const [open, setOpen] = useState(true);
  const [role, setRole] = useState<QuoteSignerRole | null>(null);
  const invitation = q.invitations.find((i) => i.role === role) ?? q.invitations.at(0);
  const signer = q.signers.find((s) => s.role === invitation?.role);
  const over = !invitation;
  const close = () => {
    setOpen(false);
    router.replace(staffDocumentHref(q.number), { scroll: false });
  };
  // The last signature arrived while the window was open: the quote itself says it better.
  const closeOver = useRef(close);
  useEffect(() => { closeOver.current = close; });
  useEffect(() => { if (over) closeOver.current(); }, [over]);

  return (
    <Dialog
      open={open && !over} onClose={close} pinned title="Envoyer pour signature"
      description={`Devis ${q.number} · version ${q.version} · ${q.clientName} · ${formatCurrency(toEuros(q.totals.totalTtc))} TTC${q.validUntil ? ` · valable jusqu’au ${formatDate(q.validUntil)}` : ""}`}
      className="sm:max-w-[60rem]! backdrop:bg-[#0c2b27]/55 backdrop:backdrop-blur-[3px]"
    >
      <fieldset className="mb-3">
        <legend className="mb-1 text-sm font-semibold text-ink">{q.signers.length > 1 ? "Signataires requis : un lien chacun" : "Signataire requis"}</legend>
        <div className="flex flex-wrap gap-2">
          {q.signers.map((s) => (
            <label key={s.role} className={cn("flex min-h-(--button-height) items-center gap-2 rounded-xl border px-3 text-[13px]", s.role === invitation?.role ? "border-brand bg-brand-soft/60" : "border-line-strong", s.signed ? "text-ink-muted" : "cursor-pointer")}>
              <input type="radio" name="signataire" className="size-4 accent-brand" disabled={s.signed} checked={s.role === invitation?.role} onChange={() => setRole(s.role)} />
              <span><strong className="font-semibold">{s.name}</strong> · {QUOTE_SIGNER_LABELS[s.role]}{s.signed && " · a signé"}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {origin && invitation && signer && <Invitation key={invitation.role} quote={q} signer={signer} invitation={invitation} origin={origin} onClose={close} />}
    </Dialog>
  );
}
