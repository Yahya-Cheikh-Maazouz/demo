// « Suivi terrain » of the staff student file (client feedback of 23 Nov 2026, M14): what the
// instructors recorded on the tablet (« Terrain ») and at the office (« Bureau »): hours réalisées /
// évaluées, the REMC grid with its sub-competencies, the annotated schemas, every observation
// (private ones included, marked as such), the mock exams and the proofs of the lessons closed and
// signed. Read-only: the instructors write these records.

import Link from "next/link";
import { ClipboardCheck, Fingerprint, MessageSquareText, Scale, Shapes, TabletSmartphone } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { TONE_SOFT, type Tone } from "@/components/ui/tone";
import { MockExamAppointments, MockExamList } from "@/features/examens-blancs/mock-exam-list";
import { formatTotal, verdictOf } from "@/features/examens-blancs/meta";
import { COMPETENCE_STATUS_META } from "@/features/suivi/competence-meta";
import { ObservationList, SchemaGallery } from "@/features/suivi/field-records";
import { getStudentFieldRecord } from "@/lib/api/gestion";
import { cn } from "@/lib/cn";
import { SealDetails } from "../seal-details";
import { ClosingTools } from "./closing-tools";
import { formatDate, formatHours, formatPercent, formatTime } from "@/lib/format";
import { FILIERE_LABELS, REMC_MAX_LEVEL, remcLevelLabel } from "@/lib/pedagogy";
import type { FieldHours, RemcGrid, RemcLevel, StaffFieldRecord } from "@/lib/types";

/** Anchor of the card in the student file. */
export const FIELD_RECORD_ANCHOR = "suivi-terrain";

const OBSERVATIONS_SHOWN = 5;
const PROOFS_SHOWN = 5;

const LEVEL_TONES: Record<RemcLevel, Tone> = { 0: "neutral", 1: "info", 2: "warning", 3: "success" };

const EVALUATED_SOURCE: Record<NonNullable<FieldHours["evaluatedSource"]>, string> = {
  validation: "Volume retenu à l'évaluation de départ",
  estimation: "Forfait estimé par l'évaluation de départ",
};

const sectionTitle = "text-sm font-bold text-ink";

function Stat({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <div className="rounded-xl bg-subtle/70 px-3 py-2.5">
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-extrabold tracking-[-0.02em] text-ink tabular-nums">{value}</dd>
      {detail && <dd className="mt-0.5 text-xs text-ink-subtle">{detail}</dd>}
    </div>
  );
}

