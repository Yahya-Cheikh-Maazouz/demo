import { ArrowRight, ReceiptText } from "lucide-react";
import Link from "next/link";
import { formatDate, formatHours } from "@/lib/format";
import type { EvaluationStudentQuote } from "@/lib/types";

const linkClass =
  "mt-1 -ml-2 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft";

const quoteHref = (number: string) => `/eleve/paiements/devis-factures/${encodeURIComponent(number)}`;

type NextStep = { text: string; link: { href: string; label: string; number?: string } | null };

/** The sentence and the link, by the state of the quote prepared from the evaluation. */
function nextStepOf(quote: EvaluationStudentQuote | null, hours: number): NextStep {
  if (!quote) {
    return {
      text: `Votre auto-école prépare votre devis à partir du forfait ${formatHours(hours)}. Vous le retrouverez dans Achats et paiements, prêt à signer.`,
      link: null,
    };
  }
  switch (quote.status) {
    case "a_signer":
    case "brouillon":
      return {
        text: `Votre devis ${quote.number} est prêt : relisez-le, puis signez-le pour lancer votre formation.`,
        link: { href: quoteHref(quote.number), label: "Voir le devis à signer", number: quote.number },
      };
    case "signe":
      return {
        text: quote.signedAt ? `Votre devis ${quote.number} est signé depuis le ${formatDate(quote.signedAt)}.` : `Votre devis ${quote.number} est signé.`,
        link: { href: quoteHref(quote.number), label: "Voir mon devis", number: quote.number },
      };
    case "refuse":
    case "expire":
      return {
        text: `Votre devis ${quote.number} n'est plus valable : votre auto-école vous en proposera un nouveau.`,
        link: { href: "/eleve/paiements#devis-factures", label: "Voir mes devis" },
      };
  }
}

/**
 * « Prochaine étape » once the sheet is signed, by the state of the quote the school prepared
 * from the evaluation (`quote`, from the API: never another quote of the student): being
 * prepared from the package (or the hours retained), ready to sign, signed, or no longer valid.
 */
export function NextStepNote({ quote, hours }: { quote: EvaluationStudentQuote | null; hours: number }) {
  const { text, link } = nextStepOf(quote, hours);
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
        <ReceiptText className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <h2 className="font-bold text-ink">Prochaine étape</h2>
        <p className="mt-0.5 text-sm text-ink-muted">{text}</p>
        {link && (
          <Link href={link.href} className={linkClass}>
            {link.label}
            {link.number && <span className="sr-only"> : {link.number}</span>}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
    </div>
  );
}
