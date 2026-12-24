import type { Metadata } from "next";
import { Suspense } from "react";
import { Gauge, Landmark, Mail } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { TONE_BORDER, TONE_SOFT, TONE_TEXT } from "@/components/ui/tone";
import { QuotaMeters } from "@/features/abonnement/quota-meters";
import { RegularizeButton } from "@/features/abonnement/regularize-button";
import { SUBSCRIPTION_STATUS_META, quotaLevel } from "@/features/abonnement/status-meta";
import { SubscriptionStatusBadge } from "@/features/abonnement/subscription-status-badge";
import { UpgradePlan } from "@/features/abonnement/upgrade-plan";
import { getStaffUser, getSubscriptionOverview } from "@/lib/api/gestion";
import { cn } from "@/lib/cn";
import { formatCurrency, formatDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { SubscriptionOverview } from "@/lib/types";

export const metadata: Metadata = { title: "Abonnement" };

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** What the status means for the gérant, with its dates. */
function explanation(sub: SubscriptionOverview): { title: string; text: string } {
  switch (sub.status) {
    case "essai":
      return {
        title: "Période d'essai",
        text: sub.trialEndsAt
          ? `Votre essai gratuit se termine le ${formatDate(sub.trialEndsAt)} : le premier paiement aura lieu à cette date.`
          : "Votre essai gratuit est en cours.",
      };
    case "actif":
      return { title: "Abonnement à jour", text: `Tout fonctionne normalement. Prochain prélèvement le ${formatDate(sub.renewsAt)}.` };
    case "impaye":
      return {
        title: "Paiement refusé",
        text: `Votre dernier prélèvement${sub.unpaidSince ? ` du ${formatDate(sub.unpaidSince)}` : ""} a été refusé. Mettez à jour votre moyen de paiement${
          sub.graceEndsAt ? ` avant le ${formatDate(sub.graceEndsAt)}` : ""
        } : passé ce délai, l'espace passera en lecture seule pour toute l'équipe, vos élèves et les parents.`,
      };
    case "lecture_seule":
      return {
        title: "Espace en lecture seule",
        text: "Le délai de grâce est dépassé : chacun peut consulter ses informations, mais plus aucune modification n'est possible (réservations, encaissements, messages…). Régularisez pour tout retrouver.",
      };
    case "suspendu":
      return sub.suspension === "plateforme"
        ? {
            title: "Espace suspendu par la plateforme",
            text: "Votre espace a été suspendu par la plateforme : votre équipe, vos élèves et les parents ne peuvent plus se connecter. Contactez le support pour en connaître la raison et le rouvrir. Rien n'a été supprimé.",
          }
        : {
            title: "Espace suspendu",
            text: "Votre équipe, vos élèves et les parents ne peuvent plus se connecter : vous seul y avez accès, pour régulariser. Rien n'a été supprimé.",
          };
  }
}

async function SubscriptionContent() {
  const user = await getStaffUser();
  if (!can(user, "abonnement.gerer")) return <AccessDenied what="à l'abonnement de l'auto-école" />;
  const sub = await getSubscriptionOverview();
  const meta = SUBSCRIPTION_STATUS_META[sub.status];
  const { title, text } = explanation(sub);
  // The plan above is proposed from 80 % of a limit; a read-only or suspended school settles first.
  const nearLimit = sub.quotas.some((q) => quotaLevel(q) !== "ok");
  const canChangePlan = sub.status !== "lecture_seule" && sub.status !== "suspendu";
  const offer = nearLimit && canChangePlan ? sub.upgradePlan : null;

  const StatusIcon = meta.icon;

  return (
    <div className="space-y-3">
      <Card className={cn("border-2", TONE_BORDER[meta.tone])}>
        <CardBody className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(16rem,0.9fr)] lg:items-start lg:gap-6">
          <section className="min-w-0" aria-labelledby="subscription-status-title">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", TONE_SOFT[meta.tone], TONE_TEXT[meta.tone])}>
                <StatusIcon className="size-5" aria-hidden />
              </span>
              <h2 id="subscription-status-title" className="text-lg font-bold tracking-[-0.02em] text-ink">{title}</h2>
              <SubscriptionStatusBadge status={sub.status} />
            </div>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-muted">{text}</p>
            {sub.suspension === "plateforme" && (
              <a
                href={`mailto:${sub.supportEmail}`}
                className="mt-2 inline-flex min-h-(--button-height) items-center gap-2 font-semibold break-all text-brand underline-offset-4 hover:underline"
              >
                <Mail className="size-5 shrink-0" aria-hidden />
                {sub.supportEmail}
              </a>
            )}
            <div className={sub.amountDue === null ? "" : "mt-3"}>
              <RegularizeButton amount={sub.amountDue} planName={sub.plan.name} />
            </div>
          </section>

          <section id="formules" className="min-w-0 border-t border-line pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6" aria-labelledby="subscription-plan-title">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-subtle text-brand">
                <Landmark className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 id="subscription-plan-title" className="text-sm font-semibold text-ink-muted">Formule actuelle</h2>
                <p className="mt-0.5 text-xl font-extrabold tracking-[-0.02em] text-ink">{sub.plan.name}</p>
              </div>
            </div>
            <p className="mt-2 tabular-nums text-sm font-semibold text-ink">
              {formatCurrency(sub.plan.monthlyPrice, { round: true })}<span className="font-normal text-ink-muted"> / mois</span>
            </p>
            <p className="mt-1 text-sm leading-5 text-ink-muted">
              {plural(sub.plan.limits.students, "élève actif", "élèves actifs")} · {plural(sub.plan.limits.instructors, "moniteur", "moniteurs")} ·{" "}
              {plural(sub.plan.limits.offices, "site", "sites")}
            </p>
          </section>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Capacité de la formule"
          description="Alerte dès 80 % ; seul l’ajout au-delà de la limite demande la formule supérieure."
          icon={<Gauge className="size-5" aria-hidden />}
        />
        <CardBody>
          <QuotaMeters quotas={sub.quotas} className="grid gap-x-8 gap-y-4 sm:grid-cols-3" />
          <UpgradePlan current={sub.plan} offer={offer} />
          {nearLimit && !canChangePlan && sub.upgradePlan && (
            <p className="mt-3 rounded-xl bg-subtle px-3 py-2 text-sm leading-5 text-ink-muted">
              Régularisez l&apos;abonnement pour passer à la formule {sub.upgradePlan.name}.
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function SubscriptionSkeleton() {
  return (
    <div className="space-y-3">
      <LoadingLabel>Chargement de l&apos;abonnement…</LoadingLabel>
      <Skeleton className="h-56 rounded-3xl" />
      <Skeleton className="h-36 rounded-3xl" />
    </div>
  );
}

export default function SubscriptionPage() {
  return (
    <>
      <PageHeader title="Abonnement" description="Gérez votre formule, vos limites et vos échéances." />
      <Suspense fallback={<SubscriptionSkeleton />}>
        <SubscriptionContent />
      </Suspense>
    </>
  );
}
