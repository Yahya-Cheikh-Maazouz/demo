"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, CircleCheck, Hourglass, Mail, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { formatHours } from "@/lib/format";

type ConfirmationBannerProps = {
  instructorName: string;
  /** "lundi 16 novembre, 09:00 – 10:00". */
  slot: string;
  meetingPoint: string;
  /** "a_confirmer": « En attente du moniteur »; "confirme": « Confirmé » (the school does not require the instructor's confirmation). */
  status: "a_confirmer" | "confirme";
  /** Hours reserved on the credit. */
  durationHours: number;
  /** .ics download of this lesson. */
  agendaHref: string;
  /** Planning URL without ?demande=, used when the banner is dismissed. */
  dismissHref: string;
};

/**
 * Banner after a booking (/eleve/planning?demande=<lesson id>): the instructor and the slot, the
 * status, « Ajouter à mon agenda » (.ics) and the e-mail note. It takes the focus on arrival so
 * screen readers hear it, and can be dismissed (cleans the URL).
 */
export function ConfirmationBanner({ instructorName, slot, meetingPoint, status, durationHours, agendaHref, dismissHref }: ConfirmationBannerProps) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const pending = status === "a_confirmer";

  return (
    <div ref={ref} tabIndex={-1} className="mb-6 scroll-mt-24 rounded-2xl outline-none">
      <Alert
        tone="success"
        className="animate-[dialog-in_200ms_ease-out]"
        title={
          <span className="flex items-start justify-between gap-2">
            <span className="pt-0.5">
              Leçon réservée avec {instructorName} : {slot}
            </span>
            <button
              type="button"
              onClick={() => router.replace(dismissHref, { scroll: false })}
              className="-mt-2.5 -mr-2 -mb-2 flex size-11 shrink-0 items-center justify-center rounded-full text-ink-subtle hover:bg-ink/5 hover:text-ink"
              aria-label="Masquer ce message"
            >
              <X className="size-5" aria-hidden />
            </button>
          </span>
        }
        action={
          // A file download (route handler), not a page: a plain link.
          <a href={agendaHref} download className={buttonStyles({ variant: "secondary" })}>
            <CalendarPlus className="size-4" aria-hidden />
            Ajouter à mon agenda
          </a>
        }
      >
        <div className="space-y-2">
          <p className="flex flex-wrap items-center gap-2">
            <span>Statut :</span>
            {pending ? (
              <Badge tone="warning" icon={Hourglass}>
                En attente du moniteur
              </Badge>
            ) : (
              <Badge tone="success" icon={CircleCheck}>
                Confirmé
              </Badge>
            )}
          </p>
          <p>
            {pending
              ? `${instructorName} doit encore confirmer ce créneau : vous serez prévenu(e) dès sa réponse.`
              : "Votre leçon est confirmée."}{" "}
            {formatHours(durationHours)} {durationHours > 1 ? "sont réservées" : "est réservée"} sur votre crédit. Rendez-vous : {meetingPoint}.
          </p>
          <p className="flex items-start gap-2">
            <Mail className="mt-0.5 size-4 shrink-0" aria-hidden />
            Un e-mail de confirmation avec le fichier agenda (.ics) vous a été envoyé.
          </p>
        </div>
      </Alert>
    </div>
  );
}
