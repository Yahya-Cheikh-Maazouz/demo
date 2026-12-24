// The avenant screen (C10), /gestion/administratif/contrats/[id]/avenant[?avenant=<id>]: propose an
// avenant on a signed contract (added hours, new schedule, free lines) with the preview of what it
// changes; its draft; its signatures (same signers and same pad as the contract, face to face or
// remotely); once sealed, its seal. One avenant at a time. Reads the session: render inside
// <Suspense> (AmendmentScreenSkeleton).

import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Ban, CircleAlert, Eye, FilePlus2, Lock, UserRound } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { getContract } from "@/lib/api/contrats";
import { getStaffUser } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDate, formatHours, formatTime, dayKey } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { ContractAmendment, TrainingContract } from "@/lib/types";
import { amendmentAnchor, AMENDMENT_KIND_LABELS } from "../document/meta";
import { contractDocumentHref, contractHref, CONTRACT_STATUS_META } from "../meta";
import { SealSummary } from "../signature/seal-summary";
import { SignedSignature } from "../signature/signed-signature";
import { SignerCard } from "../signature/signer-card";
import { ClientSignatureForms, InPersonSignatureForm } from "../wizard/signer-forms";
import { CancelAmendmentButton, RevertAmendmentButton } from "./amendment-controls";
import { AmendmentForm } from "./amendment-form";
import { DeltaPreview } from "./delta-preview";
import { amendmentBase, amendmentHref, pendingAmendment, type AmendmentBase } from "./meta";

const euros = (cents: number) => formatCurrency(cents / 100);

function Panel({ eyebrow, title, description, children, aside }: { eyebrow: string; title: ReactNode; description?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section aria-labelledby="avenant-panneau-titre" className="rounded-3xl border border-line/80 bg-surface shadow-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 pt-5 pb-5 sm:px-7">
        <div className="min-w-0">
          <p className="eyebrow">{eyebrow}</p>
          <h2 id="avenant-panneau-titre" className="mt-2 text-2xl leading-tight font-extrabold tracking-[-0.03em] text-ink">
            {title}
          </h2>
          {description && <p className="mt-1.5 text-ink-muted">{description}</p>}
        </div>
        {aside}
      </header>
      <div className="space-y-8 px-5 py-6 sm:px-7 sm:py-7">{children}</div>
    </section>
  );
}

function StatusBadge({ status }: { status: ContractAmendment["status"] }) {
  const meta = CONTRACT_STATUS_META[status];
  return (
    <Badge tone={meta.tone} icon={meta.icon}>
      <span className="sr-only">Statut : </span>
      {meta.label}
    </Badge>
  );
}

function frozenPreview(amendment: ContractAmendment, base: AmendmentBase) {
  return (
    <DeltaPreview
      kind={amendment.kind}
      base={base}
      addHours={amendment.drivingHours}
      addTotal={amendment.kind === "echeancier" ? 0 : amendment.totals.totalTtc}
      schedule={amendment.payment.instalments}
    />
  );
}

/** The signers of an avenant to sign: the school's card needs « contrats.signer ». */
function AmendmentSigners({ contract, amendment, manage, signSchool }: { contract: TrainingContract; amendment: ContractAmendment; manage: boolean; signSchool: boolean }) {
  const last = amendment.signers.filter((s) => !s.signature).length === 1;
  return (
    <div className="space-y-4">
      {amendment.signers.map((signer) => {
        if (signer.signature) {
          return (
            <SignerCard key={signer.role} signer={signer}>
              <SignedSignature signature={signer.signature} signerName={signer.name} />
            </SignerCard>
          );
        }
        if (signer.role === "etablissement") {
          return signSchool ? (
            <SignerCard key={signer.role} signer={signer}>
              <InPersonSignatureForm contractId={contract.id} signer={signer} last={last} amendmentId={amendment.id} />
            </SignerCard>
          ) : (
            <SignerCard key={signer.role} signer={signer} muted>
              <p className="flex items-start gap-2 rounded-xl bg-surface px-3.5 py-3 text-sm text-ink-muted">
                <Lock className="mt-0.5 size-4 shrink-0 text-ink" aria-hidden />
                <span>
                  <strong className="font-semibold text-ink">Signature réservée.</strong> Seul le gérant (ou une personne qu&apos;il autorise) signe pour
                  l&apos;établissement. Vous pouvez recueillir les autres signatures.
                </span>
              </p>
            </SignerCard>
          );
        }
        return (
          <SignerCard key={signer.role} signer={signer} muted={!manage}>
            {manage ? (
              <ClientSignatureForms contract={contract} signer={signer} last={last} amendment={amendment} />
            ) : (
              <p className="text-sm text-ink-muted">Signature en attente.</p>
            )}
          </SignerCard>
        );
      })}
    </div>
  );
}

