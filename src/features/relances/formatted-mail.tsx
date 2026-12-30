"use client";

// An e-mail with a table. The school's own mailbox opens on the whole message in plain text, the only
// thing its address can carry; the table is copied by the same click, to be pasted over it.

import { useEffect, useRef } from "react";
import { Copy } from "lucide-react";
import { compact } from "./compact";
import { MailboxSelect, useMailbox } from "./mailbox-choice";
import { copyMessage, MAILBOXES } from "./message-links";
import { CompactButton } from "./ui";

/** « ouvert »: the table is copied, and the mailbox is open. « manuel »: the browser refused the copy, the message is selected instead. */
export type CopyOutcome = "copie" | "ouvert" | "manuel" | null;
/** Said before the click. */
export const PASTE_HINT = <>Votre messagerie s’ouvre avec le message complet, en texte. <strong className="font-bold text-ink">Pour le tableau : tout sélectionner (Ctrl + A), puis coller (Ctrl + V)</strong>. Sur Mac : ⌘ + A, ⌘ + V.</>;
export type MailToPaste = { to: string[]; subject: string; text: string; html: string; account: string | null };

/** `live`: its link works. Before the request is recorded, it would open nothing. */
export function MailPreview({ html, live = false, selected = false }: { html: string; live?: boolean; selected?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected && ref.current) getSelection()?.selectAllChildren(ref.current);
  }, [selected]);
  return (
    <div
      ref={ref} role="group" aria-label="Aperçu de l’e-mail" className="overflow-x-auto rounded-lg border border-line-strong bg-white p-3"
      onClick={live ? undefined : (e) => e.preventDefault()}
      // Written by requestMailHtml(), which escapes everything typed.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** The three steps: open the mailbox, paste the table over the text, send. */
export function MailHandOver({ mail: { to, subject, text, html, account }, outcome, onOutcome }: { mail: MailToPaste; outcome: CopyOutcome; onOutcome: (outcome: CopyOutcome) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // They replace the form, maybe scrolled down to its end: back in sight, and next for the keyboard.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "end" });
  }, []);
  const mailbox = useMailbox();
  const copy = () => onOutcome(copyMessage(text, html) ? "copie" : "manuel");
  return (
    <div ref={ref} tabIndex={-1} role="group" aria-label="Envoyer l’e-mail" className="rounded-lg border border-line bg-subtle/50 p-3 text-[13px] text-ink focus:outline-none">
      <ol className="list-decimal space-y-2 pl-4 marker:font-bold marker:text-brand">
        <li>
          {outcome === "ouvert" ? "Votre messagerie est ouverte : le message complet y est déjà écrit, en texte." : "Ouvrez votre messagerie : le message complet y est déjà écrit, en texte."}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <MailboxSelect />
            <a href={MAILBOXES[mailbox].href({ to, subject, body: text }, account)} onClick={copy} target={mailbox === "appareil" ? undefined : "_blank"} rel="noopener noreferrer" className={compact(outcome === "ouvert" ? undefined : "green")}>{outcome === "ouvert" ? "Rouvrir" : "Ouvrir la messagerie"}</a>
            <CompactButton onClick={copy}><Copy className="size-3.5" aria-hidden />Copier l’e-mail</CompactButton>
          </div>
        </li>
        <li>Pour le tableau : cliquez dans le message, <strong className="font-bold">tout sélectionner (Ctrl + A), puis coller (Ctrl + V)</strong>. Sur Mac : ⌘ + A, ⌘ + V. Il remplace le texte.</li>
        <li>Envoyez l’e-mail, puis répondez ici.</li>
      </ol>
      {outcome && outcome !== "ouvert" && (
        <p role="status" className={outcome === "copie" ? "mt-2 font-semibold text-brand" : "mt-2 font-semibold text-danger"}>
          {outcome === "copie" ? "E-mail copié avec son tableau." : "Votre navigateur refuse la copie. Pour le tableau, l’e-mail est sélectionné dans l’aperçu : copiez-le avec Ctrl + C, ou ⌘ + C sur Mac. Sinon, le texte peut partir tel quel."}
        </p>
      )}
    </div>
  );
}
