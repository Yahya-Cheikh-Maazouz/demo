// How a message reaches the sender's own software: the links that open it already written, and the
// copy. Nothing is sent by opening one, and none can carry a file nor a table.

import { parisTime } from "@/lib/paris-time";
import { claimLinkText, DEPOSIT_DAYS, isLocalHost, type ClaimLink } from "@/lib/student-dossier";
import type { ReminderRecipient } from "@/lib/student-reminders";

export type Mail = { to: string[]; subject: string; body: string };

/** « %20 » and not « + », which Outlook shows as typed. */
const query = (values: Record<string, string>) => Object.entries(values).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&");
/** RFC 6068: the line breaks of the body are « %0D%0A ». */
const lines = (body: string) => body.replace(/\r?\n/g, "\r\n");
const outlook = (host: string) => ({ to, subject, body }: Mail) => `https://${host}/mail/deeplink/compose?${query({ to: to.join(";"), subject, body: lines(body) })}`;

/** Where the office writes its e-mails. `account`: the school's address, for Gmail to open the right one. */
export const MAILBOXES = {
  gmail: { label: "Gmail", href: ({ to, subject, body }: Mail, account: string | null) => `https://mail.google.com/mail/?${query({ view: "cm", fs: "1", to: to.join(","), su: subject, body, ...(account && { authuser: account }) })}` },
  outlook: { label: "Outlook.com", href: outlook("outlook.live.com") },
  microsoft365: { label: "Microsoft 365", href: outlook("outlook.office.com") },
  yahoo: { label: "Yahoo Mail", href: ({ to, subject, body }: Mail) => `https://compose.mail.yahoo.com/?${query({ to: to.join(","), subject, body: lines(body) })}` },
  // Mail, Outlook, Thunderbird… or the phone's: whatever the device opens for an e-mail address.
  appareil: { label: "Autre messagerie", href: ({ to, subject, body }: Mail) => `mailto:${to.map(encodeURIComponent).join(",")}?${query({ subject, body: lines(body) })}` },
} satisfies Record<string, { label: string; href: (mail: Mail, account: string | null) => string }>;
export type Mailbox = keyof typeof MAILBOXES;
export const isMailbox = (value: unknown): value is Mailbox => typeof value === "string" && Object.hasOwn(MAILBOXES, value);

/**
 * Copies during the click: `html` for a mailbox, `text` for everything else. The `copy` event asks
 * for no permission, and is over before a new tab takes the focus. False: the browser refused.
 */
export function copyMessage(text: string, html?: string): boolean {
  let filled = false;
  const fill = (e: ClipboardEvent) => {
    e.preventDefault();
    e.clipboardData?.setData("text/plain", text);
    if (html) e.clipboardData?.setData("text/html", html);
    filled = e.clipboardData !== null;
  };
  // Safari copies nothing while nothing is selected. Next keeps the pages already seen, hidden.
  const shown = (selector: string) => [...document.querySelectorAll(selector)].findLast((x) => x.checkVisibility());
  const title = shown("dialog[open] h2") ?? shown("h2");
  if (title) getSelection()?.selectAllChildren(title);
  document.addEventListener("copy", fill, true);
  const allowed = document.execCommand("copy");
  document.removeEventListener("copy", fill, true);
  getSelection()?.removeAllRanges();
  return allowed && filled;
}

/**
 * Opens a tab once `save` has succeeded, to call during the click: the tab opens at once or the
 * browser blocks it, and closes if nothing was recorded. `opened` false: the tab was blocked.
 */
export async function openOnceSaved<R extends { ok: boolean }>(save: () => Promise<R>, hrefOf: (saved: Extract<R, { ok: true }>) => string, target: Window | null = window.open("", "_blank")): Promise<R & { opened: boolean }> {
  const tab = target;
  const close = () => { if (tab !== window) tab?.close(); };
  if (tab && tab !== window) tab.opener = null;
  try {
    const result = await save();
    if (!result.ok) close();
    else if (tab) tab.location.href = hrefOf(result as Extract<R, { ok: true }>);
    return { ...result, opened: tab !== null };
  } catch (reason) {
    close();
    throw reason;
  }
}

/** The mailbox, once the message is recorded. The device's own software needs no tab. */
export const openMailbox = <R extends { ok: boolean }>(mailbox: Mailbox, save: () => Promise<R>, hrefOf: (saved: Extract<R, { ok: true }>) => string) =>
  mailbox === "appareil" ? openOnceSaved(save, hrefOf, window) : openOnceSaved(save, hrefOf);

/** « Liste (PDF) », worded for the student. */
export const piecesListHref = (studentId: string) => `/gestion/eleves/${encodeURIComponent(studentId)}/liste-pieces?pour=eleve`;
/** No address can carry a file: the list is downloaded, to be dropped into the e-mail. */
export const downloadPiecesList = (studentId: string) => Object.assign(document.createElement("a"), { href: piecesListHref(studentId), download: "" }).click();

/** 24 random bytes in the 32 characters of an address. */
export const newLinkSecret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, "-").replace(/\//g, "_");

/** A new deposit link, and the day it closes. */
export const newDepositSecret = () => ({
  secret: newLinkSecret(),
  until: parisTime(new Date(), DEPOSIT_DAYS, 12).toISOString(),
});

/** The student's own account when they alone receive the message; a guardian cannot send files there, nor a student without an account. */
export const claimLinkOf = (origin: string, account: boolean, recipients: ReminderRecipient[], { secret, until }: ReturnType<typeof newDepositSecret>): ClaimLink =>
  account && recipients.every((r) => r.role === "eleve") ? { url: `${origin}/mes-documents`, until: null } : { url: `${origin}/depot/${secret}`, until };

/** The link under the numbered list, else before the signature, the last paragraph. A secret link is for who has no « espace élève » to go to. An address of this computer is never written: the documents are brought to the school. */
export function withClaimLink(message: string, link: ClaimLink): string {
  if (isLocalHost(new URL(link.url).host)) return link.until ? message.replace("vous en occuper dans votre espace élève ou passer", "passer") : message;
  const parts = (link.until ? message.replace("dans votre espace élève", "en ligne") : message).split("\n\n");
  const list = parts.findIndex((part) => /^1\. /m.test(part));
  parts.splice(list < 0 ? Math.max(1, parts.length - 1) : list + 1, 0, claimLinkText(link));
  return parts.join("\n\n");
}

