// « Avancement » of a quote on its page: what really happened (created, link opened, signatures,
// seal, contract), never what is only planned. Server component, screen only.

import { CircleCheck, CircleDashed, CircleX } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDate, formatDateShort } from "@/lib/format";
import { isDemoSigned, QUOTE_SIGNER_LABELS } from "@/lib/quote-rules";
import type { BillingDocument } from "@/lib/types";
import { sealWord } from "./quote-parts";

type Step = { label: string; detail: string; state: "fait" | "attente" | "echec" };

function stepsOf(doc: BillingDocument): Step[] {
  const signers = doc.signers ?? [];
  const signed = signers.filter((s) => s.signature).length;
  const declared = doc.signature?.method === "agence";
  const demo = isDemoSigned(doc);
  // What each person still to sign did with their link: prepared is not sent, opened is not signed.
  const followed = (doc.invitations ?? []).flatMap(({ role, link }) => (link ? [`${signers.length > 1 ? `${QUOTE_SIGNER_LABELS[role]} : ` : ""}${link.preparedAt ? "message préparé" : "message non préparé"}, page ${link.openedAt ? `ouverte le ${formatDateShort(link.openedAt)}` : "pas encore ouverte"}`] : []));
  const steps: Step[] = [
    doc.status === "brouillon"
      ? { label: "Création", detail: "Brouillon à terminer", state: "attente" }
      : { label: "Création", detail: `Daté du ${formatDateShort(doc.issuedAt)}, par ${doc.createdBy}`, state: "fait" },
    {
      label: "Lien de signature",
      detail: !doc.sentAt
        ? "Aucun lien créé (facultatif)"
        : doc.status !== "a_signer"
          ? `Créé le ${formatDateShort(doc.sentAt)}`
          : doc.linkOpen
            ? [`Créé le ${formatDateShort(doc.sentAt)}${doc.linkExpiresAt ? `, ouvert jusqu'au ${formatDate(doc.linkExpiresAt)}` : ""}`, ...followed].join(" · ")
            : "Révoqué ou expiré",
      state: doc.sentAt ? (doc.status === "a_signer" && !doc.linkOpen ? "echec" : "fait") : "attente",
    },
    doc.status === "refuse"
      ? { label: "Signatures", detail: doc.refusal ? `Refusé par ${doc.refusal.by} le ${formatDateShort(doc.refusal.at)}` : "Devis refusé", state: "echec" }
      : doc.status === "expire"
        ? { label: "Signatures", detail: "Validité dépassée", state: "echec" }
        : declared
          ? { label: "Signatures", detail: "Déclarées sur papier", state: "fait" }
          : { label: "Signatures", detail: doc.status === "signe" && signers.length === 0 ? "Signé" : `${signed} sur ${Math.max(signers.length, 1)}`, state: doc.status === "signe" ? "fait" : "attente" },
    { label: demo ? sealWord(doc) : "Scellé", detail: doc.seal ? `Le ${formatDateShort(doc.seal.sealedAt)}${demo ? ", sans certification" : ""}` : doc.status === "signe" ? "Sans scellé électronique" : "À la dernière signature", state: doc.seal ? (doc.seal.verified ? "fait" : "echec") : "attente" },
    { label: "Contrat", detail: doc.contract ? doc.contract.reference : doc.status === "signe" ? "À valider et préparer" : "Après la signature", state: doc.contract ? "fait" : "attente" },
  ];
  return steps;
}

const ICONS = { fait: CircleCheck, attente: CircleDashed, echec: CircleX };

export function QuoteProgress({ doc }: { doc: BillingDocument }) {
  return (
    <ol aria-label="Avancement du devis" className="grid gap-2 rounded-2xl border border-line bg-surface p-3 shadow-card sm:grid-cols-3 lg:grid-cols-5">
      {stepsOf(doc).map(({ label, detail, state }) => {
        const Icon = ICONS[state];
        return (
          <li key={label} className="flex items-start gap-2 text-sm">
            <Icon className={cn("mt-0.5 size-4 shrink-0", state === "fait" ? "text-success" : state === "echec" ? "text-danger" : "text-ink-subtle")} aria-hidden />
            <span className="min-w-0">
              <span className="block font-semibold text-ink">
                {label}
                <span className="sr-only"> : {state === "fait" ? "fait" : state === "echec" ? "arrêté" : "en attente"}</span>
              </span>
              <span className="block text-xs text-ink-muted">{detail}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
