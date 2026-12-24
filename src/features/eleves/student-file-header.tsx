// Top of the student file: who it is, the five shortcuts, the five tabs. Stays on screen on a computer.

import Link from "next/link";
import { BookOpen, Calendar, Clock, FileText, Folder, Landmark, Mail, MapPin, Pencil, Phone, Sparkles, UsersRound, type LucideIcon } from "lucide-react";
import { compact } from "@/features/relances/compact";
import { cn } from "@/lib/cn";
import { initials, maskEmail, maskPhone } from "@/lib/format";
import { acceptsChannel } from "@/lib/student-contact";
import { STAGE_LABELS, type StudentDossier } from "@/lib/student-dossier";
import type { StudentProfile } from "@/lib/types";
import { MaskedContact } from "./masked-contact";
import { StudentMessageDialog } from "./student-message-dialog";
import { StudentPhoto } from "./student-photo";

export const STUDENT_TABS = [
  { key: "bilan", label: "Bilan", icon: Sparkles },
  { key: "livret", label: "Livret", icon: BookOpen },
  { key: "finances", label: "Finances", icon: Landmark },
  { key: "dossier", label: "Dossier", icon: Folder },
  { key: "historique", label: "Historique", icon: Clock },
] as const satisfies ReadonlyArray<{ key: string; label: string; icon: LucideIcon }>;
export type StudentTab = (typeof STUDENT_TABS)[number]["key"];

export const licenceName = (p: Pick<StudentProfile, "gearbox">) => `Permis B ${p.gearbox === "manuelle" ? "manuel" : p.gearbox}`;
const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

export function StudentFileHeader({ profile, photo, stage, toComplete, rights }: { profile: StudentProfile; photo: string | null; stage: StudentDossier["stage"]; toComplete: boolean; rights: { edit: boolean; plan: boolean; invoice: boolean } }) {
  const name = `${profile.firstName} ${profile.lastName}`;
  const id = encodeURIComponent(profile.id);
  const separator = <span aria-hidden className="text-ink-subtle max-sm:hidden">---</span>;
  return (
    <section aria-labelledby="fiche-nom" className="flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-xl border border-line bg-surface px-[18px] py-5 shadow-[0_6px_14px_-6px_rgb(20_50_45/0.28)] max-sm:px-3 max-sm:py-3">
      <StudentPhoto src={photo} initials={initials(profile.firstName, profile.lastName)} className="size-12 bg-brand-soft text-[15px] font-bold text-brand" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 id="fiche-nom" className="text-2xl! leading-tight font-bold tracking-tight text-ink">{name}</h1>
            <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", toComplete ? "bg-warning-soft text-warning" : stage === "archive" || stage === "inactif" ? "bg-subtle text-ink-muted" : "bg-brand-soft text-brand")}>{toComplete ? "À compléter" : STAGE_LABELS[stage]}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {rights.edit && <StudentMessageDialog studentId={profile.id} firstName={profile.firstName} />}
            {profile.phone && (acceptsChannel(profile, "telephone")
              ? <a href={tel(profile.phone)} aria-label={`Appeler ${name}`} className={compact()}><Phone className="size-4" aria-hidden />Appeler</a>
              : <button type="button" disabled title="Appels refusés par l’élève : canal à modifier dans sa fiche" className={compact()}><Phone className="size-4" aria-hidden />Appeler</button>)}
            {rights.edit && <Link href={`/gestion/eleves/${id}/modifier`} className={compact()}><Pencil className="size-3.5" aria-hidden />Modifier</Link>}
            {rights.plan && <Link href={`/gestion/planning?vue=semaine&nouveau=1&eleve=${id}`} className={compact()}><Calendar className="size-4" aria-hidden />Planifier</Link>}
            {rights.invoice && <Link href={`/gestion/administratif/devis-factures/nouveau?type=facture&eleve=${id}`} className={compact()}><FileText className="size-4" aria-hidden />Facturer</Link>}
          </div>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-ink-muted">
          {profile.phone && <><MaskedContact icon={<Phone className="size-3.5" aria-hidden />} href={tel(profile.phone)} value={profile.phone} masked={maskPhone(profile.phone)} noun="le téléphone" />{separator}</>}
          {profile.email && <><MaskedContact icon={<Mail className="size-3.5" aria-hidden />} href={`mailto:${profile.email}`} value={profile.email} masked={maskEmail(profile.email)} noun="l’e-mail" />{separator}</>}
          <span className="inline-flex items-center gap-1"><UsersRound className="size-3.5" aria-hidden />Moniteur : {profile.referentInstructor.firstName} {profile.referentInstructor.lastName}</span>
          {separator}
          <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{licenceName(profile)}</span>
        </div>
      </div>
    </section>
  );
}

/** `counts`: lessons, documents not checked yet, events; `late`: a red dot on « Finances ». */
export function StudentFileTabs({ studentId, active, counts, late, summary }: { studentId: string; active: StudentTab; counts: Partial<Record<StudentTab, number>>; late: boolean; summary: string | null }) {
  return (
    <div className="flex items-end justify-between gap-3 border-b border-line">
      <nav aria-label="Sections de la fiche élève" className="relative flex min-w-0 gap-1.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
        {STUDENT_TABS.map(({ key, label, icon: Icon }) => {
          const count = counts[key];
          return (
            <Link
              key={key} href={`/gestion/eleves/${studentId}?onglet=${key}`} scroll={false} aria-current={active === key ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex min-h-[46px] shrink-0 items-center gap-1 border-b-2 px-0.5 text-[17px] font-semibold focus-visible:rounded focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand",
                active === key ? "border-brand text-brand" : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              <Icon className="size-3.5" aria-hidden />{label}
              {key === "finances" && late && <span className="size-2 rounded-full bg-danger" role="img" aria-label="un paiement est en retard" />}
              {count !== undefined && (key !== "dossier" || count > 0) && (
                <span className={cn("ml-0.5 rounded-full px-2 text-base leading-[26px] tabular-nums", key === "dossier" ? "bg-warning-soft text-warning" : "bg-subtle text-ink-muted")}>
                  {count}{key === "dossier" && <span className="sr-only"> pièces non validées</span>}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      {summary && <p className="shrink-0 pb-2.5 text-xs font-semibold text-ink-muted max-2xl:hidden">{summary}</p>}
    </div>
  );
}
