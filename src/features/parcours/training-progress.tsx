import { CircleCheck, CircleDashed, GraduationCap, Gauge, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { formatDate, formatDuration, formatHours } from "@/lib/format";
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
  compact = false,
}: {
  hours: TrainingHours;
  gearbox: TrainingGearbox;
  headingLevel?: "h2" | "h3";
  className?: string;
  compact?: boolean;
}) {
  const met = minimumHoursMet(hours);
  const openRoadMet = hours.requiredOpenRoad === null || (hours.openRoad ?? 0) >= hours.requiredOpenRoad;
  return (
    <Card className={cn("flex flex-col", compact ? "rounded-2xl p-3" : "p-5", className)}>
      <div className={cn("flex items-start", compact ? "gap-2" : "gap-3")}>
        <span className={cn("flex shrink-0 items-center justify-center bg-brand-soft text-brand", compact ? "size-8 rounded-xl" : "size-10 rounded-2xl")}>
          <Gauge className={compact ? "size-4" : "size-5"} aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="eyebrow">Formation pratique</p>
          <Heading className={cn("leading-snug font-extrabold tracking-[-0.02em] text-ink", compact ? "mt-0.5 text-base" : "mt-1 text-lg")}>{minimumHoursTitle(hours)}</Heading>
          <Badge tone={met ? "success" : "info"} icon={met ? CircleCheck : TrendingUp} className={compact ? "mt-1" : "mt-2"}>
            {met ? "Minimum atteint" : "En cours"}
          </Badge>
        </div>
      </div>

      <div className={cn("space-y-3", compact ? "mt-3" : "mt-5 space-y-4")}>
        <div>
          <p className="flex items-baseline justify-between gap-3">
            <span className={cn("font-semibold text-ink-muted", compact ? "text-xs" : "text-sm")}>Heures de conduite en auto-école</span>
            <span className={cn("font-extrabold whitespace-nowrap text-ink tabular-nums", compact ? "text-lg" : "text-xl")}>
              {formatDuration(hours.done)}
              <span className={cn("font-semibold text-ink-subtle", compact ? "text-xs" : "text-sm")}> / {formatHours(hours.required)}</span>
            </span>
          </p>
          <div className="mt-2">
            <Bar value={hours.done} max={hours.required} met={hours.done >= hours.required} />
          </div>
        </div>
        {hours.requiredOpenRoad !== null && (
          <div>
            <p className="flex items-baseline justify-between gap-3">
              <span className={cn("font-semibold text-ink-muted", compact ? "text-xs" : "text-sm")}>Dont sur voies ouvertes à la circulation</span>
              <span className="font-extrabold whitespace-nowrap text-ink tabular-nums">
                {formatDuration(hours.openRoad ?? 0)}
                <span className={cn("font-semibold text-ink-subtle", compact ? "text-xs" : "text-sm")}> / {formatHours(hours.requiredOpenRoad)}</span>
              </span>
            </p>
            <div className="mt-2">
              <Bar value={hours.openRoad ?? 0} max={hours.requiredOpenRoad} met={openRoadMet} />
            </div>
          </div>
        )}
      </div>

      <p className={cn("mt-auto text-ink-subtle", compact ? "pt-2 text-xs" : "pt-4 text-sm")}>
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
  compact = false,
}: {
  codeObtainedAt: string | null;
  profile: TrainingProfile;
  /** "equipe": the staff reads it in the student's file. */
  audience?: "eleve" | "equipe";
  headingLevel?: "h2" | "h3";
  className?: string;
  compact?: boolean;
}) {
  return (
    <Card className={cn("flex flex-col", compact ? "rounded-2xl p-3" : "p-5", className)}>
      <div className={cn("flex items-start", compact ? "gap-2" : "gap-3")}>
        <span className={cn("flex shrink-0 items-center justify-center bg-brand-soft text-brand", compact ? "size-8 rounded-xl" : "size-10 rounded-2xl")}>
          <GraduationCap className={compact ? "size-4" : "size-5"} aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="eyebrow">Code de la route</p>
          <Heading className={cn("leading-snug font-extrabold tracking-[-0.02em] text-ink", compact ? "mt-0.5 text-base" : "mt-1 text-lg")}>Examen du code (ETG)</Heading>
          {codeObtainedAt ? (
            <Badge tone="success" icon={CircleCheck} className={compact ? "mt-1" : "mt-2"}>
              Obtenu
            </Badge>
          ) : (
            <Badge icon={CircleDashed} className={compact ? "mt-1" : "mt-2"}>
              Pas encore obtenu
            </Badge>
          )}
        </div>
      </div>
      <p className={cn("font-extrabold text-ink", compact ? "mt-3 text-lg" : "mt-5 text-xl")}>
        {codeObtainedAt ? `Obtenu le ${formatDate(codeObtainedAt)}` : "À obtenir"}
      </p>
      <p className={cn("mt-auto text-ink-subtle", compact ? "pt-2 text-xs" : "pt-4 text-sm")}>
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
