import { Badge } from "@/components/ui/badge";
import type { TrainingPhase, TrainingProfile } from "@/lib/types";
import { TRAINING_PROFILE_META, phaseLabel } from "./training-meta";

/**
 * Profile and phase in one label: "B · Traditionnelle", "AAC · Formation initiale",
 * "CS · Conduite supervisée". The text carries the meaning; the tone only follows it.
 */
export function TrainingBadge({ profile, phase, className }: { profile: TrainingProfile; phase: TrainingPhase; className?: string }) {
  const meta = TRAINING_PROFILE_META[profile];
  if (profile === "B") {
    return (
      <Badge icon={meta.icon} className={className}>
        B · Traditionnelle
      </Badge>
    );
  }
  return (
    <Badge tone={phase === "accompagnement" ? "success" : "info"} icon={meta.icon} className={className}>
      {meta.short} · {phaseLabel(profile, phase)}
    </Badge>
  );
}
