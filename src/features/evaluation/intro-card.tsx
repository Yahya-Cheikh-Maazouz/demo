import { ArrowRight, BookOpen, CalendarDays, ClipboardList, LockKeyhole, Route, Scale, Wallet, type LucideIcon } from "lucide-react";
import type { Ref } from "react";
import { Badge } from "@/components/ui/badge";
import { ReadOnlyNotice } from "@/features/abonnement/read-only-notice";
import type { StartingEvaluation } from "@/lib/types";
import { CONTRACT_META, criterionNumber, durationLabel, questionsLabel } from "./meta";

export const INTRO_TITLE_ID = "evaluation-intro";

const REASONS: Array<{ title: string; text: string; icon: LucideIcon }> = [
  { title: "Financier", text: "Un forfait cohérent et un budget annoncé avec transparence.", icon: Wallet },
  { title: "Juridique", text: "Une évaluation tracée avant la conclusion du contrat.", icon: Scale },
  { title: "Pédagogique", text: "Les points forts et les besoins sont repérés dès le départ.", icon: BookOpen },
  { title: "Organisation", text: "Un rythme et un volume de créneaux peuvent être anticipés.", icon: CalendarDays },
];

type IntroProps = {
  evaluation: StartingEvaluation;
  /** The title takes the focus when the student comes back to this screen. */
  headingRef?: Ref<HTMLHeadingElement>;
  /** « Commencer l'évaluation » (EvaluationRunner). Not used while `readOnly`. */
  onStart?: () => void;
  /** The school's space is read-only: the answers would be refused, so the start button gives way to a notice. */
  readOnly?: boolean;
};

/**
 * « À réaliser », before the first answer (client's prototype, screen 1): what the evaluation is
 * for, « Commencer l'évaluation », the single-attempt warning and the file status (contract
 * locked). Rendered by EvaluationRunner (client), or by the server while the space is read-only.
 */
