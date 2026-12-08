import type { Metadata } from "next";
import { Suspense } from "react";
import { Gauge, Landmark, Mail } from "lucide-react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { TONE_BORDER } from "@/components/ui/tone";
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

  return (
    // min-w-0: a grid item otherwise grows to its widest unbreakable content (390 px phones).
    <div className="grid items-start gap-4 lg:gap-5 lg:grid-cols-3 [&>*]:min-w-0">
      <div className="space-y-6 lg:col-span-2">
        <Card className={cn("border-2", TONE_BORDER[meta.tone])}>
          <CardBody className="space-y-5">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-ink">{title}</h2>
                <SubscriptionStatusBadge status={sub.status} className="px-3 py-1.5 text-sm" />
              </div>
              <p className="mt-2 text-ink-muted">{text}</p>
            </div>
            {sub.suspension === "plateforme" && (
              <a
                href={`mailto:${sub.supportEmail}`}
                className="inline-flex min-h-11 items-center gap-2 font-semibold break-all text-brand hover:underline"
              >
                <Mail className="size-5 shrink-0" aria-hidden />
                {sub.supportEmail}
              </a>
            )}
            <RegularizeButton amount={sub.amountDue} planName={sub.plan.name} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Utilisation de la formule"
            description="Avertissement à 80 % d'une limite ; une fois la limite atteinte, en ajouter demande la formule supérieure. L'existant n'est jamais bloqué."
            icon={<Gauge className="size-5" aria-hidden />}
          />
          <CardBody>
            <QuotaMeters quotas={sub.quotas} className="grid gap-x-8 gap-y-5 sm:grid-cols-3" />
          </CardBody>
        </Card>
      </div>

      <Card id="formules" className="scroll-mt-24">
        <CardHeader title="Formule" icon={<Landmark className="size-5" aria-hidden />} />
        <CardBody>
          <p className="text-2xl font-extrabold tracking-[-0.02em] text-ink">{sub.plan.name}</p>
          <p className="text-ink-muted tabular-nums">{formatCurrency(sub.plan.monthlyPrice, { round: true })} par mois</p>
          <p className="mt-2 text-sm text-ink-muted">
            {plural(sub.plan.limits.students, "élève actif", "élèves actifs")} · {plural(sub.plan.limits.instructors, "moniteur", "moniteurs")} ·{" "}
            {plural(sub.plan.limits.offices, "site", "sites")}
          </p>
          <UpgradePlan current={sub.plan} offer={offer} />
          {nearLimit && !canChangePlan && sub.upgradePlan && (
            <p className="mt-4 text-sm text-ink-muted">
              Pour passer à la formule {sub.upgradePlan.name}, régularisez d&apos;abord l&apos;abonnement.
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function SubscriptionSkeleton() {
  return (
    <div className="grid items-start gap-4 lg:gap-5 lg:grid-cols-3">
      <LoadingLabel>Chargement de l&apos;abonnement…</LoadingLabel>
      <div className="space-y-6 lg:col-span-2">
        <Skeleton className="h-36 rounded-3xl" />
        <Skeleton className="h-48 rounded-3xl" />
      </div>
      <Skeleton className="h-80 rounded-3xl" />
    </div>
  );
}

export default function SubscriptionPage() {
  return (
    <>
      <PageHeader eyebrow="Mon auto-école" title="Abonnement" description="Votre formule et l'état de votre abonnement à la plateforme." />
      <Suspense fallback={<SubscriptionSkeleton />}>
        <SubscriptionContent />
      </Suspense>
    </>
  );
}
