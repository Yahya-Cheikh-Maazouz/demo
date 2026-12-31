// « Contrat de formation » card of the staff student file (C2 / C9): where the contract stands —
// to create, draft with its completeness, to sign with the signatures collected, or signed and
// sealed with its fingerprint, formula, total and avenants. Needs "contrats.gerer" (nothing
// otherwise). Reads the session: render it inside <Suspense> (StudentContractCardSkeleton).

import { CircleCheck, Clock, Download, Eye, FilePen, FileSignature, Fingerprint, PenLine } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { FileActions, FormerFiles } from "@/features/eleves/file-actions";
import { compact } from "@/features/relances/compact";
import { getContract } from "@/lib/api/contrats";
import { getStaffUser } from "@/lib/api/gestion";
import { getJoinedCopies } from "@/lib/api/student-files";
import { isReadOnly } from "@/lib/api/subscription-status";
import { toEuros } from "@/lib/billing-amounts";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDate, formatTime } from "@/lib/format";
import { drivingDetail } from "@/lib/quote-rules";
import { can } from "@/lib/permissions";
import { studentFileHref } from "@/lib/student-dossier";
import type { ContractStatus, PieceVersion, StudentContractSummary } from "@/lib/types";
import { contractAmendmentHref, contractDocumentHref, contractHref, CONTRACT_STATUS_META } from "../meta";
import { SIGNER_ROLE_LABELS } from "../signature/signer-card";
import { CreateContractForm } from "./create-contract-form";

export const CONTRACT_CARD_ANCHOR = "contrat";

