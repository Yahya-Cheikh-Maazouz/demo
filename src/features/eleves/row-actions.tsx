"use client";

// Last column of the « Élèves » list: the main action of the row, then « ··· » (« Centre
// d'actions » in manual mode, « Contrôle des relances » in automatic mode).

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Ellipsis, Pause, Play, Send, Zap } from "lucide-react";
import { archiveAction, dossierAction, inactiveAction, pauseAction, pieceStatusAction, validateDossierAction } from "@/features/relances/actions";
import { ManualDialog } from "@/features/relances/manual-dialog";
import { PreparationDialog } from "@/features/relances/preparation-dialog";
import { compact, CompactButton, DialogFooter, ErrorNote, ModuleDialog, Tag, useRun } from "@/features/relances/ui";
import { cn } from "@/lib/cn";
import { isAwaited, PIECE_STATUS_LABELS, type StudentDossier } from "@/lib/student-dossier";

export type RowStudent = {
  id: string;
  name: string;
  /** « Permis B · Dossier n° 2026-0148 ». */
  detail: string;
  state: "prospect" | "archive" | "inactif" | "actif";
  /** At least one reason to write to them. */
  remindable: boolean;
  paused: boolean;
  /** « Aujourd'hui », or null when never reminded. */
  lastReminder: string | null;
  actionCount: number;
  quote: string | null;
};
export type RowRights = { manage: boolean; validate: boolean; quotes: boolean; debts: boolean };

type View = "menu" | "controle" | "suspendre" | "relance" | "forcer" | "valider" | "document" | "inactif" | "archiver";

export function RowActions({ student: s, auto, rights }: { student: RowStudent; auto: boolean; rights: RowRights }) {
  const [view, setView] = useState<View | null>(null);
  const file = s.state === "prospect" ? `/gestion/eleves/nouveau?prospect=${encodeURIComponent(s.id)}` : `/gestion/eleves/${s.id}`;
  const history = `${file}?onglet=historique`;
  const followed = s.state === "actif" || s.state === "inactif";
  const manual = followed && s.remindable && !auto && rights.manage;
  const tag =
    s.state === "prospect" ? "Relance désactivée"
      : !followed ? "Aucune relance"
        : auto && s.paused ? "En pause"
          : !s.remindable ? "Aucune relance"
            : auto ? "Suivi auto" : "Mode manuel";
  // A dialog replaced by the next one also reports its closing: only the one shown may close.
  const close = () => setView((current) => (current === view ? null : current));

  return (
    // Under 1440 px the last column is too narrow for both: « ··· » goes up beside the tag.
    <div className="relative flex items-center justify-between gap-1.5">
      <div className="flex min-w-0 flex-col items-start gap-1.5">
        <span className="lg:max-[1440px]:pr-8"><Tag tone="neutral">{tag}</Tag></span>
        {manual ? (
          <CompactButton tone="green" small className="min-h-[27px] px-2!" aria-haspopup="dialog" onClick={() => setView("relance")}><Send className="size-3" aria-hidden />Relancer</CompactButton>
        ) : (followed && auto && (s.remindable || s.paused)) || s.state === "archive" ? (
          <Link href={history} className={compact("white", true, "min-h-[27px] px-2! font-medium")}>Voir l’historique</Link>
        ) : (
          <Link href={file} className={compact("white", true, "min-h-[27px] px-2! font-medium")}>Voir la fiche</Link>
        )}
      </div>
      {rights.manage && (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={`${auto && followed ? "Contrôle des relances" : "Centre d’actions"} de ${s.name}`}
          onClick={() => setView(auto && followed ? "controle" : "menu")}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink-muted shadow-[0_1px_2px_rgb(17_33_30/0.05)] transition-[color,background-color,border-color,scale] duration-150 hover:border-brand/40 hover:text-brand focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/30 motion-safe:active:scale-[0.96] max-lg:size-11 lg:max-[1440px]:absolute lg:max-[1440px]:top-0 lg:max-[1440px]:right-0"
        >
          <Ellipsis className="size-4" aria-hidden />
        </button>
      )}
      {view === "relance" && <ManualDialog studentId={s.id} onClose={close} />}
      {view === "forcer" && <PreparationDialog target={{ studentId: s.id }} onClose={close} />}
      {(view === "controle" || view === "suspendre") && <ReminderControl student={s} confirming={view === "suspendre"} go={setView} onClose={close} />}
      {view === "menu" && <ActionCentre student={s} file={file} history={history} rights={rights} go={setView} onClose={close} />}
      {view === "valider" && <ValidateDialog student={s} file={file} onClose={close} />}
      {view === "document" && <ReceivedDialog student={s} onClose={close} />}
      {view === "inactif" && (
        <ConfirmDialog
          title={s.state === "inactif" ? `Réactiver ${s.name} ?` : `Passer ${s.name} en inactif ?`}
          text={s.state === "inactif" ? "Le dossier redevient actif et compte de nouveau dans les élèves actifs." : "Le dossier reste ouvert et modifiable. L’élève ne compte plus dans les élèves actifs."}
          confirm={s.state === "inactif" ? "Réactiver" : "Passer en inactif"}
          call={() => inactiveAction(s.id, s.state !== "inactif")}
          onClose={close}
        />
      )}
      {view === "archiver" && (
        <ConfirmDialog
          title={s.state === "archive" ? `Désarchiver ${s.name} ?` : `Archiver ${s.name} ?`}
          text={s.state === "archive" ? "Le dossier revient dans les listes et dans les choix du planning." : "Le dossier, les factures et l’historique restent consultables dans l’onglet « Archivés ». Aucune relance ne partira plus."}
          confirm={s.state === "archive" ? "Désarchiver" : "Archiver"}
          danger={s.state !== "archive"}
          call={() => archiveAction(s.id, s.state !== "archive")}
          onClose={close}
        />
      )}
    </div>
  );
}

