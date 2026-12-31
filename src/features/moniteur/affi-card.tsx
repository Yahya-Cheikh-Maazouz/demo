import type { ReactNode } from "react";
import { CircleCheck, CircleX, Route } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ReadOnlyGate } from "@/features/abonnement/read-only-gate";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { AffiDownloads, ReviewHistory } from "@/features/parcours/affi-documents";
import { GEARBOX_META, TRAINING_PROFILE_META, affiLines, missingLines } from "@/features/parcours/training-meta";
import { formatDate, formatDateLong, formatDuration, formatHours, formatPercent } from "@/lib/format";
import type { InstructorTraining, LessonStatus, RdvPrealableBlock } from "@/lib/types";
import { AffiSheet } from "./affi-sheet";
import { LessonKindForm } from "./affi-lesson-kind";
import { RdvPrealableForm } from "./affi-rdv-form";
import { TrainingReviewForm } from "./affi-review-form";

const READ_ONLY_TEXT = "L'espace de l'auto-école est en lecture seule : rien ne peut être enregistré pour le moment. Voyez avec l'accueil.";

const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

/** One prerequisite: met or missing, said in words and with an icon (never by color alone). */
function Prerequisite({ met, label, children }: { met: boolean; label: string; children: ReactNode }) {
  const Icon = met ? CircleCheck : CircleX;
  return (
    <li className="flex items-start gap-3 py-3 pc:text-sm">
      <Icon className={met ? "mt-0.5 size-5 shrink-0 text-success" : "mt-0.5 size-5 shrink-0 text-danger"} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-semibold text-ink">{label}</span>
          <span className={met ? "text-sm font-semibold text-success" : "text-sm font-semibold text-danger"}>{met ? "Validé" : "Manquant"}</span>
        </p>
        <p className="text-sm text-ink-muted">{children}</p>
      </div>
    </li>
  );
}

const RDV_BLOCK_TEXT: Record<Exclude<RdvPrealableBlock, "deja" | "affi">, (duration: number) => string> = {
  a_venir: () => "Il s'enregistre le jour du rendez-vous, une fois effectué : revenez sur cette leçon ce jour-là.",
  duree: (duration) => `Le rendez-vous préalable dure 2 h : cette leçon dure ${formatHours(duration)}. Enregistrez-le depuis la leçon de 2 h.`,
  lecon: () => "Il s'enregistre sur une leçon de conduite confirmée ou effectuée.",
};

/**
 * AAC / CS student of the lesson: the prerequisites of the AFFI, the end-of-training reviews and
 * "Générer l'AFFI" (signature on the phone), then the rendez-vous préalable. Nothing for a B student (`training` null).
 */
