import { Lock, LockOpen, Users } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import type { AffiReadiness, TrainingTrack } from "@/lib/types";
import { AccompagnateursEditor } from "./accompagnateurs-editor";
import { ParcoursChecklist } from "./parcours-checklist";
import { parcoursSteps } from "./steps";
import { TrainingBadge } from "./training-badge";
import { GEARBOX_META, TRAINING_PROFILE_META, missingLines, phaseLabel } from "./training-meta";
import { CodeStatusCard, MinimumHoursCard } from "./training-progress";

type StaffTrainingProps = {
  studentId: string;
  firstName: string;
  track: TrainingTrack;
  readiness: AffiReadiness;
  canManage: boolean;
  /** Relationships offered for a new accompagnateur (empty without "eleves.gerer"). */
  relationships: string[];
  /** Livret overview already shows the milestones; keep this panel for AAC/CS-specific actions. */
  compactLivret?: boolean;
};

/**
 * The training in the staff student file. B: the code (ETG) and the minimum hours. AAC / CS: the
 * 5 steps before the conduite accompagnée / supervisée, the log book state and the accompagnateurs.
 */
export function StaffTraining({ studentId, firstName, track, readiness, canManage, relationships, compactLivret = false }: StaffTrainingProps) {
  if (track.profile === "B") {
    return (
      <section aria-label="Code et heures obligatoires" className="grid gap-2.5 md:grid-cols-2">
        <CodeStatusCard codeObtainedAt={track.codeObtainedAt} profile={track.profile} audience="equipe" compact />
        <MinimumHoursCard hours={track.hours} gearbox={track.gearbox} compact />
      </section>
    );
  }

  const meta = TRAINING_PROFILE_META[track.profile];
  const missing = track.affi ? [] : missingLines(readiness);
  return (
    <Card className="rounded-2xl">
      <CardHeader compact
        icon={<meta.icon className="size-5" aria-hidden />}
        title={meta.full}
        description={`${phaseLabel(track.profile, track.phase)} · ${GEARBOX_META[track.gearbox].label.toLowerCase()}`}
        action={<TrainingBadge profile={track.profile} phase={track.phase} className="hidden sm:inline-flex" />}
      />
      <CardBody compact={compactLivret} className={compactLivret ? "space-y-2.5" : "space-y-4"}>
        {missing.length > 0 && (
          <Alert tone="info" title="Avant l'AFFI, il reste :">
            <ul className="list-disc space-y-0.5 pl-5">
              {missing.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Alert>
        )}
        {!compactLivret && <ParcoursChecklist steps={parcoursSteps(track, readiness, "equipe")} />}

        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl bg-subtle/70 ${compactLivret ? "px-2.5 py-2" : "px-3 py-2.5"}`}>
          <p className="text-sm">
            <span className="font-semibold text-ink">Carnet de bord de l&apos;élève</span>
            <span className="block text-ink-muted">
              {track.carnetUnlocked && track.affi
                ? `Ouvert depuis l'AFFI du ${formatDate(track.affi.validatedAt)}.`
                : "Verrouillé jusqu'à la validation de l'AFFI par le moniteur."}
            </span>
          </p>
          {track.carnetUnlocked ? (
            <Badge tone="success" icon={LockOpen}>
              Ouvert
            </Badge>
          ) : (
            <Badge icon={Lock}>Verrouillé</Badge>
          )}
        </div>

        <section aria-labelledby={`accompagnateurs-${studentId}`} className="space-y-1.5">
          <h3 id={`accompagnateurs-${studentId}`} className="flex items-center gap-2 font-bold text-ink">
            <Users className="size-4 text-brand" aria-hidden />
            Accompagnateurs
          </h3>
          <AccompagnateursEditor
            studentId={studentId}
            firstName={firstName}
            accompagnateurs={track.accompagnateurs}
            relationships={relationships}
            canManage={canManage}
          />
        </section>
      </CardBody>
    </Card>
  );
}
