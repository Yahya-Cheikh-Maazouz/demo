"use client";

// Tab 3 of the lesson sheet, « Évaluation & examen blanc » (M11, M13), two sub-tabs:
// - « Évaluation de départ (bilan pratique) »: the student's estimate and the points to check, then,
//   once the student signed the sheet and for an instructor the gérant granted "eleves.gerer", the 5
//   criteria out of 10 with the preconised hours and « Valider et fixer N h au dossier », queued as
//   EVALUATION_PRACTICAL_VALIDATE (works offline, like the client's tablet: the API applies the
//   validation at sync, or records a CONFLICT_REVIEW when the sheet changed at the office meanwhile).
//   Otherwise who validates, or the validation.
// - « Examen blanc (31 points + E) »: the Bureau's grid (MockExamForm), queued as MOCK_EXAM_SAVE on
//   the tablet (works offline), and the student's latest mock exams.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, ClipboardCheck, CloudUpload, Gauge, Lightbulb } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useFieldDraft, useStudentOverlay, useSync } from "@/components/moniteur/sync/use-sync";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import { rangeLabel, rangeSpoken } from "@/features/evaluation/meta";
import { PracticalEvaluationForm, EMPTY_PRACTICAL_DRAFT, type PracticalDraft } from "@/features/evaluation/practical/practical-evaluation-form";
import { cleanScores } from "@/features/evaluation/practical/practical-model";
import { STAFF_STATUS_META } from "@/features/evaluation/staff/meta";
import type { MockExamField, MockExamSubmitResult } from "@/features/examens-blancs/action-state";
import { formatTotal } from "@/features/examens-blancs/meta";
import { MockExamForm } from "@/features/examens-blancs/mock-exam-form";
import { MockExamList } from "@/features/examens-blancs/mock-exam-list";
import { cn } from "@/lib/cn";
import { formatDate, formatHours, formatPercent } from "@/lib/format";
import { newOperationId } from "@/lib/offline";
import { MOCK_EXAM_GRID, MOCK_EXAM_REPORT_MAX, isMockExamScore, mockExamFavorable, mockExamTotal } from "@/lib/pedagogy";
import type { EvaluationValidationInput, Filiere, InstructorEvaluation, MockExam, MockExamInput } from "@/lib/types";

type SubTab = "depart" | "examen";

type EvaluationTabProps = {
  lessonId: string;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    filiere: Filiere;
  } | null;
  evaluation: InstructorEvaluation | null;
  mockExams: MockExam[];
  /** Why no mock exam can be written here (read-only school, student no longer active…); null when possible. */
  lockedReason: string | null;
  readOnly: boolean;
};

