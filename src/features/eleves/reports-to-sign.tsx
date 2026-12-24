"use client";

// Lesson reports waiting for a signature, in the student space and in the instructor's office: the
// person reads the report, then signs it. Nothing is ever signed in advance.

import { useState } from "react";
import { PenLine } from "lucide-react";
import { SchemaPreview } from "@/features/schemas/schema-preview";
import { isSigned, SignaturePad, type SignatureStrokes } from "@/features/moniteur/terrain/signature-pad";
import { CompactButton, DialogFooter, ErrorNote, ModuleDialog, Tag, useRun } from "@/features/relances/ui";
import { formatDate, formatDuration, formatTime } from "@/lib/format";
import { appreciationOf, type LessonSheet } from "@/lib/lesson-file";
import { ReportDialog } from "./lesson-dialogs";
import { saveAsInstructorAction, signAsInstructorAction, signAsStudentAction } from "./report-sign-actions";

export function ReportContent({ sheet }: { sheet: LessonSheet }) {
  return (
    <div className="space-y-3 text-sm text-ink">
      {sheet.skills.length > 0 && (
        <ul aria-label="Compétences travaillées" className="divide-y divide-line rounded-lg border border-line">
          {sheet.skills.map((skill, i) => {
            const mark = skill.percent === null ? null : appreciationOf(skill.percent);
            return <li key={i} className="flex items-center gap-2 px-3 py-2"><strong className="text-brand">{skill.code}</strong><span className="min-w-0 flex-1">{skill.label}</span>{mark && <><span className="font-semibold tabular-nums">{skill.percent} %</span><Tag tone={mark.tone}>{mark.label}</Tag></>}</li>;
          })}
        </ul>
      )}
      <div><h3 className="text-sm! font-bold">Bilan du moniteur</h3><p className="mt-0.5 break-words whitespace-pre-wrap">{sheet.comment || "Pas encore rédigé."}</p></div>
      {sheet.nextGoal && <p><strong className="font-bold">Objectif de la prochaine leçon : </strong>{sheet.nextGoal}</p>}
      {sheet.schemas.length > 0 && <ul aria-label="Schémas" className="grid grid-cols-2 gap-3">{sheet.schemas.map((x) => <li key={x.id}><SchemaPreview schema={x} /><p className="mt-1 text-xs font-semibold">{x.title}</p></li>)}</ul>}
      {sheet.additions.map((a) => <p key={a.at} className="text-xs text-ink-muted">Complément du {formatDate(a.at)}, {a.by} : {a.text}</p>)}
    </div>
  );
}

function SignDialog({ sheet, role, onClose, onDone }: { sheet: LessonSheet; role: "student" | "instructor"; onClose: () => void; onDone: (message: string) => void }) {
  const [strokes, setStrokes] = useState<SignatureStrokes>([]);
  const { pending, error, run } = useRun();
  const sign = role === "student" ? signAsStudentAction : signAsInstructorAction;
  return (
    <ModuleDialog title="Relire et signer le bilan" description={`${role === "instructor" ? `${sheet.studentName} · ` : ""}${sheet.title} · ${formatDate(sheet.start)} à ${formatTime(sheet.start)}`} onClose={onClose}>
      <ReportContent sheet={sheet} />
      <SignaturePad className="mt-4" label={role === "student" ? "Votre signature" : "Signature du moniteur"} description="Elle confirme la présence à la leçon et la lecture de ce bilan." placeholder="Signer ici : souris, doigt ou stylet" clearLabel="Effacer le tracé" value={strokes} onChange={setStrokes} disabled={pending} framed={false} />
      <ErrorNote>{error}</ErrorNote>
      <DialogFooter>
        <CompactButton onClick={onClose}>Annuler</CompactButton>
        <CompactButton tone="green" disabled={pending || !isSigned(strokes)} onClick={() => run(() => sign(sheet.id, { format: "strokes", strokes }), ({ data }) => { onDone(data.published ? "Bilan signé et publié." : "Bilan signé. Il sera publié après la seconde signature."); onClose(); })}>{pending ? "Enregistrement…" : "Signer le bilan"}</CompactButton>
      </DialogFooter>
    </ModuleDialog>
  );
}

export function ReportsToSign({ sheets, role }: { sheets: LessonSheet[]; role: "student" | "instructor" }) {
  const [open, setOpen] = useState<{ id: string; view: "sign" | "write" } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const sheet = open && sheets.find((x) => x.id === open.id);
  const close = () => setOpen(null);
  return (
    <>
      <p role="status" className={done ? "mb-2 text-sm font-semibold text-success" : "sr-only"}>{done}</p>
      <ul className="divide-y divide-line">
        {sheets.map((x) => (
          <li key={x.id} data-report={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{role === "instructor" ? x.studentName : x.title}</p>
              <p className="text-xs text-ink-muted">{formatDate(x.start)} à {formatTime(x.start)} · {formatDuration(x.durationHours)}{role === "student" ? ` · ${x.instructor}` : x.comment ? " · bilan rédigé" : " · bilan à rédiger"}{x.signatures.student && role === "instructor" && " · signé par l’élève"}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {role === "instructor" && !x.locked && <CompactButton onClick={() => { setDone(null); setOpen({ id: x.id, view: "write" }); }}>{x.comment ? "Modifier le bilan" : "Rédiger le bilan"}</CompactButton>}
              {x.comment && <CompactButton tone="green" onClick={() => { setDone(null); setOpen({ id: x.id, view: "sign" }); }}><PenLine className="size-4" aria-hidden />Relire et signer</CompactButton>}
            </div>
          </li>
        ))}
      </ul>
      {sheet && open.view === "sign" && <SignDialog sheet={sheet} role={role} onClose={close} onDone={setDone} />}
      {sheet && open.view === "write" && <ReportDialog sheet={sheet} save={saveAsInstructorAction} onClose={close} onDone={(message) => { setDone(message); close(); }} />}
    </>
  );
}