type Go = (view: View) => void;

function ReminderControl({ student: s, confirming, go, onClose }: { student: RowStudent; confirming: boolean; go: Go; onClose: () => void }) {
  const { pending, error, run } = useRun();
  const toggle = () => run(() => pauseAction(s.id, !s.paused), onClose);
  const blocked = s.paused ? "Reprenez d’abord les relances pour forcer un envoi." : s.remindable ? null : "Rien à relancer pour cet élève : aucun envoi à forcer.";
  return (
    <ModuleDialog title={confirming ? "Suspendre les relances ?" : "Contrôle des relances"} description={s.name} onClose={onClose}>
      {confirming && <p className="text-[13px] text-ink-muted">Aucune relance ne sera proposée pour cet élève tant que vous ne les reprenez pas. Son statut et son historique ne changent pas.</p>}
      {!confirming && blocked && <p id="relance-bloquee" className="text-[13px] text-ink-muted">{blocked}</p>}
      <ErrorNote>{error}</ErrorNote>
      {confirming ? (
        <DialogFooter>
          <CompactButton onClick={() => go("controle")}>Annuler</CompactButton>
          <CompactButton tone="green" disabled={pending} data-autofocus onClick={toggle}>Suspendre</CompactButton>
        </DialogFooter>
      ) : (
        <DialogFooter>
          <CompactButton onClick={onClose}>Fermer</CompactButton>
          <CompactButton disabled={blocked !== null} aria-describedby={blocked ? "relance-bloquee" : undefined} onClick={() => go("forcer")}>
            Forcer l’envoi <Zap className="size-3.5 fill-[#e8467c] text-[#e8467c]" aria-hidden />
          </CompactButton>
          <CompactButton disabled={pending} onClick={() => (s.paused ? toggle() : go("suspendre"))}>
            {s.paused ? "Reprendre les relances" : "Suspendre les relances"}
            {s.paused ? <Play className="size-3.5 fill-brand text-brand" aria-hidden /> : <Pause className="size-3.5 fill-info text-info" aria-hidden />}
          </CompactButton>
        </DialogFooter>
      )}
    </ModuleDialog>
  );
}

const TILE = "flex min-h-[66px] w-full items-center justify-between gap-3 rounded-lg border border-line-strong bg-surface px-3 py-2 text-left transition-colors hover:border-brand/50 hover:bg-brand-soft/50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/30";