export function EvaluationTab({ lessonId, student, evaluation, mockExams, lockedReason, readOnly }: EvaluationTabProps) {
  const uid = useId();
  const [sub, setSub] = useState<SubTab>("depart");
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabs: Array<{ id: SubTab; label: string }> = [
    { id: "depart", label: "Évaluation de départ (bilan pratique)" },
    { id: "examen", label: "Examen blanc (31 points + E)" },
  ];

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    setSub(tabs[next].id);
    refs.current[next]?.focus();
  }

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Évaluation ou examen blanc" className="inline-flex w-full flex-col gap-1 rounded-2xl bg-subtle p-1 sm:w-auto sm:flex-row">
        {tabs.map((tab, index) => {
          const selected = sub === tab.id;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                refs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`${uid}-${tab.id}`}
              aria-selected={selected}
              aria-controls={`${uid}-${tab.id}-panneau`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setSub(tab.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "min-h-12 rounded-xl px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                selected ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`${uid}-depart-panneau`} aria-labelledby={`${uid}-depart`} hidden={sub !== "depart"} tabIndex={0} className="outline-none">
        <StartingEvaluation
          lessonId={lessonId}
          studentId={student?.id ?? null}
          firstName={student?.firstName ?? "L'élève"}
          evaluation={evaluation}
          readOnly={readOnly}
        />
      </div>
      <div role="tabpanel" id={`${uid}-examen-panneau`} aria-labelledby={`${uid}-examen`} hidden={sub !== "examen"} tabIndex={0} className="outline-none">
        <MockExamSection lessonId={lessonId} student={student} mockExams={mockExams} lockedReason={lockedReason} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

function StartingEvaluation({
  lessonId,
  studentId,
  firstName,
  evaluation,
  readOnly,
}: {
  lessonId: string;
  studentId: string | null;
  firstName: string;
  evaluation: InstructorEvaluation | null;
  readOnly: boolean;
}) {
  const uid = useId();
  const sync = useSync();
  // Kept until the server's validation replaces the form: a refused one comes back with its scores.
  const [stored, setStored] = useFieldDraft<PracticalDraft>(`terrain:pratique:${lessonId}`, EMPTY_PRACTICAL_DRAFT);
  // The latest validation queued from this lesson sheet (waiting, or answered by the office / refused).
  const queued = [...sync.queue]
    .reverse()
    .find((item) => item.operation.type === "EVALUATION_PRACTICAL_VALIDATE" && item.operation.payload.lessonId === lessonId);
  const waiting =
    queued && (queued.state === "pending" || queued.state === "needs_confirmation") && queued.operation.type === "EVALUATION_PRACTICAL_VALIDATE"
      ? queued.operation.payload
      : null;
  const answered = queued && !waiting ? (queued.result?.message ?? null) : null;

  // Applied operations leave the queue: when the waiting validation is gone (not answered with a
  // refusal or an office review, which stay listed), the API fixed the hours. The sheet read online
  // is then reloaded; meanwhile « N h fixées au dossier » is shown (never the form again).
  const router = useRouter();
  const [watched, setWatched] = useState<{ id: string; hours: number } | null>(null);
  const [appliedHours, setAppliedHours] = useState<number | null>(null);
  const waitingId = waiting && queued ? queued.id : null;
  if (waiting && waitingId && watched?.id !== waitingId) setWatched({ id: waitingId, hours: waiting.finalHours });
  if (!waitingId && watched && sync.ready) {
    setWatched(null);
    if (!sync.queue.some((item) => item.id === watched.id)) setAppliedHours(watched.hours);
  }
  useEffect(() => {
    if (appliedHours !== null) router.refresh();
  }, [appliedHours, router]);

  /** The tablet's submitter: queues the validation (the form checked the fields with the API's rules). */
  async function submit(input: EvaluationValidationInput): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
    if (!studentId || !evaluation?.signedAt)
      return {
        ok: false,
        message: "Cette fiche ne peut pas être validée depuis la tablette : rouvrez-la avec du réseau.",
      };
    try {
      await sync.enqueue("EVALUATION_PRACTICAL_VALIDATE", {
        ...input,
        lessonId,
        studentId,
        signedAt: evaluation.signedAt,
      });
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : "La validation n'a pas pu être enregistrée sur cet appareil. Réessayez.",
      };
    }
    return {
      ok: true,
      message: sync.online
        ? `${formatHours(input.finalHours)} : envoi au dossier de ${firstName} en cours.`
        : `${formatHours(input.finalHours)} : enregistrée sur la tablette, elle part au dossier de ${firstName} au retour du réseau.`,
    };
  }

  if (!evaluation) {
    return (
      <Panel>
        <p className="text-sm text-ink-muted">
          Pas d&apos;évaluation de départ à afficher pour cet élève. Elle se lit en ligne : rouvrez la fiche avec du réseau si elle manque.
        </p>
      </Panel>
    );
  }

  const { result, validation, validationForm } = evaluation;
  const status = STAFF_STATUS_META[evaluation.status];
  const form = validationForm && evaluation.signedAt && evaluation.status === "signee" && result ? validationForm : null;
  const draft: PracticalDraft = {
    scores: form ? cleanScores(stored?.scores, form.practical) : {},
    hours: typeof stored?.hours === "string" ? stored.hours : null,
    comment: typeof stored?.comment === "string" ? stored.comment : "",
  };

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 font-bold text-ink">
              <ClipboardCheck className="size-5 text-brand" aria-hidden />
              Évaluation de départ (pré-contrat)
            </h3>
            <p className="mt-0.5 text-sm text-ink-muted">{evaluation.templateLabel}</p>
          </div>
          <Badge tone={status.tone} icon={status.icon}>
            <span className="sr-only">Statut : </span>
            {status.label}
          </Badge>
        </div>

        {!result ? (
          <p className="mt-3 text-sm text-ink-muted">{firstName} n&apos;a pas encore passé son évaluation de départ : elle se fait depuis son espace élève.</p>
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-brand-soft p-3.5">
                <dt className="text-xs font-semibold text-brand">Estimation de la fiche</dt>
                <dd className="mt-0.5 text-xl font-extrabold text-ink tabular-nums">
                  <span aria-hidden>{rangeLabel(result.range)}</span>
                  <span className="sr-only">{rangeSpoken(result.range)}</span>
                </dd>
                <dd className="text-sm text-ink-muted">Forfait {formatHours(result.packageHours)}</dd>
              </div>
              <div className="rounded-2xl bg-subtle p-3.5">
                <dt className="text-xs font-semibold text-ink-muted">Profil global</dt>
                <dd className="mt-0.5 text-xl font-extrabold text-ink tabular-nums">{formatPercent(result.percent)}</dd>
                <dd className="text-sm text-ink-muted tabular-nums">
                  {result.points} / {result.maxPoints} points
                </dd>
              </div>
            </dl>
            {result.attentionPoints.length > 0 && !validation && (
              <section aria-labelledby={`${uid}-attention`} className="mt-4">
                <h4 id={`${uid}-attention`} className="text-sm font-bold text-ink">
                  À vérifier pendant le bilan pratique
                </h4>
                <ul className="mt-2 space-y-2">
                  {result.attentionPoints.map((point) => (
                    <li key={point} className="flex items-start gap-2 rounded-xl bg-subtle px-3 py-2.5 text-sm text-ink">
                      <Lightbulb className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                      {point}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </Panel>

      {!validation && appliedHours !== null ? (
        <Panel>
          <p role="status" className="flex items-start gap-2 text-sm text-ink">
            <BadgeCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
            <span>
              Validée à votre nom : <span className="font-bold">{formatHours(appliedHours)} fixées au dossier</span> de {firstName}.
            </span>
          </p>
        </Panel>
      ) : !validation && waiting ? (
        <Panel>
          <p role="status" className="flex items-start gap-2 text-sm text-ink">
            <CloudUpload className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
            <span>
              Validation enregistrée sur la tablette : <span className="font-bold">{formatHours(waiting.finalHours)} à fixer au dossier</span>.{" "}
              {sync.online ? "Envoi en cours…" : "Elle part au bureau au retour du réseau."}
            </span>
          </p>
        </Panel>
      ) : validation ? (
        <Panel>
          <p className="flex items-start gap-2 text-sm text-ink">
            <BadgeCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
            <span>
              Validée le {formatDate(validation.validatedAt)} par {validation.validatedBy} :{" "}
              <span className="font-bold">{formatHours(validation.finalHours)} fixées au dossier</span>
              {validation.preconisedHours !== null && validation.preconisedHours !== validation.finalHours
                ? ` (${formatHours(validation.preconisedHours)} préconisées)`
                : ""}
              .
            </span>
          </p>
          {validation.practicalScores.length > 0 && (
            <>
              <p className="mt-3 flex items-center gap-2 text-sm font-bold text-ink tabular-nums">
                <Gauge className="size-4 text-brand" aria-hidden />
                Bilan pratique : {validation.practicalPoints} / {validation.practicalMax} points
              </p>
              <ul className="mt-2 divide-y divide-line text-sm">
                {validation.practicalScores.map((score, index) => (
                  <li key={score.id} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="min-w-0 text-ink-muted">
                      {index + 1}. {score.label}
                    </span>
                    <span className="shrink-0 font-bold text-ink tabular-nums">
                      {score.score} / {score.max}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      ) : form && result ? (
        readOnly ? (
          <ReadOnlyNotice>La fiche ne peut pas être validée pour le moment. Voyez avec l&apos;accueil.</ReadOnlyNotice>
        ) : (
          <>
            {answered && (
              <Alert tone="warning" title="Validation non appliquée">
                {answered}
              </Alert>
            )}
            <PracticalEvaluationForm
              target={{ lessonId }}
              firstName={firstName}
              criteria={form.practical}
              preconisationGearbox={form.preconisationGearbox}
              range={form.range}
              packageHours={result.packageHours}
              legalMinimumHours={form.legalMinimumHours}
              hoursBounds={form.finalHoursBounds}
              draft={draft}
              onDraftChange={setStored}
              submit={submit}
            />
          </>
        )
      ) : result ? (
        <Panel>
          <p className="text-sm text-ink-muted">
            {evaluation.signedAt
              ? `Fiche signée par ${firstName} le ${formatDate(evaluation.signedAt)}. Après le bilan pratique, l'accueil ou le gérant valide la fiche et fixe le volume retenu.`
              : `${firstName} doit encore signer sa fiche depuis son espace élève : la validation se fait ensuite.`}
          </p>
        </Panel>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

function MockExamSection({
  lessonId,
  student,
  mockExams,
  lockedReason,
}: {
  lessonId: string;
  student: EvaluationTabProps["student"];
  mockExams: MockExam[];
  lockedReason: string | null;
}) {
  const uid = useId();
  const sync = useSync();
  const overlay = useStudentOverlay(student?.id ?? "");
  const waiting = overlay?.mockExams.length ?? 0;

  /** The tablet's submitter: checks the grid as the API does, then queues MOCK_EXAM_SAVE. */
  async function submit(input: MockExamInput): Promise<MockExamSubmitResult> {
    const fieldErrors: Partial<Record<MockExamField, string>> = {};
    for (const c of MOCK_EXAM_GRID) {
      if (!isMockExamScore(input.scores[c.id], c.max)) fieldErrors[`scores.${c.id}` as const] = `Indiquez une note de 0 à ${c.max} (demi-points possibles).`;
    }
    const report = input.report.trim();
    if (!report) fieldErrors.report = "Rédigez le compte-rendu pédagogique.";
    else if (report.length > MOCK_EXAM_REPORT_MAX) fieldErrors.report = "2 000 caractères au maximum.";
    if (Object.keys(fieldErrors).length > 0)
      return {
        ok: false,
        code: "invalide",
        message: "Vérifiez les champs signalés.",
        fieldErrors,
      };
    try {
      await sync.enqueue("MOCK_EXAM_SAVE", {
        ...input,
        report,
        lessonId,
        mockExamId: newOperationId(),
      });
    } catch (error) {
      return {
        ok: false,
        code: "appareil",
        message: error instanceof Error ? error.message : "Le bilan n'a pas pu être enregistré sur cet appareil. Réessayez.",
      };
    }
    const total = mockExamTotal(input.scores);
    const verdict = mockExamFavorable(total, input.eliminatingError) ? "favorable" : "défavorable";
    return {
      ok: true,
      message: `${formatTotal(total)}, ${verdict}. ${
        sync.online ? "Envoi au dossier de l'élève en cours." : "Enregistré sur la tablette : il part au dossier de l'élève au retour du réseau."
      }`,
    };
  }

  if (!student) {
    return (
      <Panel>
        <p className="text-sm text-ink-muted">
          Cet élève ne fait plus partie de vos élèves actifs : l&apos;examen blanc se rédige depuis son dossier, à l&apos;accueil.
        </p>
      </Panel>
    );
  }

  return (
    <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_20rem] @4xl:items-start">
      <Panel>
        <h3 className="mb-4 flex items-center gap-2 font-bold text-ink">
          <ClipboardCheck className="size-5 text-brand" aria-hidden />
          Rédiger le bilan d&apos;examen blanc
        </h3>
        {lockedReason ? (
          <p className="text-sm text-ink-muted">{lockedReason}</p>
        ) : (
          <MockExamForm
            students={[
              {
                id: student.id,
                firstName: student.firstName,
                lastName: student.lastName,
                filiere: student.filiere,
              },
            ]}
            lessonId={lessonId}
            submit={submit}
            submitLabel="Publier dans le dossier élève"
          />
        )}
      </Panel>
      <section aria-labelledby={`${uid}-archive`} className="rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5">
        <h3 id={`${uid}-archive`} className="font-bold text-ink">
          Derniers examens blancs
        </h3>
        {waiting > 0 && (
          <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-warning">
            <CloudUpload className="size-3.5" aria-hidden />
            {waiting > 1 ? `${waiting} bilans sur la tablette, en attente d'envoi` : "1 bilan sur la tablette, en attente d'envoi"}
          </p>
        )}
        {mockExams.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">Aucun examen blanc archivé pour {student.firstName}.</p>
        ) : (
          <MockExamList exams={mockExams} headingLevel="h4" compact className="mt-3" />
        )}
      </section>
    </div>
  );
}

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-3xl border border-line/80 bg-surface p-4 shadow-card sm:p-5", className)}>{children}</section>;
}
