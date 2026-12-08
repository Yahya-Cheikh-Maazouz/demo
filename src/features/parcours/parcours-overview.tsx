import { notFound } from "next/navigation";
import { CircleCheck, Lock, TrendingUp, Users } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getParcours, getTrainingTrack } from "@/lib/api/eleve";
import { cn } from "@/lib/cn";
import { formatHours } from "@/lib/format";
import type { Accompagnateur, TrainingTrack } from "@/lib/types";
import { CarnetCard } from "./carnet-card";
import { ParcoursChecklist } from "./parcours-checklist";
import { ParcoursTable } from "./parcours-table";
import { parcoursSteps } from "./steps";
import { GEARBOX_META, TRAINING_PROFILE_META, missingLines, phaseLabel } from "./training-meta";

/** Small uppercase label on the dark hero (the `eyebrow` utility is brand-colored, for light surfaces). */
const darkEyebrow = "text-[0.6875rem] leading-tight font-bold tracking-[0.14em] text-brand-bright uppercase";

/** "Conduite accompagnée · Formation initiale" above the title. Render inside <Suspense>. */
export async function ParcoursEyebrow() {
  const track = await getTrainingTrack();
  if (track.profile === "B") return <>Mon parcours</>;
  return (
    <>
      {TRAINING_PROFILE_META[track.profile].label} · {track.phase === "accompagnement" ? "AFFI obtenue" : "Formation initiale"}
    </>
  );
}

