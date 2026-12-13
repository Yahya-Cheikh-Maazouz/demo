import { Suspense } from "react";
import {
  Building2,
  CalendarCheck,
  FileUp,
  Gauge,
  LockKeyhole,
  MapPin,
  ReceiptText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { getTenant, isPlatformRequest } from "@/lib/tenant";
import { DrivingCar } from "./driving-car";

const BENEFITS = [
  {
    icon: CalendarCheck,
    title: "Réservez vos leçons en ligne",
    text: "Choisissez un créneau libre avec votre moniteur.",
  },
  {
    icon: Gauge,
    title: "Suivez votre solde d'heures",
    text: "Vos heures payées, réalisées et réservées au même endroit.",
  },
  {
    icon: FileUp,
    title: "Déposez vos documents",
    text: "Complétez votre dossier depuis votre téléphone.",
  },
];

/** What the back-office does, on the platform host (admin.<domaine>). */
const PLATFORM_POINTS = [
  {
    icon: Building2,
    title: "Créez une auto-école en une étape",
    text: "Sous-domaine, formule et compte du gérant.",
  },
  {
    icon: ReceiptText,
    title: "Suivez les abonnements",
    text: "Formules, impayés et usage depuis le même espace.",
  },
  {
    icon: LockKeyhole,
    title: "Protégez les données des écoles",
    text: "Les élèves et paiements restent confidentiels.",
  },
];

/** Brand side of the auth pages (from lg). Colors follow the auto-école through --brand. */
export function BrandPanel() {
  return (
    <aside
      aria-label="Présentation de l'espace en ligne"
      className="relative hidden overflow-hidden bg-brand text-on-brand lg:sticky lg:top-0 lg:flex lg:h-dvh lg:min-h-[42rem] lg:flex-col lg:self-start"
    >
      <Backdrop />
      <div className="relative z-10 flex min-h-full flex-1 flex-col justify-between gap-10 px-10 py-10 xl:px-14 xl:py-12 2xl:px-20">
        <Suspense fallback={<PanelSkeleton />}>
          <PanelContent />
        </Suspense>
      </div>
    </aside>
  );
}

/** A restrained route motif gives the panel a driving-school signature without competing with the copy. */
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-linear-to-br from-brand via-brand to-brand-strong" />
      <div className="absolute inset-0 opacity-[0.14] [background-image:radial-gradient(var(--color-on-brand)_1px,transparent_1.5px)] [background-size:26px_26px] [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_68%)]" />
      <div className="absolute -top-48 -right-44 size-[34rem] rounded-full bg-on-brand/10 blur-3xl" />
      <div className="absolute -bottom-64 -left-48 size-[34rem] rounded-full bg-brand-strong/80 blur-3xl" />
      <svg
        viewBox="0 0 800 560"
        preserveAspectRatio="xMaxYMax slice"
        className="absolute right-0 bottom-0 h-[48%] w-[82%] opacity-[0.16] [mask-image:linear-gradient(to_top,black,transparent_96%)]"
      >
        <path d="M430 560C452 434 470 341 500 251S565 93 624 0" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M705 560C653 426 615 331 593 247S573 90 574 0" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M568 560C548 430 536 333 540 246S570 89 600 0" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="22 22" />
        <path d="M0 495C190 450 326 409 430 353" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <DrivingCar />
    </div>
  );
}

async function PanelContent() {
  const [tenant, platform] = await Promise.all([getTenant(), isPlatformRequest()]);
  if (platform) return <PlatformPanelContent />;

  return (
    <>
      <p className="inline-flex w-fit items-center gap-2 rounded-full bg-on-brand/[0.09] px-4 py-2 text-sm font-semibold ring-1 ring-on-brand/20">
        <Sparkles className="size-4" aria-hidden />
        Votre espace en ligne
      </p>

      <div className="my-auto max-w-xl py-10">
        <h2 className="text-5xl leading-[1.02] font-bold tracking-[-0.055em] text-balance xl:text-6xl 2xl:text-7xl">
          Votre permis,
          <span className="mt-1 block text-on-brand/75">à votre rythme.</span>
        </h2>
        <p className="mt-6 max-w-lg text-lg leading-8 text-on-brand/85 xl:text-xl">
          {tenant ? tenant.name : "Votre auto-école"} vous accompagne jusqu&apos;à l&apos;examen. Suivez
          votre formation simplement, sur ordinateur comme sur mobile.
        </p>

        <ul className="mt-9 divide-y divide-on-brand/15 border-y border-on-brand/15">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-center gap-4 py-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-on-brand/10 text-on-brand ring-1 ring-on-brand/15">
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{title}</span>
                <span className="mt-0.5 block text-sm leading-5 text-on-brand/75">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {tenant?.city ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-on-brand/80">
          <span className="font-semibold text-on-brand">{tenant.name}</span>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-4" aria-hidden />
            {tenant.city}
          </span>
        </p>
      ) : (
        <span />
      )}
    </>
  );
}

function PlatformPanelContent() {
  return (
    <>
      <p className="inline-flex w-fit items-center gap-2 rounded-full bg-on-brand/[0.09] px-4 py-2 text-sm font-semibold ring-1 ring-on-brand/20">
        <ShieldCheck className="size-4" aria-hidden />
        Accès réservé à l&apos;équipe de la plateforme
      </p>

      <div className="my-auto max-w-xl py-10">
        <h2 className="text-5xl leading-[1.02] font-bold tracking-[-0.055em] text-balance xl:text-6xl 2xl:text-7xl">
          Back-office
          <span className="mt-1 block text-on-brand/75">de la plateforme.</span>
        </h2>
        <p className="mt-6 max-w-lg text-lg leading-8 text-on-brand/85 xl:text-xl">
          Pilotez les auto-écoles, les abonnements et leur activité depuis un espace sécurisé.
        </p>

        <ul className="mt-9 divide-y divide-on-brand/15 border-y border-on-brand/15">
          {PLATFORM_POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-center gap-4 py-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-on-brand/10 text-on-brand ring-1 ring-on-brand/15">
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{title}</span>
                <span className="mt-0.5 block text-sm leading-5 text-on-brand/75">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <span />
    </>
  );
}

/** Light placeholders keep the panel balanced while its tenant-specific content loads. */
function PanelSkeleton() {
  return (
    <>
      <div aria-hidden className="h-10 w-52 animate-pulse rounded-full bg-on-brand/10" />
      <div aria-hidden className="my-auto w-full max-w-xl space-y-5 py-10">
        <div className="h-28 max-w-lg animate-pulse rounded-xl bg-on-brand/10" />
        <div className="h-16 max-w-md animate-pulse rounded-xl bg-on-brand/10" />
        <div className="space-y-2 border-y border-on-brand/15 py-2">
          {BENEFITS.map(({ title }) => (
            <div key={title} className="h-16 animate-pulse rounded-xl bg-on-brand/[0.07]" />
          ))}
        </div>
      </div>
      <div aria-hidden className="h-5 w-48 animate-pulse rounded bg-on-brand/10" />
    </>
  );
}