export function IntroCard({ evaluation, headingRef, onStart, readOnly = false }: IntroProps) {
  // The prototype's figures (28 criteria, 4 dimensions) are the scored ones: the AAC / CS step
  // « Accompagnement » is named apart, it neither estimates the volume nor counts as a dimension.
  const criteria = evaluation.criteriaCount;
  const dimensions = evaluation.dimensionsCount;
  const extra = evaluation.withAccompaniment ? evaluation.accompanimentCount : 0;
  const contract = CONTRACT_META.locked;
  const ContractIcon = contract.icon;

  return (
    <div className="space-y-5 sm:space-y-6">
      <section aria-labelledby={INTRO_TITLE_ID} className="overflow-hidden rounded-3xl border border-line/80 bg-surface shadow-card">
        {/* From lg, the warning spans both columns under the title and the side panel (prototype layout). */}
        <div className="grid gap-6 bg-linear-to-br from-brand-soft via-surface to-surface p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_15.5rem] lg:gap-x-10 lg:gap-y-6">
          <div className="min-w-0">
            <p className="eyebrow">Évaluation de départ · {durationLabel(evaluation.estimatedMinutes)}</p>
            <h1
              id={INTRO_TITLE_ID}
              ref={headingRef}
              tabIndex={-1}
              className="mt-3 scroll-mt-24 text-[1.75rem] leading-[1.08] font-extrabold tracking-[-0.035em] text-ink outline-none sm:text-4xl"
            >
              Construisons un parcours qui vous ressemble
            </h1>
            <p className="mt-3 max-w-xl text-base text-ink-muted">
              {criteria} critères simples pour estimer votre volume de formation, préparer votre pédagogie et sécuriser votre
              dossier.
            </p>
            <p className="mt-2 text-sm font-semibold text-ink">
              <span className="sr-only">Questionnaire : </span>
              {evaluation.templateLabel}
            </p>
            {extra > 0 && (
              <>
                <Badge tone="brand" icon={Route} className="mt-3">
                  Avec le volet « Cadre de l&apos;accompagnement »
                </Badge>
                <p className="mt-2 text-sm text-ink-muted">
                  + {questionsLabel(extra)} sur le cadre de l&apos;accompagnement, hors calcul de vos heures.
                </p>
              </>
            )}

            {readOnly ? (
              <ReadOnlyNotice className="mt-6 bg-surface">
                L&apos;évaluation de départ est momentanément indisponible : vos réponses ne pourraient pas être enregistrées.
                Contactez votre auto-école.
              </ReadOnlyNotice>
            ) : (
              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
                <button
                  type="button"
                  onClick={onStart}
                  aria-describedby="evaluation-intro-choix"
                  className="group inline-flex min-h-16 w-full items-center justify-between gap-4 rounded-2xl bg-brand px-6 py-4 text-left text-lg font-bold text-on-brand shadow-sm transition-[background-color,transform] duration-150 hover:bg-brand-strong active:scale-[0.99] sm:w-auto sm:min-w-80 sm:py-5"
                >
                  Commencer l&apos;évaluation
                  <ArrowRight className="size-5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
                </button>
                <p id="evaluation-intro-choix" className="text-sm text-ink-muted sm:max-w-60">
                  Aucune incidence automatique sur votre droit de choisir un forfait.
                </p>
              </div>
            )}
          </div>

          <p className="flex items-start gap-2.5 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-ink lg:col-span-2 lg:row-start-2">
            <LockKeyhole className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>
              <span className="font-bold">Une seule tentative.</span> Une fois envoyées, vos réponses sont verrouillées : seule
              votre auto-école peut réinitialiser l&apos;évaluation. Vos réponses restent enregistrées dans cet onglet si vous
              rechargez la page ; elles sont perdues si vous le fermez avant d&apos;avoir terminé.
            </span>
          </p>

          <div className="relative flex items-center gap-5 overflow-hidden rounded-2xl border border-brand/25 bg-brand/15 p-5 text-ink lg:col-start-2 lg:row-start-1 lg:flex-col lg:items-stretch lg:justify-between">
            <div aria-hidden className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-brand/20 blur-3xl" />
            <p className="relative shrink-0">
              <span className="block text-5xl leading-none font-extrabold tracking-[-0.04em] text-brand tabular-nums lg:text-6xl">{criteria}</span>
              <span className="mt-1.5 block text-sm font-bold text-ink">critères</span>
            </p>
            <div className="relative min-w-0 border-l border-brand/20 pl-5 lg:border-t lg:border-l-0 lg:pt-4 lg:pl-0">
              <p className="font-bold">{dimensions} dimensions analysées</p>
              <p className="mt-1 text-sm text-ink-muted">Une estimation expliquée, jamais une note sanction.</p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="evaluation-pourquoi" className="rounded-3xl border border-line/80 bg-surface p-5 shadow-card sm:p-8">
        <p className="eyebrow">Pourquoi cette évaluation ?</p>
        <h2 id="evaluation-pourquoi" className="mt-2 text-xl leading-snug font-extrabold tracking-[-0.025em] text-ink">
          Utile pour vous, indispensable pour l&apos;auto-école
        </h2>
        <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {REASONS.map((reason, i) => {
            const Icon = reason.icon;
            return (
              <li key={reason.title} className="relative rounded-2xl border border-line/80 p-4">
                <span aria-hidden className="absolute top-3.5 right-4 text-xs font-bold text-ink-subtle tabular-nums">
                  {criterionNumber(i + 1)}
                </span>
                <span className="flex size-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Icon className="size-4.5" aria-hidden />
                </span>
                <h3 className="mt-3 font-bold text-ink">{reason.title}</h3>
                <p className="mt-1 text-sm text-ink-muted">{reason.text}</p>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="evaluation-statut-dossier" className="flex items-start gap-4 rounded-3xl border border-warning/30 bg-warning-soft p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-warning shadow-card">
          <ContractIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow">Statut du dossier</p>
            <Badge tone="warning" icon={ClipboardList} className="ring-1 ring-current/20">
              <span className="sr-only">Évaluation : </span>À faire
            </Badge>
          </div>
          <h2 id="evaluation-statut-dossier" className="mt-1.5 font-bold text-ink">
            {contract.title}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Le devis peut être préparé, mais le contrat ne sera déverrouillé qu&apos;après validation et signature de la fiche.
          </p>
        </div>
      </section>

      <p className="text-center text-xs text-ink-subtle">
        Le résultat sera confirmé par un enseignant de l&apos;auto-école lors d&apos;un bilan pratique.
      </p>
    </div>
  );
}