function Tile({ label, hint, href, onClick, danger }: { label: string; hint: string; danger?: boolean } & ({ href: string; onClick?: undefined } | { href?: undefined; onClick: () => void })) {
  const content = (
    <>
      <span className="min-w-0">
        <span className={cn("block text-[13px] font-semibold", danger ? "text-danger" : "text-ink")}>{label}</span>
        <span className="block text-xs font-medium text-ink-subtle">{hint}</span>
      </span>
      <span aria-hidden className={danger ? "text-danger" : "text-ink"}>→</span>
    </>
  );
  return <li>{href ? <Link href={href} className={TILE}>{content}</Link> : <button type="button" onClick={onClick} className={TILE}>{content}</button>}</li>;
}

function ActionCentre({ student: s, file, history, rights, go, onClose }: { student: RowStudent; file: string; history: string; rights: RowRights; go: Go; onClose: () => void }) {
  const tiles: ReactNode =
    s.state === "prospect" ? (
      <>
        <Tile label="Ouvrir la fiche" hint="Coordonnées et inscription" href={file} />
        {s.quote && rights.quotes && <Tile label="Voir le devis" hint={`Devis ${s.quote}`} href={`/gestion/administratif/devis-factures/${s.quote}`} />}
      </>
    ) : s.state === "archive" ? (
      <>
        <Tile label="Ouvrir le dossier complet" hint="Synthèse, livret, finances et documents" href={file} />
        <Tile label="Consulter l’historique" hint={`${s.actionCount} action(s) tracée(s)`} href={history} />
        <Tile label="Désarchiver l’élève" hint="Le dossier revient dans les listes" onClick={() => go("archiver")} />
      </>
    ) : (
      <>
        <Tile label="Ouvrir le dossier complet" hint="Synthèse, livret, finances et documents" href={file} />
        <Tile label="Modifier les informations" hint="Coordonnées, statut et moniteur" href={`${file}/modifier`} />
        {rights.validate && <Tile label="Valider le dossier" hint="Contrôler et enregistrer la validation" onClick={() => go("valider")} />}
        {rights.validate && <Tile label="Confirmer un document reçu" hint="Mettre à jour la checklist administrative" onClick={() => go("document")} />}
        <Tile label="Créer une relance" hint={`Dernière relance : ${s.lastReminder ?? "aucune"}`} onClick={() => go("relance")} />
        <Tile label="Consulter l’historique" hint={`${s.actionCount} action(s) tracée(s)`} href={history} />
        <Tile label={s.state === "inactif" ? "Réactiver l’élève" : "Passer en inactif"} hint="Mettre à jour la disponibilité du dossier" onClick={() => go("inactif")} />
        <Tile label="Archiver l’élève" hint="Le dossier restera consultable" danger onClick={() => go("archiver")} />
      </>
    );
  return (
    <ModuleDialog
      title={<><span className="mb-1 block text-xs font-bold tracking-[0.1em] text-ink-subtle uppercase">Centre d’actions</span>{s.name}</>}
      description={s.detail}
      onClose={onClose}
    >
      <ul className="grid gap-2 sm:grid-cols-2">{tiles}</ul>
      <DialogFooter><CompactButton onClick={onClose}>Fermer</CompactButton></DialogFooter>
    </ModuleDialog>
  );
}

function ConfirmDialog({ title, text, confirm, danger, call, onClose }: { title: string; text: string; confirm: string; danger?: boolean; call: () => ReturnType<typeof archiveAction>; onClose: () => void }) {
  const { pending, error, run } = useRun();
  return (
    <ModuleDialog title={title} onClose={onClose}>
      <p className="text-[13px] text-ink-muted">{text}</p>
      <ErrorNote>{error}</ErrorNote>
      <DialogFooter>
        <CompactButton data-autofocus onClick={onClose}>Annuler</CompactButton>
        <CompactButton tone={danger ? "danger" : "green"} disabled={pending} onClick={() => run(call, onClose)}>{confirm}</CompactButton>
      </DialogFooter>
    </ModuleDialog>
  );
}

