"use client";

import { CircleHelp } from "lucide-react";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { DialogFooter } from "./dialog-rows";

const COUNTERS: ReadonlyArray<{ term: string; definition: string }> = [
  { term: "Émises ce mois", definition: "Les factures émises dans l'application depuis le 1er du mois." },
  {
    term: "En attente de réponse, rejetées ou refusées",
    definition: "Les statuts que la plateforme renverra pour chaque facture transmise. Zéro tant qu'aucune facture n'est transmise.",
  },
  { term: "Reçues à traiter", definition: "Les factures de vos fournisseurs reçues par la plateforme. « — » tant qu'elle n'est pas connectée." },
  { term: "E-reporting", definition: "Les ventes du mois à des particuliers (élèves), à vérifier avant leur transmission à l'administration." },
  {
    term: "Factures professionnelles prêtes à émettre",
    definition: "Les factures à une entreprise ou à un financeur. Zéro tant que la fiche client ne distingue pas les professionnels.",
  },
];

/** « ? » of the « Facturation électronique » card: what the counters will do once the platform is connected. */
export function EInvoicingHelp() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex size-11 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-subtle hover:text-ink"
      >
        <CircleHelp className="size-5" aria-hidden />
        <span className="sr-only">Aide : facturation électronique</span>
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Facturation électronique"
        description="Un suivi local, en attendant la connexion à SUPER PDP."
        footer={<DialogFooter onClose={() => setOpen(false)} />}
      >
        <div className="space-y-4 text-sm text-ink-muted">
          <p>
            Avec la réforme de la facturation électronique, les factures entre professionnels passent par une plateforme agréée, et les
            ventes aux particuliers sont déclarées à l&apos;administration (e-reporting). L&apos;auto-école s&apos;y raccordera par SUPER PDP.
          </p>
          <p className="rounded-2xl bg-info-soft px-4 py-3 font-semibold text-info">
            La plateforme n&apos;est pas encore connectée : rien n&apos;est envoyé ni reçu. Les compteurs sont calculés à partir des
            factures de l&apos;application.
          </p>
          <dl className="space-y-3">
            {COUNTERS.map((counter) => (
              <div key={counter.term}>
                <dt className="font-bold text-ink">{counter.term}</dt>
                <dd className="mt-0.5">{counter.definition}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Dialog>
    </>
  );
}