/** Phase 1 (formation initiale) then phase 2 (conduite accompagnée / supervisée), as in the client's PDF. */
function PhaseHero({ track, validated, total }: { track: TrainingTrack; validated: number; total: number }) {
  const meta = TRAINING_PROFILE_META[track.profile];
  const second = phaseLabel(track.profile, "accompagnement");
  const inPhase2 = track.phase === "accompagnement";
  const phases = [
    {
      key: "1",
      title: "Formation initiale",
      text: `Code, livret REMC C1 à C4 et ${formatHours(track.hours.required)} minimum en auto-école.`,
      state: inPhase2 ? "Terminée" : "En cours",
      current: !inPhase2,
      done: inPhase2,
    },
    {
      key: "2",
      title: second,
      text: "Carnet de bord, trajets avec vos accompagnateurs et rendez-vous pédagogiques.",
      state: inPhase2 ? "En cours" : "Après l'AFFI",
      current: inPhase2,
      done: false,
    },
  ];
  return (
    <section aria-labelledby="parcours-actif" className="relative overflow-hidden rounded-3xl bg-sidebar p-5 text-white shadow-raised sm:p-7">
      <div aria-hidden className="pointer-events-none absolute -top-28 -right-20 size-80 rounded-full bg-brand/35 blur-3xl" />
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:gap-8">
        <div className="min-w-0 lg:w-80 lg:shrink-0">
          <p className={darkEyebrow}>Parcours actif</p>
          <h2 id="parcours-actif" className="mt-1.5 text-2xl leading-tight font-extrabold tracking-[-0.02em] sm:text-[1.75rem]">
            {meta.label}
          </h2>
          <p className="mt-1.5 text-sm text-white/75">
            {GEARBOX_META[track.gearbox].label} · choisi par votre auto-école, qui seule peut le modifier.
          </p>
          <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.08] px-3 py-1.5 text-sm font-bold tabular-nums">
            <CircleCheck className="size-4 text-brand-bright" aria-hidden />
            {validated} / {total} étapes validées
          </p>
        </div>

        <ol className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
          {phases.map((phase) => (
            <li
              key={phase.key}
              aria-current={phase.current ? "step" : undefined}
              className={cn(
                "rounded-2xl border p-4",
                phase.current ? "border-brand-bright/50 bg-white/[0.1]" : "border-white/10 bg-white/[0.04]",
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <p className={darkEyebrow}>Phase {phase.key}</p>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
                    phase.current ? "bg-brand-bright text-sidebar" : "bg-white/10 text-white/80",
                  )}
                >
                  {phase.done ? (
                    <CircleCheck className="size-3.5" aria-hidden />
                  ) : phase.current ? (
                    <TrendingUp className="size-3.5" aria-hidden />
                  ) : (
                    <Lock className="size-3.5" aria-hidden />
                  )}
                  {phase.state}
                </span>
              </div>
              <h3 className="mt-2 text-lg font-extrabold tracking-[-0.01em]">{phase.title}</h3>
              <p className="mt-1 text-sm text-white/75">{phase.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function AccompagnateursCard({ accompagnateurs, className }: { accompagnateurs: Accompagnateur[]; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader
        icon={<Users className="size-5" aria-hidden />}
        title="Mes accompagnateurs"
        description="Enregistrés par votre auto-école"
      />
      <CardBody>
        {accompagnateurs.length === 0 ? (
          <p className="text-sm text-ink-muted">Aucun accompagnateur pour l&apos;instant : votre auto-école les ajoute à votre dossier.</p>
        ) : (
          <ul className="space-y-2">
            {accompagnateurs.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 rounded-2xl bg-subtle/70 px-4 py-3">
                <span className="min-w-0 truncate font-semibold text-ink">{a.name}</span>
                <span className="shrink-0 text-sm text-ink-muted">{a.relationship}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-ink-subtle">Pour en ajouter ou en retirer, contactez votre auto-école.</p>
      </CardBody>
    </Card>
  );
}

/**
 * "Mon parcours" of an AAC / CS student: the phases, the 5 steps before driving with the
 * accompagnateurs, the log book (locked until the AFFI) and the "Mes parcours / Mes trajets"
 * table. A B student gets the "not found" answer. Render inside <Suspense>.
 */
export async function ParcoursOverview() {
  const parcours = await getParcours();
  if (!parcours) notFound();
  const { track, readiness, lessons } = parcours;
  const steps = parcoursSteps(track, readiness, "eleve");
  const validated = steps.filter((s) => s.state === "valide").length;
  const missing = track.affi ? [] : missingLines(readiness);

  return (
    <div className="flex flex-col gap-6">
      <PhaseHero track={track} validated={validated} total={steps.length} />

      <div className="grid gap-4 lg:items-stretch lg:gap-5 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader
            title={<span id="parcours-etapes">Avant de conduire avec vos accompagnateurs</span>}
            description="Les étapes obligatoires de la formation initiale, dans l'ordre."
            action={
              track.affi ? (
                <Badge tone="success" icon={CircleCheck}>
                  AFFI obtenue
                </Badge>
              ) : undefined
            }
          />
          <CardBody className="space-y-5">
            {missing.length > 0 && (
              <Alert tone="info" title="Avant votre AFFI, il vous reste :">
                <ul className="list-disc space-y-0.5 pl-5">
                  {missing.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </Alert>
            )}
            <ParcoursChecklist steps={steps} />
          </CardBody>
        </Card>

        <div className="grid min-w-0 gap-4 lg:h-full lg:grid-rows-[auto_minmax(0,1fr)]">
          <CarnetCard unlocked={track.carnetUnlocked} affi={track.affi} />
          <AccompagnateursCard className="h-full" accompagnateurs={track.accompagnateurs} />
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardHeader
          title={<span id="parcours-trajets">Mes parcours / Mes trajets</span>}
          description="Vos leçons et rendez-vous pédagogiques effectués avec l'auto-école."
        />
        <div className="mt-5">
          <ParcoursTable lessons={lessons} headingId="parcours-trajets" />
        </div>
      </Card>
    </div>
  );
}

export function ParcoursOverviewSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingLabel>Chargement de votre parcours…</LoadingLabel>
      <div className="flex flex-col gap-6 rounded-3xl bg-sidebar p-5 sm:p-7 lg:flex-row lg:items-center lg:gap-8">
        <div className="space-y-2.5 lg:w-80">
          <div className="h-3 w-28 rounded bg-white/10" />
          <div className="h-8 w-60 max-w-full rounded-lg bg-white/10" />
          <div className="h-4 w-72 max-w-full rounded bg-white/10" />
          <div className="mt-4 h-8 w-44 rounded-full bg-white/10" />
        </div>
        <div className="grid flex-1 gap-3 sm:grid-cols-2">
          <div className="h-32 rounded-2xl bg-white/[0.06]" />
          <div className="h-32 rounded-2xl bg-white/[0.06]" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <Skeleton className="h-5 w-72 max-w-full" />
          <Skeleton className="mt-2 h-4 w-80 max-w-full" />
          <div className="mt-6 space-y-6">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex gap-4">
                <Skeleton className="size-10 shrink-0 rounded-2xl" />
                <div className="flex-1 space-y-2 pt-1.5">
                  <Skeleton className="h-5 w-56 max-w-full" />
                  <Skeleton className="h-4 w-full" />
                </div>
              </div>
            ))}
          </div>
        </Card>
        <div className="flex flex-col gap-6">
          <Skeleton className="h-80 rounded-3xl" />
          <Skeleton className="h-48 rounded-3xl" />
        </div>
      </div>
      <Skeleton className="h-96 rounded-3xl" />
    </div>
  );
}
