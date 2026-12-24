// The training contracts in the student's « Mes documents » and in the parent's documents (C9):
// signed ones (with their avenants), and those waiting for the reader's remote signature, which
// lead to « Lire et signer le contrat ». Server components; render inside <Suspense>.

import { CircleCheck, Clock, Download, Eye, FilePen, FileSignature, Lock, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { TONE_SOFT, type Tone } from "@/components/ui/tone";
import { getMyContracts } from "@/lib/api/eleve";
import { getChildContracts } from "@/lib/api/parent";
import { cn } from "@/lib/cn";
import { CONTRACT_STATUS_LABELS } from "@/lib/contract-rules";
import { formatCurrency, formatDate } from "@/lib/format";
import type { ClientContract } from "@/lib/types";
import { AMENDMENT_KIND_LABELS, amendmentAnchor, parentContractHref, pendingAmendmentOf, studentContractHref } from "./meta";

type Href = (id: string, options?: { print?: boolean; anchor?: string }) => string;

type EntryState = { label: string; tone: Tone; icon: LucideIcon; detail: string | null };

const day = (iso: string) => formatDate(iso);

function stateOf(contract: ClientContract): EntryState {
  const mine = contract.mySignature;
  const amendment = pendingAmendmentOf(contract);
  if (mine?.canSign) {
    const signer = (amendment ? amendment.signers : contract.signers).find((s) => s.role === mine.role);
    const sentAt = signer?.remoteRequest?.sentAt;
    return {
      label: amendment ? "Avenant à signer" : "À signer",
      tone: "warning",
      icon: FilePen,
      detail: `${amendment ? `Avenant ${amendment.reference} : votre signature est attendue` : "Votre signature est attendue"}${sentAt ? ` depuis le ${day(sentAt)}` : ""}.`,
    };
  }
  if (mine?.expired) {
    return { label: "Lien expiré", tone: "warning", icon: Clock, detail: "Votre signature est attendue : demandez un nouveau lien à l'auto-école." };
  }
  if (contract.status === "a_signer") {
    const given = contract.signers.filter((s) => s.signature).length;
    return {
      label: "Signatures en cours",
      tone: "info",
      icon: Clock,
      detail: `Vous avez signé. ${given} signature${given > 1 ? "s" : ""} sur ${contract.signers.length} : il sera verrouillé à la dernière.`,
    };
  }
  return {
    label: CONTRACT_STATUS_LABELS.signe_verrouille,
    tone: "success",
    icon: Lock,
    detail: contract.seal ? `Scellé le ${day(contract.seal.sealedAt)}.` : null,
  };
}

/** Total TTC of the contract and its signed avenants (cents), null without a formula. */
function totalOf(contract: ClientContract): number | null {
  if (!contract.formula) return null;
  return contract.amendments.filter((a) => a.status === "signe_verrouille").reduce((sum, a) => sum + a.totals.totalTtc, contract.formula.totals.totalTtc);
}

function ContractEntry({ contract, hrefOf }: { contract: ClientContract; hrefOf: Href }) {
  const state = stateOf(contract);
  const amendment = pendingAmendmentOf(contract);
  const total = totalOf(contract);
  const signed = contract.status === "signe_verrouille";
  const facts = [contract.formula?.name, total !== null ? `${formatCurrency(total / 100)} TTC` : null].filter(Boolean).join(" · ");
  const signedAmendments = contract.amendments.filter((a) => a.status === "signe_verrouille");
  return (
    <li className="flex gap-3 py-4 first:pt-0 last:pb-0">
      <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", TONE_SOFT[state.tone])}>
        <FileSignature className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="min-w-0 font-semibold text-ink">Contrat d&apos;enseignement de la conduite</h3>
          <Badge tone={state.tone} icon={state.icon}>
            <span className="sr-only">Statut : </span>
            {state.label}
          </Badge>
        </div>
        <p className="mt-0.5 text-sm text-ink-muted">
          <span className="font-semibold whitespace-nowrap text-ink tabular-nums">{contract.reference}</span>
          {facts && <> · {facts}</>}
        </p>
        {state.detail && <p className="mt-0.5 text-sm text-ink-muted">{state.detail}</p>}
        {signedAmendments.length > 0 && (
          <ul aria-label={`Avenants du contrat ${contract.reference}`} className="mt-1.5 space-y-0.5 text-sm text-ink-muted">
            {signedAmendments.map((a) => (
              <li key={a.id} className="flex items-start gap-1.5">
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <span>
                  <Link href={hrefOf(contract.id, { anchor: amendmentAnchor(a.reference) })} className="font-semibold text-ink underline-offset-2 hover:underline">
                    Avenant {a.reference}
                  </Link>{" "}
                  · {AMENDMENT_KIND_LABELS[a.kind]} · signé
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {contract.mySignature?.canSign ? (
            <ButtonLink
              href={hrefOf(contract.id, amendment ? { anchor: amendmentAnchor(amendment.reference) } : {})}
              icon={<FilePen className="size-4" aria-hidden />}
            >
              {amendment ? "Lire et signer l'avenant" : "Lire et signer le contrat"}
            </ButtonLink>
          ) : (
            <ButtonLink href={hrefOf(contract.id)} variant="secondary" icon={<Eye className="size-4" aria-hidden />}>
              Voir le contrat
            </ButtonLink>
          )}
          {signed && (
            <ButtonLink href={hrefOf(contract.id, { print: true })} variant="ghost" icon={<Download className="size-4" aria-hidden />}>
              Télécharger
              <span className="sr-only"> le contrat {contract.reference}</span>
            </ButtonLink>
          )}
        </div>
      </div>
    </li>
  );
}

function ContractEntries({ contracts, hrefOf }: { contracts: ClientContract[]; hrefOf: Href }) {
  return (
    <ul className="divide-y divide-line">
      {contracts.map((contract) => (
        <ContractEntry key={contract.id} contract={contract} hrefOf={hrefOf} />
      ))}
    </ul>
  );
}

/** « Mon contrat de formation » (student space). Render inside a <Card> and <Suspense>. */
export async function StudentContracts() {
  const contracts = await getMyContracts();
  return (
    <CardBody>
      {contracts.length === 0 ? (
        <EmptyState
          icon={FileSignature}
          title="Pas encore de contrat"
          description="Votre auto-école prépare votre contrat de formation : il apparaîtra ici dès qu'il sera prêt à signer."
          className="py-4"
        />
      ) : (
        <ContractEntries contracts={contracts} hrefOf={(id, options) => studentContractHref(id, options)} />
      )}
    </CardBody>
  );
}

/** The child's contracts (parent space), in their own card; nothing when the child cannot be shown. Render inside <Suspense>. */
export async function ChildContractsCard({ child }: { child: string | null }) {
  const data = await getChildContracts(child);
  if (!data) return null;
  const { firstName } = data.child;
  return (
    <Card className="mb-6">
      <CardHeader
        title={`Contrat de formation de ${firstName}`}
        description={`Signé par l'auto-école, ${firstName} et vous, en qualité de représentant légal.`}
        icon={<FileSignature className="size-5" aria-hidden />}
      />
      <CardBody>
        {data.contracts.length === 0 ? (
          <EmptyState
            icon={FileSignature}
            title="Pas encore de contrat"
            description={`L'auto-école prépare le contrat de ${firstName} : il apparaîtra ici dès qu'il sera prêt à signer.`}
            className="py-4"
          />
        ) : (
          <ContractEntries contracts={data.contracts} hrefOf={(id, options) => parentContractHref(id, child, options)} />
        )}
      </CardBody>
    </Card>
  );
}

export function ContractEntriesSkeleton() {
  return (
    <CardBody>
      <LoadingLabel>Chargement du contrat…</LoadingLabel>
      <div className="flex gap-3">
        <Skeleton className="size-(--button-height) shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <Skeleton className="h-5 w-64 max-w-full" />
          <Skeleton className="mt-1.5 h-4 w-48 max-w-full" />
          <Skeleton className="mt-3 h-(--button-height) w-44 rounded-xl" />
        </div>
      </div>
    </CardBody>
  );
}

export function ChildContractsCardSkeleton() {
  return (
    <Card className="mb-6">
      <div className="p-5">
        <Skeleton className="h-6 w-64 max-w-full" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      </div>
      <ContractEntriesSkeleton />
    </Card>
  );
}