/** Render inside <Suspense>. Nothing for an unknown student. */
export async function FieldRecordCard({ studentId, record: providedRecord, canCorrect = false }: { studentId: string; record?: StaffFieldRecord | null; /** "planning.presence": corrects a closed lesson. */ canCorrect?: boolean }) {
  const record = providedRecord === undefined ? await getStudentFieldRecord(studentId) : providedRecord;
  if (!record) return null;
  const { hours, remc, schemas, observations, mockExams, proofs, student } = record;
  const lastExam = mockExams[0] ?? null;
  const lastVerdict = lastExam ? verdictOf(lastExam.favorable) : null;
  const recentObservations = observations.slice(0, OBSERVATIONS_SHOWN);
  const olderObservations = observations.slice(OBSERVATIONS_SHOWN);

  return (
    <Card id={FIELD_RECORD_ANCHOR} className="scroll-mt-24">
      <CardHeader compact
        title="Suivi terrain"
        description={`Saisi par les moniteurs sur la tablette et au bureau · ${FILIERE_LABELS[student.filiere]}`}
        icon={<TabletSmartphone className="size-5" aria-hidden />}
        action={
          record.openConflicts > 0 ? (
            <Badge tone="warning" icon={Scale}>
              {record.openConflicts} {record.openConflicts > 1 ? "conflits" : "conflit"} à arbitrer
            </Badge>
          ) : undefined
        }
      />
      <CardBody className="space-y-2.5 px-3 py-2.5 staff:lg:px-3 staff:lg:py-2.5">
        {record.openConflicts > 0 && (
          <p className="text-sm text-ink-muted">
            Une saisie de tablette sur ce dossier attend votre décision :{" "}
            <Link href="/gestion" className="font-semibold text-brand underline-offset-2 hover:underline">
              arbitrer dans « À traiter »
            </Link>
            .
          </p>
        )}

        <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label="Heures réalisées" value={formatHours(hours.done)} detail="Leçons de conduite et examens blancs effectués" />
          <Stat
            label="Heures évaluées"
            value={hours.evaluated === null ? "—" : formatHours(hours.evaluated)}
            detail={hours.evaluatedSource ? EVALUATED_SOURCE[hours.evaluatedSource] : "Évaluation de départ pas encore faite"}
          />
          <Stat label="Progression REMC" value={formatPercent(remc.percent)} detail="Toutes compétences confondues" />
          <Stat
            label="Dernier examen blanc"
            value={lastExam && lastVerdict ? lastVerdict.label : "—"}
            detail={lastExam ? `${formatTotal(lastExam.total, lastExam.max)} · ${formatDate(lastExam.date)}` : "Aucun examen blanc publié"}
          />
        </dl>

        <section aria-labelledby="suivi-terrain-remc">
          <h3 id="suivi-terrain-remc" className={sectionTitle}>
            Livret REMC : sous-compétences
          </h3>
          <RemcGridSummary grid={remc} />
        </section>

        <section aria-labelledby="suivi-terrain-schemas">
          <h3 id="suivi-terrain-schemas" className={sectionTitle}>
            Schémas annotés ({schemas.length})
          </h3>
          {schemas.length === 0 ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
              <Shapes className="size-4 shrink-0 text-ink-subtle" aria-hidden />
              Aucun schéma : les moniteurs les dessinent sur la tablette pendant la leçon.
            </p>
          ) : (
            <SchemaGallery schemas={schemas} audience="staff" headingLevel="h4" className="mt-2.5" />
          )}
        </section>

        <section aria-labelledby="suivi-terrain-observations">
          <h3 id="suivi-terrain-observations" className={sectionTitle}>
            Observations & bilans ({observations.length})
          </h3>
          {observations.length === 0 ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
              <MessageSquareText className="size-4 shrink-0 text-ink-subtle" aria-hidden />
              Aucune observation pour l&apos;instant.
            </p>
          ) : (
            <>
              <ObservationList observations={recentObservations} audience="staff" headingLevel="h4" className="mt-2.5" />
              {olderObservations.length > 0 && (
                <details className="group mt-3">
                  <summary className="-mx-1 inline-flex min-h-(--button-height) cursor-pointer items-center rounded-lg px-1 text-sm font-semibold text-brand hover:bg-brand-soft">
                    <span className="group-open:hidden">
                      Voir {olderObservations.length > 1 ? `les ${olderObservations.length} observations plus anciennes` : "l'observation plus ancienne"}
                    </span>
                    <span className="hidden group-open:inline">Masquer les observations plus anciennes</span>
                  </summary>
                  <ObservationList observations={olderObservations} audience="staff" headingLevel="h4" className="mt-3" />
                </details>
              )}
            </>
          )}
        </section>

        <section aria-labelledby="suivi-terrain-examens">
          <h3 id="suivi-terrain-examens" className={sectionTitle}>
            Examens blancs ({mockExams.length})
          </h3>
          <MockExamAppointments appointments={record.mockExamAppointments} className="mt-2" />
          {mockExams.length === 0 ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
              <ClipboardCheck className="size-4 shrink-0 text-ink-subtle" aria-hidden />
              Aucun examen blanc publié pour {student.firstName}.
            </p>
          ) : (
            <MockExamList exams={mockExams} headingLevel="h4" compact className="mt-2.5" />
          )}
        </section>

        <ProofList proofs={proofs} unproven={record.unproven} canCorrect={canCorrect} />
      </CardBody>
    </Card>
  );
}

