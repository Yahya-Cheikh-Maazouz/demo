"use client";

// The mailbox the office uses, chosen once on each computer: two people of a school may not have the same.

import { useSyncExternalStore } from "react";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { isMailbox, MAILBOXES, type Mailbox } from "./message-links";

/** UI preference, never a token. */
const KEY = "ae.messagerie";
/** Where the browser keeps nothing, the choice lasts as long as the page. */
let chosen: Mailbox | null = null;
function read(): Mailbox {
  try {
    const saved = localStorage.getItem(KEY);
    if (isMailbox(saved)) return saved;
  } catch {}
  return chosen ?? "gmail";
}
function choose(mailbox: Mailbox) {
  chosen = mailbox;
  try {
    localStorage.setItem(KEY, mailbox);
  } catch {}
  window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
}
function subscribe(changed: () => void) {
  window.addEventListener("storage", changed);
  return () => window.removeEventListener("storage", changed);
}

export const useMailbox = (): Mailbox => useSyncExternalStore(subscribe, read, () => "gmail");

export function MailboxSelect({ className }: { className?: string }) {
  const mailbox = useMailbox();
  return (
    <select aria-label="Ma messagerie" value={mailbox} onChange={(e) => isMailbox(e.target.value) && choose(e.target.value)} className={cn(inputStyles, "w-auto! py-0! pr-7! pl-2.5!", className)}>
      {Object.entries(MAILBOXES).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
    </select>
  );
}