function SubHeading({ children, description }: { children: ReactNode; description?: ReactNode }) {
  return (
    <div>
      <h3 className="text-lg font-bold tracking-[-0.01em] text-ink">{children}</h3>
      {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
    </div>
  );
}

function CurrentAmendment({
  contract,
  amendment,
  manage,
  signSchool,
  canPropose,
  today,
}: {
  contract: TrainingContract;
  amendment: ContractAmendment;
  manage: boolean;
  signSchool: boolean;
  canPropose: boolean;
  today: string;
}) {
  const title = (
    <>
      Avenant <span className="whitespace-nowrap tabular-nums">{amendment.reference}</span>
    </>
  );
  const eyebrow = AMENDMENT_KIND_LABELS[amendment.kind];
  const documentLink = (
    <ButtonLink href={`${contractDocumentHref(contract.id)}#${amendmentAnchor(amendment.reference)}`} variant="secondary" icon={<Eye className="size-4" aria-hidden />}>
      Voir dans le contrat
    </ButtonLink>
  );
  const proposeLink = canPropose ? (
    <ButtonLink href={amendmentHref(contract.id)} variant="secondary" icon={<FilePlus2 className="size-4" aria-hidden />}>
      Proposer un nouvel avenant
    </ButtonLink>
  ) : null;

  if (amendment.status === "brouillon") {
    return (
      <Panel
        eyebrow={eyebrow}
        title={title}
        description="Brouillon : modifiable jusqu'au passage à la signature. Le contrat signé ne change pas."
        aside={<StatusBadge status={amendment.status} />}
      >
        {!amendment.completeness.complete && (
          <Alert tone="warning" title={`Complet à ${amendment.completeness.percent} %`}>
            À compléter : {amendment.completeness.missing.join(", ")}.
          </Alert>
        )}
        {manage ? (
          <>
            <AmendmentForm contractId={contract.id} amendment={amendment} base={amendmentBase(contract)} today={today} />
            <div className="border-t border-line pt-5">
              <CancelAmendmentButton contractId={contract.id} amendmentId={amendment.id} reference={amendment.reference} />
            </div>
          </>
        ) : (
          frozenPreview(amendment, amendmentBase(contract))
        )}
      </Panel>
    );
  }

  if (amendment.status === "a_signer") {
    const given = amendment.signers.filter((s) => s.signature).length;
    return (
      <Panel eyebrow={eyebrow} title={title} description={`Objet : ${amendment.reason}`} aside={<StatusBadge status={amendment.status} />}>
        <Alert tone="info" title={`${given} signature${given > 1 ? "s" : ""} sur ${amendment.signers.length}`} action={documentLink}>
          Mêmes signataires que le contrat. Chacun signe pour lui-même après avoir relu l&apos;avenant ; il est scellé (empreinte SHA-256) et ajouté au
          forfait et à l&apos;échéancier de l&apos;élève à la dernière signature.
        </Alert>
        <section aria-labelledby="avenant-changements" className="space-y-4">
          <h3 id="avenant-changements" className="text-lg font-bold tracking-[-0.01em] text-ink">
            Ce que change l&apos;avenant
          </h3>
          {frozenPreview(amendment, amendmentBase(contract))}
        </section>
        <section aria-labelledby="avenant-signataires" className="space-y-4">
          <h3 id="avenant-signataires" className="text-lg font-bold tracking-[-0.01em] text-ink">
            Signataires ({amendment.signers.length})
          </h3>
          <AmendmentSigners contract={contract} amendment={amendment} manage={manage} signSchool={signSchool} />
        </section>
        {manage && (
          <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-ink-muted">Une erreur ? Revenez au brouillon pour la corriger : les signatures données seront effacées.</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <RevertAmendmentButton contractId={contract.id} amendmentId={amendment.id} reference={amendment.reference} signed={given} />
              <CancelAmendmentButton contractId={contract.id} amendmentId={amendment.id} reference={amendment.reference} />
            </div>
          </div>
        )}
      </Panel>
    );
  }

  if (amendment.status === "signe_verrouille" && amendment.seal) {
    return (
      <Panel eyebrow={eyebrow} title={title} description={`Objet : ${amendment.reason}`} aside={<StatusBadge status={amendment.status} />}>
        <SealSummary
          seal={amendment.seal}
          reference={amendment.reference}
          actions={
            <>
              {documentLink}
              {proposeLink}
            </>
          }
        />
        <section aria-labelledby="avenant-changements" className="space-y-4">
          <SubHeading description="Appliqué au forfait et à l'échéancier de l'élève à la dernière signature.">
            <span id="avenant-changements">Ce qu&apos;a changé l&apos;avenant</span>
          </SubHeading>
          {frozenPreview(amendment, amendmentBase(contract, amendment.id))}
        </section>
        <section aria-labelledby="avenant-signatures" className="space-y-4">
          <SubHeading description="Horodatées par le serveur et comprises dans l'empreinte de l'avenant.">
            <span id="avenant-signatures">Signatures</span>
          </SubHeading>
          <div className="grid gap-4 xl:grid-cols-2">
            {amendment.signers.map((signer) => (
              <SignerCard key={signer.role} signer={signer}>
                {signer.signature && <SignedSignature signature={signer.signature} signerName={signer.name} />}
              </SignerCard>
            ))}
          </div>
        </section>
      </Panel>
    );
  }

  const cancellation = amendment.cancellation;
  return (
    <Panel eyebrow={eyebrow} title={title} description={`Objet : ${amendment.reason}`} aside={<StatusBadge status={amendment.status} />}>
      <Alert tone="danger" icon={Ban} title="Avenant abandonné" action={proposeLink ?? undefined}>
        {cancellation
          ? `Le ${formatDate(cancellation.at)} à ${formatTime(cancellation.at)} par ${cancellation.by} : « ${cancellation.reason} ». Le contrat signé n'a pas changé.`
          : "Le contrat signé n'a pas changé."}
      </Alert>
    </Panel>
  );
}

function ContractRecap({ contract, base, currentId }: { contract: TrainingContract; base: AmendmentBase; currentId: string | null }) {
  const items = [
    { label: "Élève", value: `${contract.student.firstName} ${contract.student.lastName}` },
    { label: "Formule", value: contract.formula?.name ?? "—" },
    { label: "Heures de conduite", value: formatHours(base.hours) },
    { label: "Total TTC", value: euros(base.total) },
    { label: contract.reschedulable?.depositInvoiced ? "Reste à payer, hors acompte facturé" : "Reste à payer", value: base.remaining.count > 0 ? `${euros(base.remaining.amount)} · ${base.remaining.count} échéance${base.remaining.count > 1 ? "s" : ""}` : "Tout est réglé" },
  ];
  return (
    <aside aria-label="Contrat et avenants" className="space-y-3 lg:sticky lg:top-[calc(var(--staff-bar-height)+0.75rem)]">
      <section aria-labelledby="avenant-contrat" className="rounded-3xl border border-line/80 bg-surface p-5 shadow-card">
        <p className="eyebrow">Contrat signé</p>
        <h2 id="avenant-contrat" className="mt-1.5 text-xl font-extrabold tracking-[-0.02em] text-ink tabular-nums">
          {contract.reference}
        </h2>
        {contract.seal && (
          <p className="mt-0.5 text-sm text-ink-muted">
            Scellé le {formatDate(contract.seal.sealedAt)} · empreinte {contract.seal.verified ? "vérifiée" : "non conforme"}
          </p>
        )}
        <dl className="mt-4 space-y-2.5 text-sm">
          {items.map((item) => (
            <div key={item.label} className="flex items-baseline justify-between gap-3">
              <dt className="text-ink-muted">{item.label}</dt>
              <dd className="text-right font-semibold text-ink tabular-nums">{item.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-ink-subtle">Avenants signés compris.</p>
      </section>
      <section aria-labelledby="avenant-liste" className="rounded-3xl border border-line/80 bg-surface p-5 shadow-card">
        <h2 id="avenant-liste" className="text-base font-bold text-ink">
          Avenants ({contract.amendments.length})
        </h2>
        {contract.amendments.length === 0 ? (
          <p className="mt-1 text-sm text-ink-muted">Aucun avenant pour l&apos;instant.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {[...contract.amendments].reverse().map((a) => {
              const meta = CONTRACT_STATUS_META[a.status];
              const Icon = meta.icon;
              const current = a.id === currentId;
              return (
                <li key={a.id} className="py-2.5">
                  <Link
                    href={amendmentHref(contract.id, a.id)}
                    aria-current={current ? "page" : undefined}
                    className={cn("-mx-2 block rounded-xl px-2 py-1.5 hover:bg-subtle", current && "bg-brand-soft/60")}
                  >
                    <span className="block font-semibold text-ink tabular-nums">{a.reference}</span>
                    <span className="block text-sm text-ink-muted">{AMENDMENT_KIND_LABELS[a.kind]}</span>
                    <span className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted">
                      <Icon className="size-4" aria-hidden />
                      {meta.label}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </aside>
  );
}

export async function AmendmentScreen({ id, focus }: { id: string; focus: string | undefined }) {
  const user = await getStaffUser();
  if (!can(user, "contrats.gerer")) return <AccessDenied what="aux contrats de formation" />;
  const [detail, readOnly] = await Promise.all([getContract(id), isReadOnly()]);
  if (!detail) notFound();
  const { contract } = detail;
  const manage = !readOnly;
  const signSchool = !readOnly && can(user, "contrats.signer");
  const pending = pendingAmendment(contract);
  const focused = focus ? (contract.amendments.find((a) => a.id === focus) ?? null) : null;
  const current = focused ?? pending;
  const today = dayKey(detail.now);
  const base = amendmentBase(contract);

  let body: ReactNode;
  if (contract.status !== "signe_verrouille") {
    body = (
      <Alert
        tone="warning"
        icon={CircleAlert}
        title="Un avenant se propose sur un contrat signé et verrouillé"
        action={
          <ButtonLink href={contractHref(contract.id)} variant="secondary">
            Ouvrir le contrat
          </ButtonLink>
        }
      >
        Le contrat {contract.reference} est « {CONTRACT_STATUS_META[contract.status].label} » : modifiez-le directement tant qu&apos;il n&apos;est pas signé.
      </Alert>
    );
  } else if (current) {
    body = <CurrentAmendment contract={contract} amendment={current} manage={manage} signSchool={signSchool} canPropose={detail.can.proposeAmendment} today={today} />;
  } else if (detail.can.proposeAmendment) {
    body = (
      <Panel
        eyebrow="Nouvel avenant"
        title="Proposer un avenant"
        description="Ajouter des heures, revoir l'échéancier ou ajouter des prestations. Mêmes signataires et même scellement que le contrat ; signé, il s'ajoute au forfait et à l'échéancier de l'élève."
      >
        <AmendmentForm contractId={contract.id} amendment={null} base={base} today={today} />
      </Panel>
    );
  } else {
    body = readOnly ? (
      <ReadOnlyNotice>Votre espace est en lecture seule : les avenants se consultent sans être proposés.</ReadOnlyNotice>
    ) : (
      <Alert tone="info" title="Aucun avenant en cours">
        Choisissez un avenant dans la liste pour le consulter.
      </Alert>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            Avenant · Contrat <span className="whitespace-nowrap">{contract.reference}</span>
          </>
        }
        title={`${contract.student.firstName} ${contract.student.lastName}`}
        description={current ? `Avenant ${current.reference} · ${AMENDMENT_KIND_LABELS[current.kind]}` : "Modifier un contrat signé sans le rouvrir."}
        actions={
          <>
            <ButtonLink href={contractDocumentHref(contract.id)} variant="secondary" icon={<Eye className="size-4" aria-hidden />}>
              Voir le contrat
            </ButtonLink>
            <ButtonLink href={`/gestion/eleves/${contract.student.id}`} variant="ghost" icon={<UserRound className="size-4" aria-hidden />}>
              Fiche élève
            </ButtonLink>
          </>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0">{body}</div>
        <ContractRecap contract={contract} base={base} currentId={current?.id ?? null} />
      </div>
    </>
  );
}

export function AmendmentScreenSkeleton() {
  return (
    <div>
      <LoadingLabel>Chargement de l&apos;avenant…</LoadingLabel>
      <Skeleton className="mb-2 h-3 w-64" />
      <Skeleton className="mb-3 h-9 w-72" />
      <Skeleton className="mb-8 h-6 w-80 max-w-full" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        <Skeleton className="h-[36rem] rounded-3xl" />
        <div className="space-y-4">
          <Skeleton className="h-72 rounded-3xl" />
          <Skeleton className="h-48 rounded-3xl" />
        </div>
      </div>
    </div>
  );
}
