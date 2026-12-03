"use client";

import { useId, useState } from "react";
import { Check, Copy, MessageSquareText } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { inputStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { maskPhone } from "@/lib/format";
import type { LessonSmsReminder } from "@/lib/types";

type SmsReminderDialogProps = {
  open: boolean;
  onClose: () => void;
  /** Prepared by the API (lessonSmsAction); null while it is not loaded. */
  reminder: LessonSmsReminder | null;
};

/**
 * « Envoyer un rappel SMS » (S02): shows the text prepared by the API, a copy button and an `sms:`
 * link that opens the person's own messaging app with the text. Nothing is sent by the application.
 */
export function SmsReminderDialog({ open, onClose, reminder }: SmsReminderDialogProps) {
  const textId = useId();
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);

  function close() {
    setCopied(null);
    onClose();
  }

  async function copy() {
    if (!reminder) return;
    try {
      await navigator.clipboard.writeText(reminder.text);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Rappel SMS"
      description={
        reminder
          ? `Pour ${reminder.recipient}${reminder.phone ? ` · ${maskPhone(reminder.phone)}` : " · aucun numéro de téléphone"}`
          : undefined
      }
    >
      {reminder && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor={textId} className="text-sm font-semibold text-ink">
              Texte préparé
            </label>
            <textarea
              id={textId}
              readOnly
              rows={6}
              value={reminder.text}
              onFocus={(event) => event.currentTarget.select()}
              className={cn(inputStyles, "h-auto py-2.5 leading-relaxed")}
            />
          </div>
          <p className="text-sm text-ink-muted">
            L&apos;application n&apos;envoie rien : copiez le texte ou ouvrez-le dans votre messagerie, puis envoyez-le vous-même.
          </p>
          <p role="status" aria-live="polite" className="text-sm font-semibold empty:hidden">
            {copied === "ok" && (
              <span className="inline-flex items-center gap-1.5 text-success">
                <Check className="size-4" aria-hidden />
                Texte copié.
              </span>
            )}
            {copied === "failed" && <span className="text-danger">La copie a échoué : sélectionnez le texte puis copiez-le.</span>}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={close}>
              Fermer
            </Button>
            <Button variant="secondary" icon={<Copy className="size-4" aria-hidden />} onClick={copy}>
              Copier le texte
            </Button>
            {reminder.smsHref && (
              <a href={reminder.smsHref} className={buttonStyles()}>
                <MessageSquareText className="size-4" aria-hidden />
                Ouvrir dans Messages
              </a>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
