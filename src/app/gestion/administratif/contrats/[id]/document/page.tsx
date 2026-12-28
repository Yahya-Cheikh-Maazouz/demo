import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { Ban, FilePen, FilePlus2, PenLine, ShieldAlert, UserRound } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { PrintButton } from "@/components/ui/print-button";
import { Skeleton } from "@/components/ui/skeleton";
import { AutoPrint } from "@/features/administratif/devis/auto-print";
import { ContractDocument, ContractDocumentSkeleton } from "@/features/contrats/document/contract-document";
import { ContractBackLink, ContractPage } from "@/features/contrats/document/contract-page";
import { contractFileName } from "@/features/contrats/document/meta";
import { CONTRACT_ID_PATTERN, CONTRACTS_PATH, contractAmendmentHref, contractHref, rubricAnchor } from "@/features/contrats/meta";
import { getContract } from "@/lib/api/contrats";
import { getStaffUser } from "@/lib/api/gestion";
import { buildContractDocument } from "@/lib/contract-document";
import { formatDate, formatTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { ContractDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Contrat d'enseignement" };

type Props = PageProps<"/gestion/administratif/contrats/[id]/document">;

/** The contract, or null without the right; notFound() when it is not one of this school's. */
const loadDetail = cache(async (id: string): Promise<ContractDetail | null> => {
  const user = await getStaffUser();
  if (!can(user, "contrats.gerer")) return null;
  if (!CONTRACT_ID_PATTERN.test(id)) notFound();
  const detail = await getContract(id);
  if (!detail) notFound();
  return detail;
});

/** What the document is waiting for, above it (never printed). */
function StatusNotice({ detail }: { detail: ContractDetail }) {
  const { contract } = detail;
  if (contract.status === "brouillon") {
    const missing = contract.completeness.rubrics.filter((r) => r.applicable && !r.complete);
    return (
      <Alert
        tone="warning"
        icon={PenLine}
        title={`Aperçu du brouillon · complet à ${contract.completeness.percent} %`}
        action={
          detail.can.edit ? (
            <ButtonLink href={contractHref(contract.id)} variant="secondary" icon={<PenLine className="size-4" aria-hidden />}>
              Reprendre le contrat
            </ButtonLink>
          ) : undefined
        }
      >
        Le filigrane « Brouillon » reste jusqu&apos;à la dernière signature.
        {missing.length > 0 && (
          <>
            {" "}
            À compléter :{" "}
            {missing.map((rubric, i) => (
              <span key={rubric.id}>
                {i > 0 && ", "}
                <Link href={contractHref(contract.id, rubric.step, rubricAnchor(rubric.id))} className="font-semibold underline underline-offset-2">
                  {rubric.label}
                </Link>
              </span>
            ))}
            .
          </>
        )}
      </Alert>
    );
  }
  if (contract.status === "a_signer") {
    const given = contract.signers.filter((s) => s.signature).length;
    return (
      <Alert
        tone="info"
        icon={FilePen}
        title={`En attente de signatures · ${given} sur ${contract.signers.length}`}
        action={
          <ButtonLink href={contractHref(contract.id, "signatures")} variant="secondary" icon={<FilePen className="size-4" aria-hidden />}>
            Faire signer le contrat
          </ButtonLink>
        }
      >
        Le contenu est figé. Le contrat sera scellé (empreinte SHA-256) et verrouillé à la dernière signature.
      </Alert>
    );
  }
  if (contract.status === "annule" && contract.cancellation) {
    const c = contract.cancellation;
    return (
      <Alert tone="danger" icon={Ban} title="Contrat annulé">
        Le {formatDate(c.at)} à {formatTime(c.at)} par {c.by} : « {c.reason} ».
      </Alert>
    );
  }
  if (contract.seal && !contract.seal.verified) {
    return (
      <Alert tone="danger" icon={ShieldAlert} title="L'empreinte ne correspond plus au contenu">
        Le contenu enregistré n&apos;est plus celui qui a été signé. Contactez le support avant de remettre ce document.
      </Alert>
    );
  }
  return null;
}

async function Toolbar({ id, print }: { id: Promise<string>; print: Promise<boolean> }) {
  const detail = await loadDetail(await id);
  if (!detail) return <ContractBackLink href={CONTRACTS_PATH}>Contrats</ContractBackLink>;
  const { contract } = detail;
  const fileName = contractFileName(contract.reference);
  const pending = contract.amendments.find((a) => a.status === "brouillon" || a.status === "a_signer") ?? null;
  return (
    <>
      <ContractBackLink href={contractHref(contract.id)}>Contrat {contract.reference}</ContractBackLink>
      <div className="mb-6 space-y-4 print:hidden">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <PrintButton fileName={fileName} label="Télécharger le contrat" className="w-full sm:w-auto" />
          {contract.amendments.length > 0 && (
            <PrintButton
              fileName={`${fileName} - avenants`}
              label={`Télécharger les avenants (${contract.amendments.length})`}
              printScope="amendments"
              className="w-full sm:w-auto"
              variant="secondary"
            />
          )}
          {contract.status === "signe_verrouille" && pending && (
            <ButtonLink href={contractAmendmentHref(contract.id)} variant="secondary" icon={<FilePen className="size-4" aria-hidden />}>
              Reprendre l&apos;avenant {pending.reference.split("-").at(-1)}
            </ButtonLink>
          )}
          {detail.can.proposeAmendment && (
            <ButtonLink href={contractAmendmentHref(contract.id)} variant="secondary" icon={<FilePlus2 className="size-4" aria-hidden />}>
              Proposer un avenant
            </ButtonLink>
          )}
          <ButtonLink href={`/gestion/eleves/${contract.student.id}`} variant="ghost" icon={<UserRound className="size-4" aria-hidden />}>
            Fiche élève
          </ButtonLink>
        </div>
        <StatusNotice detail={detail} />
      </div>
      {(await print) && <AutoPrint fileName={fileName} />}
    </>
  );
}

async function Document({ id }: { id: Promise<string> }) {
  const detail = await loadDetail(await id);
  if (!detail) return <AccessDenied what="aux contrats de formation" />;
  return <ContractDocument model={buildContractDocument(detail.contract, detail.now)} status={detail.contract.status} />;
}

/** The A4 contract (C11) as the school prints or shares it, avenants included; `?imprimer=1` opens the print dialog. */
export default function ContractDocumentPage({ params, searchParams }: Props) {
  const id = params.then((p) => p.id);
  const print = searchParams.then((s) => s.imprimer === "1");
  return (
    <ContractPage className="az-acte">
      <Suspense
        fallback={
          <>
            <Skeleton className="mb-4 h-(--button-height) w-40 rounded-lg" />
            <Skeleton className="mb-6 h-(--button-height) w-full max-w-xl rounded-xl" />
          </>
        }
      >
        <Toolbar id={id} print={print} />
      </Suspense>
      <Suspense fallback={<ContractDocumentSkeleton />}>
        <Document id={id} />
      </Suspense>
    </ContractPage>
  );
}
