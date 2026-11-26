import type { ReactNode } from "react";
import { BookOpen, CirclePause, ClipboardCheck, CreditCard, FilePen, Hourglass, Phone, WalletCards, type LucideIcon } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonStyles, ButtonLink } from "@/components/ui/button";
import type { Tone } from "@/components/ui/tone";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { PURCHASE_HREF } from "@/features/paiements/links";
import type { BookingBlockCode } from "@/lib/types";

type BlockMeta = {
  title: string;
  tone: Extract<Tone, "warning" | "info" | "neutral">;
  icon: LucideIcon;
  /** The right way out, before « Contacter l'agence ». */
  action: ReactNode;
};

/** One entry per block code (exhaustive): wording of the title and the way out. The message comes from the API. */
const BLOCKS: Record<Exclude<BookingBlockCode, "lecture_seule">, BlockMeta> = {
  credit_epuise: {
    title: "Crédit d'heures insuffisant",
    tone: "warning",
    icon: WalletCards,
    action: (
      <ButtonLink href={PURCHASE_HREF} icon={<CreditCard className="size-4" aria-hidden />}>
        Recharger mon forfait
      </ButtonLink>
    ),
  },
  evaluation_a_realiser: {
    title: "Évaluation de départ à réaliser",
    tone: "info",
    icon: ClipboardCheck,
    action: (
      <ButtonLink href="/eleve/evaluation" icon={<ClipboardCheck className="size-4" aria-hidden />}>
        Passer mon évaluation
      </ButtonLink>
    ),
  },
  evaluation_a_signer: {
    title: "Fiche d'évaluation à signer",
    tone: "info",
    icon: FilePen,
    action: (
      <ButtonLink href="/eleve/evaluation" icon={<FilePen className="size-4" aria-hidden />}>
        Signer ma fiche
      </ButtonLink>
    ),
  },
  evaluation_en_attente: {
    title: "Évaluation en attente de validation par l'auto-école",
    tone: "info",
    icon: Hourglass,
    action: (
      <ButtonLink href="/eleve/evaluation" variant="secondary" icon={<ClipboardCheck className="size-4" aria-hidden />}>
        Voir mon évaluation
      </ButtonLink>
    ),
  },
  code_requis: {
    title: "Code de la route requis",
    tone: "info",
    icon: BookOpen,
    action: (
      <ButtonLink href="#cours-de-code" icon={<BookOpen className="size-4" aria-hidden />}>
        Voir les cours de code
      </ButtonLink>
    ),
  },
  formation_suspendue: {
    title: "Formation suspendue",
    tone: "neutral",
    icon: CirclePause,
    action: null,
  },
};

/**
 * Replaces the slots when the API says the student cannot book at all (`BookingMonth.blocked`):
 * its message, the right way out and the agency's phone. Read-only school space: the usual
 * ReadOnlyNotice.
 */
export function BookingBlockedNotice({ code, message, phone }: { code: BookingBlockCode; message: string; phone: string | null }) {
  if (code === "lecture_seule") {
    return (
      <ReadOnlyNotice>
        Les réservations en ligne sont suspendues pour le moment. Pour réserver une leçon, contactez votre auto-école.
      </ReadOnlyNotice>
    );
  }
  const block = BLOCKS[code];
  return (
    <Alert
      tone={block.tone}
      icon={block.icon}
      title={block.title}
      action={
        block.action || phone ? (
          <>
            {block.action}
            {phone && (
              <a href={`tel:${phone.replace(/\s/g, "")}`} className={buttonStyles({ variant: block.action ? "ghost" : "secondary" })}>
                <Phone className="size-4" aria-hidden />
                Contacter l&apos;agence
                <span className="sr-only"> au {phone}</span>
              </a>
            )}
          </>
        ) : undefined
      }
    >
      {message}
    </Alert>
  );
}
