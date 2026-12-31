// Top of the student file: who it is, the five shortcuts, the five tabs. Stays on screen on a computer.

import Link from "next/link";
import type { ReactNode } from "react";
import { BookOpen, Calendar, CalendarRange, Clock, FileText, Folder, Landmark, Mail, MapPin, Pencil, Phone, Sparkles, UsersRound, type LucideIcon } from "lucide-react";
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

export function StudentFileHeader({ profile, photo, stage, toComplete, rights }: { profile: StudentProfile; photo: string | null; stage: StudentDossier["stage"]; toComplete: boolean; rights: { edit: boolean; plan: boolean; viewPlanning: boolean; invoice: boolean } }) {
  const name = `${profile.firstName} ${profile.lastName}`;
  const id = encodeURIComponent(profile.id);
  const separator = <span aria-hidden className="h-3.5 w-px bg-line-strong max-sm:hidden xl:max-[90rem]:hidden" />;
  return (
    <section aria-labelledby="fiche-nom" className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-card">
      <StudentPhoto src={photo} initials={initials(profile.firstName, profile.lastName)} className="size-12 bg-brand-soft text-[15px] font-bold text-brand" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 id="fiche-nom" className="text-xl! leading-tight font-bold tracking-tight text-ink">{name}</h1>
            <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", toComplete ? "bg-warning-soft text-warning" : stage === "archive" || stage === "inactif" ? "bg-subtle text-ink-muted" : "bg-brand-soft text-brand")}>{toComplete ? "À compléter" : STAGE_LABELS[stage]}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 xl:gap-1 xl:[&>a]:px-2 xl:[&>button]:px-2">
            {rights.edit && <StudentMessageDialog studentId={profile.id} firstName={profile.firstName} />}
            {profile.phone && (acceptsChannel(profile, "telephone")
              ? <a href={tel(profile.phone)} aria-label={`Appeler ${name}`} className={compact()}><Phone className="size-4" aria-hidden />Appeler</a>
              : <button type="button" disabled title="Appels refusés par l’élève : canal à modifier dans sa fiche" className={compact()}><Phone className="size-4" aria-hidden />Appeler</button>)}
            {rights.edit && <Link href={`/gestion/eleves/${id}/modifier`} className={compact()}><Pencil className="size-3.5" aria-hidden />Modifier</Link>}
            {rights.viewPlanning && <Link href={`/gestion/eleves/${id}/planning`} className={compact()}><CalendarRange className="size-4" aria-hidden />Planning</Link>}
            {rights.plan && <Link href={`/gestion/planning?vue=semaine&nouveau=1&eleve=${id}`} className={compact()}><Calendar className="size-4" aria-hidden />Planifier</Link>}
            {rights.invoice && <Link href={`/gestion/administratif/devis-factures/nouveau?type=facture&eleve=${id}`} className={compact()}><FileText className="size-4" aria-hidden />Facturer</Link>}
          </div>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-ink-muted xl:max-[90rem]:text-[13px]">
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
export function StudentFileTabs({ studentId, active, counts, late, summary, action }: { studentId: string; active: StudentTab; counts: Partial<Record<StudentTab, number>>; late: boolean; summary: string | null; action?: ReactNode }) {
  return (
    <div className="@container flex flex-wrap items-center justify-between gap-x-3 border-b border-line">
      <nav aria-label="Sections de la fiche élève" className="relative flex min-w-0 gap-x-3 overflow-x-auto overflow-y-hidden [scrollbar-width:none] max-sm:flex-wrap">
        {STUDENT_TABS.map(({ key, label, icon: Icon }) => {
          const count = counts[key];
          return (
            <Link
              key={key} href={`/gestion/eleves/${studentId}?onglet=${key}`} scroll={false} aria-current={active === key ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex min-h-12 shrink-0 items-center gap-2 border-b-3 px-1.5 py-2 text-[1rem] focus-visible:rounded focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand",
                active === key ? "border-brand font-extrabold text-brand" : "border-transparent font-medium text-ink-muted hover:text-ink",
              )}
            >
              <Icon className="size-5 max-[24rem]:hidden xl:@max-[44rem]:hidden" aria-hidden />{label}
              {key === "finances" && late && <span className="size-2 rounded-full bg-danger" role="img" aria-label="un paiement est en retard" />}
              {count !== undefined && (key !== "dossier" || count > 0) && (
                <span className={cn("rounded-full px-2 text-sm leading-6 tabular-nums", active === key ? "bg-brand-soft" : key === "dossier" ? "bg-warning-soft text-warning" : "bg-subtle text-ink-muted")}>
                  {count}{key === "dossier" && <span className="sr-only"> pièces non validées</span>}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      {summary && <p className="shrink-0 text-xs font-semibold text-ink-muted max-2xl:hidden">{summary}</p>}
      {action}
    </div>
  );
}
