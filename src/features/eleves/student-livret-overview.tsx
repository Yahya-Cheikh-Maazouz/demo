import Link from "next/link";
import {
  BookOpenCheck,
  CalendarPlus,
  CarFront,
  Check,
  CircleDashed,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  MessageSquareText,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { dayKey, formatDateShort, formatHours, formatPercent, formatTime } from "@/lib/format";
import type { AffiReadiness, Lesson, StaffEvaluation, StaffFieldRecord, StudentProfile, TrainingStepId, TrainingTrack } from "@/lib/types";
import { JourneyStepDate } from "@/features/parcours/journey-step-date";

type StepTone = "success" | "info" | "warning" | "neutral";
type JourneyStep = { id: TrainingStepId | null; label: string; detail: string; state: string; tone: StepTone; complete: boolean; canSchedule: boolean; targetDate: string | null };

const STEP_TONE: Record<StepTone, string> = {
  success: "text-success",
  info: "text-info",
  warning: "text-warning",
  neutral: "text-ink-subtle",
};

const COMPETENCE_TONE = {
  C1: "text-brand",
  C2: "text-info",
  C3: "text-success",
  C4: "text-warning",
} as const;

function ProgressRing({ value, label, tone }: { value: number | null; label: string; tone: string }) {
  const safeValue = Math.min(100, Math.max(0, value ?? 0));
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  return (
    <span role="img" aria-label={`${label} : ${value === null ? "pas encore évaluée" : `${value} %`}`} className={`relative flex size-10 shrink-0 items-center justify-center ${tone}`}>
      <svg viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
        <circle cx="20" cy="20" r={radius} fill="none" stroke="var(--color-line)" strokeWidth="3" />
        {value !== null && <circle cx="20" cy="20" r={radius} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${circumference}`} strokeDashoffset={circumference * (1 - safeValue / 100)} />}
      </svg>
      <span className="relative text-[10px] font-bold tabular-nums text-ink">{value === null ? "—" : `${value}%`}</span>
    </span>
  );
}

function evaluationMeta(evaluation: StaffEvaluation | null) {
  if (!evaluation) return { label: "À réaliser", tone: "warning" as const, date: null };
  const status = {
    a_realiser: { label: "À réaliser", tone: "warning" as const },
    terminee: { label: "Signature attendue", tone: "warning" as const },
    signee: { label: "À valider", tone: "info" as const },
    validee: { label: "Validée", tone: "success" as const },
  }[evaluation.status];
  const date = evaluation.validation?.validatedAt ?? evaluation.studentSignature?.signedAt ?? evaluation.result?.submittedAt ?? null;
  return { ...status, date };
}

function lessonOfType(lessons: Lesson[], type: Lesson["type"], now: string, completedOnly = false) {
  return lessons
    .filter((lesson) => lesson.type === type && lesson.status !== "annule" && (!completedOnly || lesson.status === "effectue"))
    .sort((a, b) => completedOnly ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start))
    .find((lesson) => (completedOnly ? true : lesson.start >= now)) ?? null;
}

function journeySteps({
  student,
  track,
  readiness,
  record,
  evaluation,
  upcoming,
  history,
  now,
}: {
  student: StudentProfile;
  track: TrainingTrack | null;
  readiness: AffiReadiness | null;
  record: StaffFieldRecord | null;
  evaluation: StaffEvaluation | null;
  upcoming: Lesson[];
  history: Lesson[];
  now: string;
}): JourneyStep[] {
  const lessons = [...history, ...upcoming];
  const completedDriving = lessons.some((lesson) => lesson.type === "conduite" && lesson.status === "effectue");
  const plannedDriving = lessonOfType(upcoming, "conduite", now);
  const completedPedagogy = lessonOfType(history, "rdv_pedagogique", now, true);
  const plannedPedagogy = lessonOfType(upcoming, "rdv_pedagogique", now);
  const evaluationStatus = evaluationMeta(evaluation);
  const remcPercent = record?.remc.percent ?? null;
  const remcDone = remcPercent === 100;
  const remcStarted = Boolean(record?.remc.updatedAt) || (remcPercent !== null && remcPercent > 0);
  const hours = track?.hours;
  const hoursDone = Boolean(hours && hours.done >= hours.required);
  const hoursStarted = Boolean(hours && hours.done > 0);

  const steps: JourneyStep[] = [
    { id: null, label: "Inscription", detail: formatDateShort(student.enrolledAt), state: "Terminée", tone: "success", complete: true, canSchedule: false, targetDate: null },
    {
      id: "evaluation_initiale",
      label: "Évaluation initiale",
      detail: evaluationStatus.date ? formatDateShort(evaluationStatus.date) : "Questionnaire de départ",
      state: evaluationStatus.label,
      tone: evaluationStatus.tone,
      complete: evaluation?.status === "validee",
      canSchedule: !evaluation || evaluation.status === "a_realiser",
      targetDate: null,
    },
    {
      id: "code",
      label: "Code de la route",
      detail: track?.codeObtainedAt ? `Obtenu le ${formatDateShort(track.codeObtainedAt)}` : "Résultat à renseigner",
      state: track?.codeObtainedAt ? "Obtenu" : "À obtenir",
      tone: track?.codeObtainedAt ? "success" : "neutral",
      complete: Boolean(track?.codeObtainedAt),
      canSchedule: !track?.codeObtainedAt,
      targetDate: null,
    },
    {
      id: "conduite",
      label: "Conduite",
      detail: hours ? `${formatHours(hours.done)} / ${formatHours(hours.required)} au forfait` : "Séances pratiques",
      state: hoursDone ? "Volume atteint" : completedDriving ? "En cours" : plannedDriving ? `Prochain cours · ${formatDateShort(plannedDriving.start)}` : hoursStarted ? "En cours" : "À planifier",
      tone: hoursDone ? "success" : hoursStarted || completedDriving ? "info" : plannedDriving ? "info" : "neutral",
      complete: hoursDone,
      canSchedule: !hoursDone,
      targetDate: null,
    },
    {
      id: "rdv_pedagogique",
      label: "Rendez-vous pédagogique",
      detail: completedPedagogy ? `Effectué le ${formatDateShort(completedPedagogy.start)}` : plannedPedagogy ? `Prévu le ${formatDateShort(plannedPedagogy.start)}` : "Suivi avec le moniteur",
      state: completedPedagogy ? "Effectué" : plannedPedagogy ? "Planifié" : "À planifier",
      tone: completedPedagogy ? "success" : plannedPedagogy ? "info" : "neutral",
      complete: Boolean(completedPedagogy),
      canSchedule: !completedPedagogy,
      targetDate: null,
    },
    {
      id: "livret_remc",
      label: "Livret REMC",
      detail: remcPercent === null ? "Progression non renseignée" : `${formatPercent(remcPercent)} de progression`,
      state: remcDone ? "Validé" : remcStarted ? "En cours" : "À démarrer",
      tone: remcDone ? "success" : remcStarted ? "info" : "neutral",
      complete: remcDone,
      canSchedule: !remcDone,
      targetDate: null,
    },
  ];

  if (student.training === "AAC" || student.training === "CS") {
    steps.push({
      id: "affi",
      label: "Attestation AFFI",
      detail: track?.affi ? `Délivrée le ${formatDateShort(track.affi.validatedAt)}` : readiness?.ready ? "Prérequis réunis" : "Prérequis à compléter",
      state: track?.affi ? "Validée" : readiness?.ready ? "Prête à signer" : "À compléter",
      tone: track?.affi ? "success" : readiness?.ready ? "info" : "neutral",
      complete: Boolean(track?.affi),
      canSchedule: !track?.affi,
      targetDate: null,
    });
    steps.push({
      id: "rdv_prealable",
      label: "Rendez-vous préalable",
      detail: track?.rdvPrealable ? `Effectué le ${formatDateShort(track.rdvPrealable.date)}` : "Après validation de l’AFFI",
      state: track?.rdvPrealable ? "Effectué" : "À planifier",
      tone: track?.rdvPrealable ? "success" : "neutral",
      complete: Boolean(track?.rdvPrealable),
      canSchedule: Boolean(track?.affi) && !track?.rdvPrealable,
      targetDate: null,
    });
  }

  return steps.map((step) => {
    const targetDate = step.id ? track?.plannedStepDates[step.id] ?? null : null;
    if (!targetDate || !step.canSchedule) return { ...step, targetDate };
    return {
      ...step,
      targetDate,
      detail: `Date cible · ${formatDateShort(targetDate)}`,
      state: "Planifié",
      tone: "info",
    };
  });
}

function ExamRow({ title, detail, state, tone }: { title: string; detail: string; state: string; tone: "success" | "info" | "neutral" }) {
  return (
    <li className="flex min-w-0 items-center gap-2.5 px-3 py-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-subtle text-brand">
        <FileCheck2 className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold leading-tight text-ink">{title}</span>
        <span className="mt-0.5 block truncate text-xs text-ink-muted">{detail}</span>
      </span>
      <Badge tone={tone}>{state}</Badge>
    </li>
  );
}

export function StudentLivretOverview({
  student,
  track,
  readiness,
  record,
  evaluation,
  upcoming,
  history,
  now,
  canPlan,
  canSetDates,
}: {
  student: StudentProfile;
  track: TrainingTrack | null;
  readiness: AffiReadiness | null;
  record: StaffFieldRecord | null;
  evaluation: StaffEvaluation | null;
  upcoming: Lesson[];
  history: Lesson[];
  now: string;
  canPlan: boolean;
  canSetDates: boolean;
}) {
  const steps = journeySteps({ student, track, readiness, record, evaluation, upcoming, history, now });
  const completeCount = steps.filter((step) => step.complete).length;
  const examLessons = [...upcoming, ...history]
    .filter((lesson) => lesson.type === "examen" && lesson.status !== "annule")
    .sort((a, b) => a.start.localeCompare(b.start));
  const practicalExam = examLessons.find((lesson) => lesson.start >= now && lesson.status !== "effectue") ?? [...examLessons].reverse()[0] ?? null;
  const practicalExamState = practicalExam ? (practicalExam.status === "effectue" ? "Effectué" : practicalExam.start >= now ? "Planifié" : "À renseigner") : "À planifier";
  const practicalExamTone = practicalExam?.status === "effectue" ? "success" : practicalExam ? "info" : "neutral";
  const evalMeta = evaluationMeta(evaluation);
  const lastMockExam = record?.mockExams[0] ?? null;
  const lastObservation = record?.observations[0] ?? null;
  const planHref = `/gestion/planning?vue=semaine&nouveau=1&eleve=${encodeURIComponent(student.id)}`;

  return (
    <section aria-label="Aperçu du livret élève" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-base font-bold tracking-tight text-ink">Progression de {student.firstName}</h2>
          <Badge tone="brand" icon={BookOpenCheck}>Livret REMC</Badge>
        </div>
        {canPlan && !student.archived && <ButtonLink href={planHref} variant="primary" size="sm" className="h-8 px-2.5 text-xs" icon={<CalendarPlus className="size-3.5" aria-hidden />}>Ajouter un rendez-vous</ButtonLink>}
      </div>

      <ul aria-label="Progression des quatre compétences REMC" className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {["C1", "C2", "C3", "C4"].map((code) => {
          const competence = record?.remc.competences.find((item) => item.code === code);
          const title = competence?.label ?? `${code} · compétence`;
          return (
            <li key={code} className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 shadow-card">
              <span className="min-w-0">
                <span className={`block text-sm font-bold leading-tight ${COMPETENCE_TONE[code as keyof typeof COMPETENCE_TONE]}`}>{code} · {title.replace(/^C[1-4]\s*[·:–-]?\s*/i, "")}</span>
                <span className="mt-0.5 block line-clamp-2 text-[11px] leading-snug text-ink-muted">{competence?.title ?? "Progression à compléter dans le livret"}</span>
              </span>
              <ProgressRing value={competence?.percent ?? null} label={code} tone={COMPETENCE_TONE[code as keyof typeof COMPETENCE_TONE]} />
            </li>
          );
        })}
      </ul>

      <div className="grid items-start gap-2.5 lg:grid-cols-[minmax(0,1.1fr)_minmax(18rem,0.9fr)]">
        <Card className="overflow-hidden rounded-2xl">
          <CardHeader compact title="Étapes du parcours" icon={<Check className="size-4" aria-hidden />} action={<span className="text-xs font-semibold text-ink-muted tabular-nums">{completeCount} / {steps.length} terminées</span>} />
          <CardBody compact className="py-0">
            <ol className="divide-y divide-line">
              {steps.map((step) => (
                <li key={step.label} className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 py-1.5">
                  <span className={`flex size-5 shrink-0 items-center justify-center ${STEP_TONE[step.tone]}`}>
                    {step.complete ? <Check className="size-4" strokeWidth={2.5} aria-hidden /> : <CircleDashed className="size-4" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold leading-tight text-ink">{step.label}</span>
                    <span className="block truncate text-[10px] leading-tight text-ink-muted">{step.detail}</span>
                  </span>
                  <Badge tone={step.tone} className="px-2 py-0.5 text-[10px]">{step.state}</Badge>
                  {canSetDates && step.id && step.canSchedule && <JourneyStepDate studentId={student.id} stepId={step.id} label={step.label} date={step.targetDate} minDate={dayKey(now)} />}
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>

        <Card className="overflow-hidden rounded-2xl">
          <CardHeader compact title="Examens" icon={<GraduationCap className="size-4" aria-hidden />} />
          <ul className="divide-y divide-line">
            <ExamRow
              title="Examen théorique · Code"
              detail={track?.codeObtainedAt ? `Obtenu le ${formatDateShort(track.codeObtainedAt)}` : "Résultat à renseigner après l’épreuve"}
              state={track?.codeObtainedAt ? "Obtenu" : "À planifier"}
              tone={track?.codeObtainedAt ? "success" : "neutral"}
            />
            <ExamRow
              title="Examen pratique · Conduite"
              detail={practicalExam ? `${formatDateShort(practicalExam.start)} à ${formatTime(practicalExam.start)}` : "Aucune date enregistrée"}
              state={practicalExamState}
              tone={practicalExamTone}
            />
          </ul>
        </Card>
      </div>

      <Card className="overflow-hidden rounded-2xl">
        <CardHeader compact title="Évaluations & bilans" icon={<ClipboardCheck className="size-4" aria-hidden />} description="Derniers repères pédagogiques de l’élève" />
        <ul className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <li className="min-w-0">
            <Link href="#evaluation-depart" className="flex items-center gap-2 px-3 py-2 transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand">
              <ClipboardCheck className="size-4 shrink-0 text-brand" aria-hidden />
              <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-ink">Évaluation de départ</span><span className="block truncate text-[10px] text-ink-muted">{evalMeta.date ? formatDateShort(evalMeta.date) : "Questionnaire initial"}</span></span>
              <Badge tone={evalMeta.tone} className="px-2 py-0.5 text-[10px]">{evalMeta.label}</Badge>
            </Link>
          </li>
          <li className="min-w-0">
            <Link href="#suivi-terrain-examens" className="flex items-center gap-2 px-3 py-2 transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand">
              <CarFront className="size-4 shrink-0 text-brand" aria-hidden />
              <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-ink">Examens blancs</span><span className="block truncate text-[10px] text-ink-muted">{lastMockExam ? `Dernier publié le ${formatDateShort(lastMockExam.date)}` : "Aucun résultat publié"}</span></span>
              <Badge tone="neutral" className="px-2 py-0.5 text-[10px]">{record?.mockExams.length ?? 0}</Badge>
            </Link>
          </li>
          <li className="min-w-0">
            <Link href="#suivi-terrain-observations" className="flex items-center gap-2 px-3 py-2 transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand">
              <MessageSquareText className="size-4 shrink-0 text-brand" aria-hidden />
              <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-ink">Bilans pédagogiques</span><span className="block truncate text-[10px] text-ink-muted">{lastObservation ? `Dernier retour le ${formatDateShort(lastObservation.date)}` : "Aucun retour enregistré"}</span></span>
              <Badge tone="neutral" className="px-2 py-0.5 text-[10px]">{record?.observations.length ?? 0}</Badge>
            </Link>
          </li>
        </ul>
      </Card>
    </section>
  );
}
