import { CircleCheck, CircleDashed, GraduationCap, Gauge, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { formatDate, formatHours } from "@/lib/format";
import type { TrainingGearbox, TrainingHours, TrainingProfile } from "@/lib/types";
import { GEARBOX_META, minimumHoursMet, minimumHoursTitle } from "./training-meta";

function Bar({ value, max, met }: { value: number; max: number; met: boolean }) {
  return (
    // The numbers next to it carry the value.
    <div aria-hidden className="h-2.5 overflow-hidden rounded-full bg-subtle">
      <div
        className={cn("h-full rounded-full", met ? "bg-success" : "bg-linear-to-r from-brand-strong to-brand")}
        style={{ width: `${Math.min(100, Math.round((value / Math.max(1, max)) * 100))}%` }}
      />
    </div>
  );
}

/**
 * "Suivi des 20 h obligatoires" (BM, with the 15 h on roads open to traffic) or "13 h" (BA):
 * done lessons with the school against the legal minimum, as computed by the API.
 */
export function MinimumHoursCard({
  hours,
  gearbox,
  headingLevel: Heading = "h2",
  className,
}: {
  hours: TrainingHours;
  gearbox: TrainingGearbox;
  headingLevel?: "h2" | "h3";
  className?: string;
}) {
  const met = minimumHoursMet(hours);
  const openRoadMet = hours.requiredOpenRoad === null || (hours.openRoad ?? 0) >= hours.requiredOpenRoad;
  return (
    <Card className={cn("flex flex-col p-5 sm:p-6", className)}>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
          <Gauge className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="eyebrow">Formation pratique</p>
          <Heading className="mt-1 text-lg leading-snug font-extrabold tracking-[-0.02em] text-ink">{minimumHoursTitle(hours)}</Heading>
          <Badge tone={met ? "success" : "info"} icon={met ? CircleCheck : TrendingUp} className="mt-2">
            {met ? "Minimum atteint" : "En cours"}
          </Badge>
        </div>
      </div>

      <div className="mt-5 space-y-4">
        <div>
          <p className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-semibold text-ink-muted">Heures de conduite en auto-école</span>
            <span className="text-xl font-extrabold whitespace-nowrap text-ink tabular-nums">
              {formatHours(hours.done)}
              <span className="text-sm font-semibold text-ink-subtle"> / {formatHours(hours.required)}</span>
            </span>
          </p>
          <div className="mt-2">
            <Bar value={hours.done} max={hours.required} met={hours.done >= hours.required} />
          </div>
        </div>
        {hours.requiredOpenRoad !== null && (
          <div>
            <p className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold text-ink-muted">Dont sur voies ouvertes à la circulation</span>
              <span className="font-extrabold whitespace-nowrap text-ink tabular-nums">
                {formatHours(hours.openRoad ?? 0)}
                <span className="text-sm font-semibold text-ink-subtle"> / {formatHours(hours.requiredOpenRoad)}</span>
              </span>
            </p>
            <div className="mt-2">
              <Bar value={hours.openRoad ?? 0} max={hours.requiredOpenRoad} met={openRoadMet} />
            </div>
          </div>
        )}
      </div>

      <p className="mt-auto pt-4 text-sm text-ink-subtle">
        {GEARBOX_META[gearbox].label} : {GEARBOX_META[gearbox].hint.charAt(0).toLowerCase() + GEARBOX_META[gearbox].hint.slice(1)} Seules
        les leçons effectuées avec l&apos;auto-école comptent.
      </p>
    </Card>
  );
}

/** Code de la route (ETG): obtained on a date, or not yet. */
export function CodeStatusCard({
  codeObtainedAt,
  profile,
  audience = "eleve",
  headingLevel: Heading = "h2",
  className,
}: {
  codeObtainedAt: string | null;
  profile: TrainingProfile;
  /** "equipe": the staff reads it in the student's file. */
  audience?: "eleve" | "equipe";
  headingLevel?: "h2" | "h3";
  className?: string;
}) {
  return (
    <Card className={cn("flex flex-col p-5 sm:p-6", className)}>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
          <GraduationCap className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="eyebrow">Code de la route</p>
          <Heading className="mt-1 text-lg leading-snug font-extrabold tracking-[-0.02em] text-ink">Examen du code (ETG)</Heading>
          {codeObtainedAt ? (
            <Badge tone="success" icon={CircleCheck} className="mt-2">
              Obtenu
            </Badge>
          ) : (
            <Badge icon={CircleDashed} className="mt-2">
              Pas encore obtenu
            </Badge>
          )}
        </div>
      </div>
      <p className="mt-5 text-xl font-extrabold text-ink">
        {codeObtainedAt ? `Obtenu le ${formatDate(codeObtainedAt)}` : "À obtenir"}
      </p>
      <p className="mt-auto pt-4 text-sm text-ink-subtle">
        {codeObtainedAt
          ? "Le code est valable 5 ans pour passer l'examen de conduite."
          : `${profile === "B" ? "" : "Indispensable avant l'AFFI. "}${
              audience === "eleve"
                ? "Votre auto-école l'indique ici dès votre réussite à l'examen."
                : "Renseignez la date dans « Modifier la formation » dès la réussite de l'élève."
            }`}
      </p>
    </Card>
  );
}