/** The file as it is now, asked from the server when the dialog opens. */
function useDossier(studentId: string) {
  const [dossier, setDossier] = useState<StudentDossier | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    dossierAction(studentId).then(
      (result) => {
        if (!current) return;
        if (result.ok) setDossier(result.data.dossier);
        else setLoadError(result.error);
      },
      () => current && setLoadError("Le serveur n'a pas répondu. Fermez puis réessayez."),
    );
    return () => {
      current = false;
    };
  }, [studentId]);
  return { dossier, loadError };
}

const Loading = () => <p role="status" className="text-[13px] text-ink-muted">Chargement du dossier…</p>;

function ValidateDialog({ student: s, file, onClose }: { student: RowStudent; file: string; onClose: () => void }) {
  const { dossier, loadError } = useDossier(s.id);
  const { pending, error, run } = useRun();
  return (
    <ModuleDialog title="Valider le dossier" description={s.name} onClose={onClose}>
      {!dossier && !loadError && <Loading />}
      {dossier && (
        <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
          <li className="flex justify-between gap-3 px-3 py-2"><span>NEPH</span><Tag tone={dossier.nephMasked ? "success" : "danger"}>{dossier.nephMasked ?? "À renseigner"}</Tag></li>
          {dossier.pieces.filter((p) => p.need === "requis").map((p) => (
            <li key={p.id} className="flex justify-between gap-3 px-3 py-2"><span>{p.label}</span><Tag tone={p.status === "valide" ? "success" : p.status === "refuse" ? "danger" : "warning"}>{PIECE_STATUS_LABELS[p.status]}</Tag></li>
          ))}
        </ul>
      )}
      {dossier?.validated && <p className="mt-3 text-[13px] text-ink-muted">Dossier déjà validé par {dossier.validated.by}.</p>}
      <ErrorNote>{loadError ?? error}</ErrorNote>
      <DialogFooter>
        <CompactButton onClick={onClose}>Annuler</CompactButton>
        <Link href={`${file}?onglet=dossier`} className={compact()}>Ouvrir le dossier</Link>
        <CompactButton tone="green" disabled={!dossier || pending || dossier.validated !== null} onClick={() => run(() => validateDossierAction(s.id), onClose)}>Enregistrer la validation</CompactButton>
      </DialogFooter>
    </ModuleDialog>
  );
}

function ReceivedDialog({ student: s, onClose }: { student: RowStudent; onClose: () => void }) {
  const { dossier, loadError } = useDossier(s.id);
  const [pieceId, setPieceId] = useState<string | null>(null);
  const { pending, error, run } = useRun();
  const waiting = dossier?.pieces.filter(isAwaited) ?? [];
  return (
    <ModuleDialog title="Confirmer un document reçu" description={s.name} onClose={onClose}>
      {!dossier && !loadError && <Loading />}
      {dossier && waiting.length === 0 && <p className="text-[13px] text-ink-muted">Aucune pièce n’est attendue : toutes sont déjà reçues.</p>}
      {waiting.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-[13px] text-ink-muted">Quelle pièce avez-vous reçue ? Elle passe à « Reçu » et reste à contrôler.</legend>
          <div className="space-y-1.5">
            {waiting.map((p) => (
              <label key={p.id} className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border border-line-strong px-3 py-2 text-[13px] font-semibold has-checked:border-brand has-checked:bg-brand-soft">
                <input type="radio" name="piece" className="size-4 accent-brand" checked={pieceId === p.id} onChange={() => setPieceId(p.id)} />
                <span className="flex-1">{p.label}</span>
                <span className="font-medium text-ink-subtle">{PIECE_STATUS_LABELS[p.status]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <ErrorNote>{loadError ?? error}</ErrorNote>
      <DialogFooter>
        <CompactButton onClick={onClose}>{waiting.length > 0 ? "Annuler" : "Fermer"}</CompactButton>
        {waiting.length > 0 && <CompactButton tone="green" disabled={!pieceId || pending} onClick={() => run(() => pieceStatusAction(s.id, pieceId!, "en_verification", "", true), onClose)}>Confirmer la réception</CompactButton>}
      </DialogFooter>
    </ModuleDialog>
  );
}