export function AffiCard({ training, lessonStatus }: { training: InstructorTraining | null; lessonStatus: LessonStatus }) {
  if (!training) return null;
  const { student, readiness, affi, affiRevision, reviews, reviewRequest, authorizationIssue, rdvPrealable, profile, gearbox, phase } = training;
  const name = fullName(student);
  const meta = TRAINING_PROFILE_META[profile];
  const { hours, competences } = readiness;
  const lessonUsable = lessonStatus !== "a_confirmer" && lessonStatus !== "annule";
  const missing = missingLines(readiness);
  const reasonId = `affi-raison-${training.lessonId}`;

  return (
    <Card className="@container">
      <CardHeader
        icon={<Route className="size-5" aria-hidden />}
        title={meta.label}
        description={`${phase === "accompagnement" ? "Formation initiale terminée" : "Formation initiale"} · ${GEARBOX_META[gearbox].label.toLowerCase()}, ${formatHours(hours.required)} minimum`}
      />
      <CardBody className="space-y-5">
        {affi && (
          <div className="space-y-3">
            {affiRevision ? (
              <Alert tone="warning" title={`AFFI du ${formatDate(affi.validatedAt)} à réviser`}>
                {affiRevision} L&apos;exemplaire déjà généré reste conservé.
              </Alert>
            ) : (
              <Alert tone="success" title={`AFFI générée le ${formatDate(affi.validatedAt)}`}>
                Signée par {fullName(affi.instructor)}. Le carnet de bord de {student.firstName} est ouvert.
              </Alert>
            )}
            <figure className="rounded-2xl border border-line bg-surface p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- data URL of the signature, nothing to optimize */}
              <img src={affi.signatureDataUrl} alt={`Signature de l'AFFI par ${fullName(affi.instructor)}`} className="h-24 w-full object-contain" />
            </figure>
            <AffiDownloads affi={affi} href={`/moniteur/lecons/${encodeURIComponent(training.lessonId)}/affi`} />
          </div>
        )}
        {(!affi || affiRevision) && (
          <div className="grid gap-5 @3xl:grid-cols-2 @3xl:gap-6">
            <section aria-labelledby={`${reasonId}-titre`}>
              <h3 id={`${reasonId}-titre`} className="font-bold text-ink">
                Prérequis de l&apos;attestation de fin de formation initiale
              </h3>
              <ul className="mt-1 divide-y divide-line">
                <Prerequisite met={readiness.codeObtainedAt !== null} label="Code de la route (ETG)">
                  {readiness.codeObtainedAt ? `Obtenu le ${formatDate(readiness.codeObtainedAt)}` : "Pas encore obtenu (l'accueil l'indique)"}
                </Prerequisite>
                {competences.map((c) => (
                  <Prerequisite key={c.code} met={c.status === "acquis"} label={`${c.code} · ${c.label}`}>
                    {formatPercent(c.progress)} au livret{c.status === "acquis" ? "" : " : à valider (75 % au moins)"}
                  </Prerequisite>
                ))}
                <Prerequisite met={hours.done >= hours.required} label="Heures de conduite">
                  {formatDuration(hours.done)} effectuées sur {formatHours(hours.required)} minimum
                  {hours.done < hours.required && `, il reste ${formatDuration(hours.required - hours.done)}`}
                </Prerequisite>
                {hours.requiredOpenRoad !== null && (
                  <Prerequisite met={(hours.openRoad ?? 0) >= hours.requiredOpenRoad} label="Sur voies ouvertes à la circulation">
                    {formatDuration(hours.openRoad ?? 0)} sur {formatHours(hours.requiredOpenRoad)} minimum
                  </Prerequisite>
                )}
                <Prerequisite met={Boolean(readiness.review?.favorable)} label="Bilan de fin de formation">
                  {readiness.review ? `${readiness.review.favorable ? "Favorable" : "Défavorable"}, le ${formatDate(readiness.review.at)}` : "Pas encore fait"}
                </Prerequisite>
              </ul>
            </section>

            <div className="min-w-0 space-y-4 border-line @max-3xl:border-t @max-3xl:pt-5 @3xl:border-l @3xl:pl-6">
              <section aria-labelledby={`${reasonId}-bilan`} className="space-y-3">
                <div>
                  <h3 id={`${reasonId}-bilan`} className="font-bold text-ink">
                    Bilan de fin de formation
                  </h3>
                  <p className="mt-0.5 text-sm text-ink-muted">
                    {reviewRequest
                      ? `Demandé le ${formatDate(reviewRequest.at)} par ${reviewRequest.by}.`
                      : "Il peut se faire à tout moment, même avant le minimum d'heures. C'est votre décision : rien n'est déduit des heures ni du texte."}
                  </p>
                </div>
                <ReviewHistory reviews={reviews} />
                {authorizationIssue ? (
                  <Alert tone="warning">{authorizationIssue} Votre auto-école la renseigne dans Réglages, Conformité.</Alert>
                ) : lessonUsable ? (
                  <ReadOnlyGate fallback={<ReadOnlyNotice>{READ_ONLY_TEXT}</ReadOnlyNotice>}>
                    <TrainingReviewForm key={reviews.length} lessonId={training.lessonId} />
                  </ReadOnlyGate>
                ) : null}
              </section>

              <div id={reasonId}>
                {!readiness.ready ? (
                  <Alert tone="warning" title="L'AFFI ne peut pas encore être générée">
                    <ul className="list-disc space-y-0.5 pl-5">
                      {missing.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    {readiness.missing.includes("competences") && <p className="mt-1.5">Mettez à jour le livret ci-dessus si besoin.</p>}
                  </Alert>
                ) : !lessonUsable ? (
                  <Alert tone="neutral">L&apos;AFFI se génère depuis une leçon confirmée ou effectuée de {student.firstName}.</Alert>
                ) : (
                  <p className="text-sm text-ink-muted">
                    Tous les prérequis sont validés. Vous relisez l&apos;attestation puis vous la signez.
                  </p>
                )}
              </div>
              <ReadOnlyGate fallback={<ReadOnlyNotice>{READ_ONLY_TEXT}</ReadOnlyNotice>}>
                <AffiSheet
                  lessonId={training.lessonId}
                  studentName={name}
                  summary={`${meta.label} · ${GEARBOX_META[gearbox].label.toLowerCase()}`}
                  preview={affiLines(training.subject, readiness)}
                  revising={affi !== null}
                  ready={readiness.ready && lessonUsable && !authorizationIssue}
                  describedBy={reasonId}
                />
              </ReadOnlyGate>
            </div>
          </div>
        )}

        {training.lessonKindChoices.length > 0 && (
          <section aria-labelledby={`${reasonId}-nature`} className="border-t border-line pt-5">
            <h3 id={`${reasonId}-nature`} className="font-bold text-ink">
              Nature de la leçon
            </h3>
            <div className="mt-1">
              <ReadOnlyGate fallback={<ReadOnlyNotice>{READ_ONLY_TEXT}</ReadOnlyNotice>}>
                <LessonKindForm
                  lessonId={training.lessonId}
                  studentFirstName={student.firstName}
                  current={training.lessonKind}
                  afterAffi={training.lessonAfterAffi}
                  choices={training.lessonKindChoices}
                />
              </ReadOnlyGate>
            </div>
          </section>
        )}

        <section aria-labelledby={`${reasonId}-rdv`} className="border-t border-line pt-5">
          <h3 id={`${reasonId}-rdv`} className="font-bold text-ink">
            Rendez-vous préalable (2 h)
          </h3>
          {rdvPrealable ? (
            <p className="mt-1 flex items-start gap-2 text-sm text-ink-muted">
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              <span>
                <span className="font-semibold text-ink">Effectué</span> le {formatDateLong(rdvPrealable.date).toLowerCase()} avec{" "}
                {fullName(rdvPrealable.instructor)} et {rdvPrealable.accompagnateur}.
              </span>
            </p>
          ) : !affi ? (
            <p className="mt-1 text-sm text-ink-muted">
              Après l&apos;AFFI : 2 h avec {student.firstName} et au moins un accompagnateur, dans la voiture de l&apos;auto-école.
            </p>
          ) : training.rdvPrealableBlock && training.rdvPrealableBlock !== "deja" && training.rdvPrealableBlock !== "affi" ? (
            <p className="mt-1 text-sm text-ink-muted">{RDV_BLOCK_TEXT[training.rdvPrealableBlock](training.lessonDurationHours)}</p>
          ) : (
            <div className="mt-3">
              <p className="mb-3 text-sm text-ink-muted">
                À enregistrer une fois les 2 h effectuées avec {student.firstName} et au moins un accompagnateur.
              </p>
              <ReadOnlyGate fallback={<ReadOnlyNotice>{READ_ONLY_TEXT}</ReadOnlyNotice>}>
                <RdvPrealableForm lessonId={training.lessonId} studentFirstName={student.firstName} accompagnateurs={training.accompagnateurs} />
              </ReadOnlyGate>
            </div>
          )}
        </section>
      </CardBody>
    </Card>
  );
}
