"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyles } from "@/components/ui/field";
import { evaluationGridHref } from "./meta";

type StartEvaluationButtonProps = {
  /** « Nouvelle évaluation » / « Commencer l'évaluation ». */
  label: string;
  variant?: "primary" | "secondary";
  /** Students whose grid is not locked yet. */
  students: Array<{ id: string; name: string }>;
};

/** Opens the school's grid of a student chosen in the list (a draft already started is found again). */
export function StartEvaluationButton({ label, variant, students }: StartEvaluationButtonProps) {
  const [open, setOpen] = useState(false);
  const [studentId, setStudentId] = useState("");
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)} aria-haspopup="dialog">
        {label}
        <ArrowRight className="size-4" aria-hidden />
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Nouvelle évaluation de départ"
        description="Choisissez l'élève : son identité est reprise de son dossier, vous complétez le reste."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            {studentId ? (
              <ButtonLink href={evaluationGridHref(studentId)}>
                Commencer
                <ArrowRight className="size-4" aria-hidden />
              </ButtonLink>
            ) : (
              <Button disabled>Commencer</Button>
            )}
          </>
        }
      >
        <Field label="Élève" required>
          {({ id }) => (
            <select id={id} data-autofocus required value={studentId} onChange={(event) => setStudentId(event.target.value)} className={inputStyles}>
              <option value="">Choisir un élève</option>
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <p className="mt-3 text-sm text-ink-muted">
          Pas encore inscrit ?{" "}
          <Link href="/gestion/eleves/nouveau" className="font-semibold text-brand underline-offset-4 hover:underline">
            Créer son dossier
          </Link>
        </p>
      </Dialog>
    </>
  );
}
