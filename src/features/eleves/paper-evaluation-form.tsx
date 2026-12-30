"use client";

// « Reporter un compte rendu papier », under the step of the evaluation: one report per student, that
// can be corrected. The file joined is optional, holding the paper is what counts. The editor of a
// quote shows the same form.

import { useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Field, inputStyles, TextField } from "@/components/ui/field";
import { paperEvaluationAction } from "@/features/relances/actions";
import { CompactButton, ErrorNote, useRun } from "@/features/relances/ui";
import { EVALUATION_SUPPORT_LABELS, EVALUATION_SUPPORTS } from "@/lib/contract-rules";
import { quantityToInput } from "@/lib/billing-amounts";
import { checkPaperEvaluation, EVALUATOR_ROLE_LABELS, EVALUATOR_ROLES, type EvaluatorRole, type PaperEvaluation, type PaperEvaluationErrors } from "@/lib/paper-evaluation";
import { PAPER_EVALUATION_KEY, PAPER_EVALUATION_LABEL, studentFileHref, type StudentDossier } from "@/lib/student-dossier";
import { FileActions } from "./file-actions";

type Report = Omit<PaperEvaluation, "by" | "at">;

type PaperEvaluationFormProps = {
  /** Null: not enrolled, the report stays in the quote. */
  studentId: string | null;
  paper: Omit<StudentDossier["paper"], "report"> & { report: Partial<Report> | null };
  onClose: () => void;
  /** Told of what was kept, instead of reading the page again (which would drop the quote being typed). */
  onSaved?: (report: Report) => void;
  onCopy?: (copy: NonNullable<StudentDossier["paper"]["copy"]>) => void;
};

export function PaperEvaluationForm({ studentId, paper: { report, copy: joined, evaluators, today }, onClose, onSaved, onCopy }: PaperEvaluationFormProps) {
  const titleId = useId();
  const form = useRef<HTMLFormElement>(null);
  const [role, setRole] = useState<EvaluatorRole>(report?.role ?? "moniteur");
  // The usual evaluator of the role, until a name is typed: that one stays whatever the role.
  const [typed, setTyped] = useState(report?.evaluator);
  const [errors, setErrors] = useState<PaperEvaluationErrors>({});
  const [copy, setCopy] = useState(joined);
  const { pending, error, run } = useRun();

  const inputOf = (el: HTMLFormElement) => {
    const data = new FormData(el);
    const read = (name: string) => String(data.get(name) ?? "");
    return { date: read("date"), hours: read("hours"), evaluator: read("evaluator"), role, support: read("support"), confirmed: data.has("confirmed") };
  };
  // A message leaves with its cause; none appears before « Enregistrer ».
  const recheck = (event: FormEvent<HTMLFormElement>) => {
    const found = Object.entries(checkPaperEvaluation(inputOf(event.currentTarget), today).errors);
    setErrors((shown) => Object.fromEntries(found.filter(([key]) => key in shown)));
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = inputOf(event.currentTarget);
    const { value, errors: found } = checkPaperEvaluation(input, today);
    flushSync(() => setErrors(found));
    if (Object.keys(found).length > 0) return form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
    const done = () => {
      onSaved?.(value);
      onClose();
    };
    if (studentId) run(() => paperEvaluationAction(studentId, input, !onSaved), done);
    else done();
  };

  return (
    <form ref={form} noValidate aria-labelledby={titleId} onInput={recheck} onSubmit={save} className="mx-3 mt-2.5 rounded-lg border border-line bg-subtle/50 p-3">
      <h4 id={titleId} className="text-[13px]! font-bold text-ink">{PAPER_EVALUATION_LABEL}</h4>
      <div className="mt-2 grid gap-2.5 @md:grid-cols-2 @2xl:grid-cols-3">
        <TextField label="Date de l’évaluation" name="date" type="date" max={today} defaultValue={report?.date} required error={errors.date} />
        <TextField label="Heures estimées" name="hours" inputMode="decimal" autoComplete="off" defaultValue={report?.hours ? quantityToInput(report.hours) : ""} required error={errors.hours} />
        <Field label="Moyen utilisé" required error={errors.support}>
          {({ id, describedBy, invalid }) => (
            <select id={id} name="support" required aria-describedby={describedBy} aria-invalid={invalid || undefined} defaultValue={report?.support ?? ""} className={inputStyles}>
              <option value="" disabled>Choisir…</option>
              {EVALUATION_SUPPORTS.map((s) => <option key={s} value={s}>{EVALUATION_SUPPORT_LABELS[s]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Fonction de l’évaluateur" required error={errors.role}>
          {({ id }) => (
            <select id={id} value={role} onChange={(e) => setRole(e.target.value as EvaluatorRole)} className={inputStyles}>
              {EVALUATOR_ROLES.map((r) => <option key={r} value={r}>{EVALUATOR_ROLE_LABELS[r]}</option>)}
            </select>
          )}
        </Field>
        <TextField label="Nom de l’évaluateur" name="evaluator" autoComplete="off" maxLength={120} value={typed ?? evaluators[role]} onChange={(e) => setTyped(e.target.value)} required error={errors.evaluator} className="@2xl:col-span-2" />
      </div>
      <label className="mt-2.5 flex min-h-(--button-height) cursor-pointer items-center gap-2.5 text-[13px] font-medium text-ink">
        <input type="checkbox" name="confirmed" defaultChecked={report !== null} aria-invalid={errors.confirmed ? true : undefined} aria-describedby={errors.confirmed && `${titleId}-papier`} className="size-4 shrink-0 accent-brand" />
        J’ai le compte rendu papier de cette évaluation
      </label>
      {errors.confirmed && <p id={`${titleId}-papier`} className="text-sm font-medium text-danger">{errors.confirmed}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px]">
        <span className="min-w-0 break-words text-ink-muted"><span className="font-semibold text-ink">Justificatif</span> · {studentId ? (copy?.fileName ?? "facultatif (PDF, JPG ou PNG)") : "à joindre une fois l’élève inscrit"}</span>
        {studentId && <FileActions studentId={studentId} documentId={PAPER_EVALUATION_KEY} label={PAPER_EVALUATION_LABEL} current={copy?.id ?? null} download={copy && { href: studentFileHref(studentId, PAPER_EVALUATION_KEY), name: copy.fileName }} locked={null} why="Aucun fichier joint." onSent={(sent) => { setCopy(sent); onCopy?.(sent); }} />}
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="mt-2.5 flex gap-2">
        <CompactButton type="submit" tone="green" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer le compte rendu"}</CompactButton>
        <CompactButton onClick={onClose}>Annuler</CompactButton>
      </div>
    </form>
  );
}