export async function StudentContractCard({ studentId, summary, archived }: { studentId: string; summary: StudentContractSummary; archived: boolean }) {
  const [user, readOnly] = await Promise.all([getStaffUser(), isReadOnly()]);
  if (!can(user, "contrats.gerer")) return null;
  const detail = summary.contractId ? await getContract(summary.contractId) : null;
  const contract = detail?.contract ?? null;
  const copies = contract ? await getJoinedCopies(studentId, [contract.id, ...contract.amendments.map((a) => a.id)]) : {};
  const files = (id: string, label: string, status: ContractStatus, ready?: boolean, annex?: boolean) => <PaperFiles ready={ready} annex={annex} studentId={studentId} id={id} label={label} status={status} copies={copies[id] ?? []} canSend={can(user, "eleves.gerer") && !archived && !readOnly} />;

  return (
    <Card id={CONTRACT_CARD_ANCHOR} className="scroll-mt-24 rounded-2xl">
      <CardHeader compact
        title="Contrat de formation"
        icon={<FileSignature className="size-5" aria-hidden />}
        description={contract ? `Contrat d'enseignement de la conduite · ${contract.reference}` : "Contrat d'enseignement de la conduite"}
        action={
          contract && (
            <Badge tone={CONTRACT_STATUS_META[contract.status].tone} icon={CONTRACT_STATUS_META[contract.status].icon}>
              {CONTRACT_STATUS_META[contract.status].label}
            </Badge>
          )
        }
      />
      <CardBody className="space-y-3 px-3 py-3 staff:lg:px-3 staff:lg:py-3">
        {!contract ? (
          <div className="flex flex-col gap-3 rounded-xl border border-dashed border-line-strong p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-ink-muted">
              Aucun contrat pour l&apos;instant. Une fois l&apos;évaluation faite et le devis signé, préparez-le en 6 étapes, puis faites-le signer sur place ou à distance.
            </p>
            {!archived && !readOnly && <CreateContractForm studentId={studentId} className="shrink-0" />}
          </div>
        ) : contract.status === "brouillon" ? (
          <>
            <div>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold text-ink">Complétude</span>
                <span className="font-bold text-ink tabular-nums">{contract.completeness.percent} %</span>
              </div>
              <div
                role="progressbar"
                aria-label="Complétude du contrat"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={contract.completeness.percent}
                className="mt-1.5 h-2 overflow-hidden rounded-full bg-subtle"
              >
                <div className="h-full rounded-full bg-brand" style={{ width: `${contract.completeness.percent}%` }} />
              </div>
            </div>
            {!contract.completeness.complete && (
              <p className="text-sm text-ink-muted">
                Reste à compléter :{" "}
                {contract.completeness.rubrics
                  .filter((r) => r.applicable && !r.complete)
                  .map((r) => r.label)
                  .join(", ")}
                .
              </p>
            )}
            <Summary formula={contract.formula?.name ?? null} hours={contract.formula && drivingDetail(contract.formula.lines)} total={contract.formula?.totals.totalTtc ?? null} />
            <ButtonLink href={contractHref(contract.id)} icon={<PenLine className="size-4" aria-hidden />}>
              Reprendre le contrat
            </ButtonLink>
          </>
        ) : contract.status === "a_signer" ? (
          <>
            <Summary formula={contract.formula?.name ?? null} hours={contract.formula && drivingDetail(contract.formula.lines)} total={contract.formula?.totals.totalTtc ?? null} />
            <ul className="space-y-1.5" aria-label="Signatures">
              {contract.signers.map((s) => (
                <li key={s.role} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-subtle px-3 py-2 text-sm">
                  <span>
                    <span className="font-semibold text-ink">{SIGNER_ROLE_LABELS[s.role]}</span>
                    <span className="text-ink-muted"> · {s.name}</span>
                  </span>
                  {s.signature ? (
                    <Badge tone="success" icon={CircleCheck}>
                      Signé
                    </Badge>
                  ) : (
                    <Badge tone="warning" icon={Clock}>
                      {s.remoteRequest ? (s.remoteRequest.expired ? "Lien expiré" : "Demandée à distance") : "En attente"}
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
            <ButtonLink href={contractHref(contract.id, "signatures")} icon={<FilePen className="size-4" aria-hidden />}>
              Faire signer le contrat
            </ButtonLink>
          </>
        ) : contract.status === "signe_verrouille" ? (
          <>
            {contract.seal && (
              <p className="text-sm text-ink-muted">
                Signé et verrouillé le{" "}
                <time dateTime={contract.seal.sealedAt} className="font-semibold text-ink">
                  {formatDate(contract.seal.sealedAt)} à {formatTime(contract.seal.sealedAt)}
                </time>
                . Le forfait et l&apos;échéancier de l&apos;élève suivent ce contrat.
              </p>
            )}
            <Summary formula={contract.formula?.name ?? null} hours={contract.formula && drivingDetail(contract.formula.lines)} total={contract.formula?.totals.totalTtc ?? null} />
            {contract.seal && (
              <p className="flex items-center gap-2 text-sm text-ink-muted">
                <Fingerprint className="size-4 shrink-0 text-ink-subtle" aria-hidden />
                <span>
                  Empreinte SHA-256 <span className="font-mono text-xs text-ink">{contract.seal.sha256.slice(0, 16)}…</span>
                  {contract.seal.verified ? " · vérifiée" : " · ne correspond plus"}
                </span>
              </p>
            )}
            {contract.amendments.length > 0 && (
              <ul className="space-y-1.5" aria-label="Avenants">
                {contract.amendments.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-subtle px-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="font-semibold text-ink tabular-nums">{a.reference}</span>
                      <span className="text-ink-muted"> · {a.reason}</span>
                    </span>
                    <span className="text-xs font-semibold text-ink-muted">{CONTRACT_STATUS_META[a.status].label}</span>
                    {files(a.id, `Avenant ${a.reference}`, a.status, a.status === "a_signer" || a.status === "signe_verrouille")}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <ButtonLink href={contractDocumentHref(contract.id)} icon={<Eye className="size-4" aria-hidden />}>
                Voir le contrat
              </ButtonLink>
              {detail?.can.proposeAmendment && (
                <ButtonLink href={contractAmendmentHref(contract.id)} variant="secondary">
                  Proposer un avenant
                </ButtonLink>
              )}
            </div>
          </>
        ) : null}
        {contract && files(contract.id, `Contrat ${contract.reference}`, contract.status, true, contract.evaluationSheet !== null)}
      </CardBody>
    </Card>
  );
}

const LOCKED: Record<ContractStatus, string | null> = {
  brouillon: "Document en préparation : un exemplaire signé se joint une fois le document à signer.",
  a_signer: null,
  signe_verrouille: "Document signé et verrouillé : toute modification passe par un avenant.",
  annule: "Document annulé.",
};

/** The document as recorded, and the paper copies joined to it: a copy never changes the document nor its status. */
function PaperFiles({ studentId, id, label, status, copies, canSend, ready = true, annex = false }: { studentId: string; id: string; label: string; status: ContractStatus; copies: PieceVersion[]; canSend: boolean; ready?: boolean; annex?: boolean }) {
  return (
    <div className="basis-full">
      <div className="flex flex-wrap items-center gap-1.5">
        <FileActions
          studentId={studentId} documentId={id} label={label} current={copies[0]?.id ?? null} locked={canSend ? LOCKED[status] : undefined}
          download={ready ? { href: studentFileHref(studentId, id), name: `${label}.pdf` } : null} why="Avenant en préparation : aucun document à télécharger."
        />
        {annex && (
          <a href={`${studentFileHref(studentId, id)}?partie=annexe`} download aria-label={`Télécharger l'annexe d'évaluation : ${label}`} className={compact()}>
            <Download className="size-3.5" aria-hidden />Annexe d&apos;évaluation
          </a>
        )}
      </div>
      <FormerFiles studentId={studentId} documentId={id} files={copies} title="Exemplaires joints" />
    </div>
  );
}

/** Also in the « Devis » card. */
export function Summary({ formula, hours, total }: { formula: string | null; hours: string | null; total: number | null }) {
  return (
    <dl className={cn("grid gap-2 rounded-xl border border-line p-3 text-sm sm:grid-cols-3")}>
      <div className="min-w-0">
        <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Formule</dt>
        <dd className="mt-0.5 font-semibold text-ink">{formula ?? <span className="font-medium text-ink-subtle italic">À choisir</span>}</dd>
      </div>
      <div>
        <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Conduite</dt>
        <dd className="mt-0.5 font-semibold text-ink tabular-nums">{hours ?? "—"}</dd>
      </div>
      <div>
        <dt className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Total TTC</dt>
        <dd className="mt-0.5 font-bold text-ink tabular-nums">{total !== null ? formatCurrency(toEuros(total)) : "—"}</dd>
      </div>
    </dl>
  );
}

export function StudentContractCardSkeleton({ label = "Chargement du contrat…" }: { label?: string }) {
  return (
    <Card>
      <LoadingLabel>{label}</LoadingLabel>
      <div className="flex items-start gap-3 px-5 pt-5">
        <Skeleton className="size-9 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
      </div>
      <div className="space-y-3 px-5 py-5">
        <Skeleton className="h-16 rounded-2xl" />
        <Skeleton className="h-(--button-height) w-48 rounded-xl" />
      </div>
    </Card>
  );
}