/** C1 to C4: % and status in words, then each sub-competency with its level in words (0 to 3). */
function RemcGridSummary({ grid }: { grid: RemcGrid }) {
  return (
    <>
      <ul className="mt-2 grid gap-2 lg:grid-cols-2">
        {grid.competences.map((competence) => {
          const status = COMPETENCE_STATUS_META[competence.status];
          return (
            <li key={competence.code} className="rounded-xl border border-line p-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h4 className="min-w-0 text-sm font-bold text-ink">
                  {competence.code} · {competence.title}
                </h4>
                <span className="text-sm font-bold text-ink tabular-nums">{formatPercent(competence.percent)}</span>
              </div>
              <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-subtle">
                <div
                  className={cn("h-full rounded-full", competence.status === "acquis" ? "bg-success" : "bg-brand")}
                  style={{ width: `${Math.min(100, Math.max(0, competence.percent))}%` }}
                />
              </div>
              <p className="mt-2">
                <Badge tone={status.tone} icon={status.icon}>
                  {status.label}
                </Badge>
              </p>
              <ul className="mt-1.5 space-y-1 border-t border-line pt-1.5">
                {competence.skills.map((skill) => (
                  <li key={skill.id} className="flex items-start justify-between gap-3 text-sm">
                    <span className="min-w-0 text-ink-muted">{skill.label}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span aria-hidden className="flex gap-0.5">
                        {Array.from({ length: REMC_MAX_LEVEL }, (_, i) => (
                          <span
                            key={i}
                            className={cn("h-2 w-3 rounded-full", i < skill.level ? (skill.level === REMC_MAX_LEVEL ? "bg-success" : "bg-brand") : "bg-subtle")}
                          />
                        ))}
                      </span>
                      <span className={cn("w-28 rounded-full px-2 py-0.5 text-center text-xs font-semibold", TONE_SOFT[LEVEL_TONES[skill.level]])}>
                        {remcLevelLabel(skill.level)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-ink-subtle">
        {grid.updatedAt
          ? `Dernière mise à jour le ${formatDate(grid.updatedAt)}${grid.updatedBy ? ` par ${grid.updatedBy}` : ""}.`
          : "Pas encore évalué par un moniteur."}
      </p>
    </>
  );
}

const SIGNER_WORDS: Record<StaffFieldRecord["proofs"][number]["signer"], string> = {
  eleve: "Signée par l'élève",
  representant_legal: "Signée par le représentant légal",
};

/** The latest lessons closed with a proof: tablet (timestamp + SHA-256 fingerprint) or émargement. */
function ProofList({ proofs, unproven, canCorrect }: { proofs: StaffFieldRecord["proofs"]; unproven: number; canCorrect: boolean }) {
  const shown = proofs.slice(0, PROOFS_SHOWN);
  return (
    <section aria-labelledby="suivi-terrain-preuves">
      <h3 id="suivi-terrain-preuves" className={sectionTitle}>
        Séances clôturées et signées ({proofs.length})
      </h3>
      {shown.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">Aucune séance clôturée avec signature pour l&apos;instant.</p>
      ) : (
        <ul className="mt-2.5 divide-y divide-line rounded-2xl border border-line">
          {shown.map((proof) => (
            <li key={proof.lessonId} className="px-3.5 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="font-semibold text-ink">
                  <time dateTime={proof.start}>{formatDate(proof.start)}</time> · {formatHours(proof.durationHours)} avec {proof.instructor}
                </p>
                <Badge tone={proof.source === "tablette" ? "info" : "neutral"} icon={proof.source === "tablette" ? TabletSmartphone : ClipboardCheck}>
                  {proof.source === "tablette" ? "Tablette" : "Émargement"}
                </Badge>
              </div>
              <p className="mt-0.5 text-ink-muted">
                {SIGNER_WORDS[proof.signer]} ({proof.signerName}) le <time dateTime={proof.signedAtLocal}>{formatDate(proof.signedAtLocal)}</time> à{" "}
                {formatTime(proof.signedAtLocal)}
              </p>
              {proof.fingerprint ? (
                <>
                  <SealDetails sealed={proof.sealed} className="mt-1 text-ink-muted" />
                  {proof.corrections?.map((c) => (
                    <p key={c.version} className="mt-1 text-ink">
                      Version {c.version} : {formatHours(c.durationHours)}, corrigée par {c.by} le {formatDate(c.at)} à {formatTime(c.at)}, sans nouvelle signature. Motif : {c.reason}
                    </p>
                  ))}
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-ink-subtle">
                    <Fingerprint className="mt-px size-3.5 shrink-0" aria-hidden />
                    <span className="min-w-0">
                      Empreinte locale de démonstration (SHA-256) : <span className="font-mono break-all text-ink-muted">{proof.fingerprint}</span>
                    </span>
                  </p>
                  <ClosingTools
                    lessonId={proof.lessonId}
                    title={`Séance du ${formatDate(proof.start)} avec ${proof.instructor}`}
                    hours={proof.currentHours}
                    seen={proof.corrections?.at(-1)?.fingerprint ?? proof.fingerprint}
                    canCorrect={canCorrect}
                  />
                </>
              ) : (
                <p className="mt-1 text-xs text-ink-subtle">Ancien émargement : aucune empreinte n&apos;a été enregistrée pour cette séance.</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {unproven > 0 && (
        <p className="mt-2 text-xs text-ink-subtle">
          {unproven > 1 ? `${unproven} leçons effectuées n'ont` : "1 leçon effectuée n'a"} pas de signature enregistrée sur la tablette (historique sans empreinte).
        </p>
      )}
      {proofs.length > shown.length && (
        <p className="mt-2 text-xs text-ink-subtle">
          Les {shown.length} plus récentes sur {proofs.length}. L&apos;historique complet est dans la liste des leçons.
        </p>
      )}
    </section>
  );
}

export function FieldRecordCardSkeleton() {
  return (
    <Card className="p-5">
      <LoadingLabel>Chargement du suivi terrain…</LoadingLabel>
      <div className="flex items-start gap-3">
        <Skeleton className="size-9 rounded-xl" />
        <div className="flex-1">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        </div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="mt-7 grid gap-3 lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-56 rounded-2xl" />
        ))}
      </div>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="aspect-8/5 w-full rounded-xl" />
        ))}
      </div>
    </Card>
  );
}
