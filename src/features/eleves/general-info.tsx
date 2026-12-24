// Identity card of the student file, on the right: scrolls on its own when it is taller than the screen.

import Link from "next/link";
import type { ReactNode } from "react";
import { Check, Pencil } from "lucide-react";
import { TrainingEditButton } from "@/features/parcours/training-form";
import { GEARBOX_META, TRAINING_PROFILE_META } from "@/features/parcours/training-meta";
import { compact } from "@/features/relances/compact";
import { rangeCount, rangesByDay } from "@/lib/availability";
import { cn } from "@/lib/cn";
import { GUARDIAN_QUALITY_LABELS } from "@/lib/contract-rules";
import { ageAt, dayKey, formatDate, formatDuration, formatRelativeDay, formatTime, initials, maskEmail, maskPhone } from "@/lib/format";
import { instructorLabel, motifsLabel } from "@/lib/planning-motifs";
import type { StudentDossier } from "@/lib/student-dossier";
import type { Lesson, StudentFile, TrainingTrack } from "@/lib/types";
import { ArchiveButton } from "./archive-button";
import { NephCell } from "./list-controls";
import { MaskedContact } from "./masked-contact";

const TITLE = "text-[13px] font-bold tracking-[0.08em] text-ink-muted uppercase";

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-line px-[18px] py-3.5">
      <div className="mb-2 flex items-center justify-between gap-2"><h3 className={TITLE}>{title}</h3>{action}</div>
      {children}
    </section>
  );
}

const missing = (value: string | null | undefined, text = "À renseigner") => value?.trim() || <span className="text-ink-muted">{text}</span>;

function Row({ label, stacked, children }: { label: string; stacked?: boolean; children: ReactNode }) {
  return (
    <div className={cn("py-[5px]", !stacked && "flex items-start justify-between gap-3")}>
      <dt className="shrink-0 text-xs leading-5 text-ink-muted">{label}</dt>
      <dd className={cn("min-w-0 text-sm font-semibold text-ink", !stacked && "text-right")}>{children}</dd>
    </div>
  );
}

const appointment = (l: Lesson, now: string) => (
  <li key={l.id} className="py-1 text-[13px]">
    <p className="font-semibold text-ink">{formatRelativeDay(l.start, now)} à {formatTime(l.start)}</p>
    <p className="text-xs text-ink-muted">{motifsLabel(l)} · {instructorLabel(l)}</p>
  </li>
);

export function GeneralInfo({ file, dossier, track, rights }: { file: StudentFile; dossier: StudentDossier; track: TrainingTrack | null; rights: { manage: boolean; edit: boolean } }) {
  const { profile, now, balance } = file;
  const name = `${profile.firstName} ${profile.lastName}`;
  const edit = `/gestion/eleves/${profile.id}/modifier`;
  const guardian = profile.legalGuardian;
  const last = file.history.filter((l) => l.status === "effectue").slice(0, 2);
  const next = file.upcoming.slice(0, 2);
  const pencil = rights.edit && <Link href={edit} aria-label="Modifier l’identité" className="inline-flex size-7 items-center justify-center rounded-md text-brand hover:bg-brand-soft max-lg:size-11"><Pencil className="size-3.5" aria-hidden /></Link>;

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-[0_6px_18px_-8px_rgb(20_50_45/0.2)]">
      <div className="overscroll-contain xl:max-h-[calc(100dvh-var(--staff-bar-height)-3.5rem)] xl:overflow-y-auto xl:[scrollbar-color:var(--color-line-strong)_transparent] xl:[scrollbar-width:thin]" tabIndex={0} role="region" aria-label="Carte d’identité de l’élève">
        <div className="flex flex-col items-center bg-linear-to-b from-[#e9f3f2] to-surface px-[18px] pt-[18px] pb-4 text-center">
          <span className="relative">
            <span aria-hidden className="flex size-[84px] items-center justify-center rounded-full bg-linear-to-br from-[#147a70] to-[#58aca2] text-xl font-bold text-white ring-4 ring-white">{initials(profile.firstName, profile.lastName)}</span>
            {rights.edit && <Link href={edit} aria-label={`Modifier la fiche de ${name}`} className="absolute -right-1.5 -bottom-1.5 flex size-7 items-center justify-center rounded-full border-2 border-white bg-brand text-on-brand hover:bg-brand-strong max-lg:size-11"><Pencil className="size-3" aria-hidden /></Link>}
          </span>
          <h2 className="mt-4 text-[17px]! leading-6 font-bold text-ink">{name}</h2>
          <p className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[13px]">
            <span className={cn("rounded-md px-2 py-0.5 font-semibold", profile.archived ? "bg-subtle text-ink-muted" : "bg-brand-soft text-brand")}>{profile.archived ? "Dossier archivé" : "Dossier actif"}</span>
            <span className="border-l border-line-strong pl-2 text-xs text-ink-muted">Dossier n° {dossier.fileReference}</span>
          </p>
          {rights.edit && <Link href={edit} className={compact("white", false, "mt-3.5 min-h-[42px] w-full")}><Pencil className="size-3.5" aria-hidden />Modifier le profil</Link>}
        </div>

        <Section title="Identité et inscription" action={pencil}>
          <dl>
            <Row label="NEPH">{dossier.nephMasked ? <NephCell studentId={profile.id} name={name} masked={dossier.nephMasked} canReveal={rights.manage} /> : missing(null)}</Row>
            <Row label="Genre">{missing(profile.gender, "Non renseigné")}</Row>
            <Row label="Âge">{dossier.age === null ? missing(null) : `${dossier.age} ans`}</Row>
            <Row label="Né(e) le">{dossier.age === null ? missing(null) : formatDate(profile.birthDate)}</Row>
            <Row label="Type">{profile.studentType}</Row>
            <Row label="Financeur">{missing(profile.financer)}</Row>
            <Row label="Bureau">{missing(profile.office)}</Row>
            <Row label="Permis">B · {GEARBOX_META[profile.gearbox].label}</Row>
            <Row label="Forfait">{balance.packageName}{balance.packageHours > 0 && ` · ${formatDuration(balance.packageHours)}`}</Row>
            <Row label="Code">{track?.codeObtainedAt ? `Obtenu le ${formatDate(track.codeObtainedAt)}` : "Non obtenu"}</Row>
          </dl>
          <p className="my-2 flex items-center gap-2 rounded-md bg-subtle px-2 py-2 text-[13px] font-semibold text-ink-muted">
            <span className="flex size-4 items-center justify-center rounded bg-ink-subtle/70 text-white"><Check className="size-3" aria-hidden /></span>
            {profile.training === "B" ? "Formation standard" : TRAINING_PROFILE_META[profile.training].full}{profile.accelerated && " · accélérée"}
          </p>
          <dl>
            <Row label="Adresse" stacked>{profile.address.line1.trim() ? <>{profile.address.line1}<br />{profile.address.postalCode} {profile.address.city}</> : missing(null)}</Row>
            <Row label="Lieu de naissance" stacked>{missing(profile.birthPlace)}</Row>
            {profile.phoneSecondary && <Row label="Téléphone secondaire" stacked><MaskedContact icon={null} href={`tel:${profile.phoneSecondary.replace(/[^\d+]/g, "")}`} value={profile.phoneSecondary} masked={maskPhone(profile.phoneSecondary)} noun="le téléphone secondaire" /></Row>}
          </dl>
          {rights.edit && track && dossier.age !== null && (
            <div className="mt-2">
              <TrainingEditButton
                studentId={profile.id} firstName={profile.firstName} age={ageAt(profile.birthDate, now)} profile={profile.training} gearbox={profile.gearbox}
                codeObtainedOn={track.codeObtainedAt ? dayKey(track.codeObtainedAt) : null} today={dayKey(now)} affiValidated={track.affi !== null}
              />
            </div>
          )}
        </Section>

        <Section title="Entourage">
          {guardian ? (
            <div className="space-y-0.5 text-[13px] text-ink-muted">
              <p className="font-semibold text-ink">{guardian.name}</p>
              <p className="text-xs">{guardian.quality ? GUARDIAN_QUALITY_LABELS[guardian.quality] : "Représentant légal"}</p>
              <p><MaskedContact icon={null} href={`tel:${guardian.phone.replace(/[^\d+]/g, "")}`} value={guardian.phone} masked={maskPhone(guardian.phone)} noun="le téléphone du représentant légal" /></p>
              <p><MaskedContact icon={null} href={`mailto:${guardian.email}`} value={guardian.email} masked={maskEmail(guardian.email)} noun="l’e-mail du représentant légal" /></p>
            </div>
          ) : <p className="text-[13px] text-ink-muted">{profile.isMinor ? "Représentant légal à renseigner" : "Élève majeur : aucun représentant légal"}</p>}
          {track && track.accompagnateurs.length > 0 && (
            <ul className="mt-2 space-y-1 text-[13px] text-ink-muted">
              {track.accompagnateurs.map((p) => <li key={p.id}><span className="font-semibold text-ink">{p.name}</span> · accompagnateur, {p.relationship.toLowerCase()}</li>)}
            </ul>
          )}
        </Section>

        <Section title="Moniteur référent">
          <p className="text-sm font-semibold text-ink">{profile.referentInstructor.firstName} {profile.referentInstructor.lastName}</p>
          <p className="mt-0.5 text-xs text-ink-muted">{profile.restrictedToReferent ? "Réservation limitée à ce moniteur" : "Réservation ouverte à tous les moniteurs"}</p>
          {file.bookingControl.blocked && <p className="mt-1.5 rounded-md bg-danger-soft px-2 py-1.5 text-xs font-medium text-danger">Réservation bloquée : {file.bookingControl.reason}</p>}
        </Section>

        <Section title="Disponibilités" action={profile.availabilities.length > 0 && <span className="text-xs text-ink-muted">{rangeCount(profile.availabilities.length)}</span>}>
          {profile.availabilities.length === 0 ? <p className="text-[13px] text-ink-muted">À renseigner</p> : (
            <ul className="space-y-1 text-[13px]">
              {rangesByDay(profile.availabilities).map(({ day, labels }) => <li key={day} className="flex justify-between gap-2"><span className="font-semibold text-ink">{day}</span><span className="text-right text-ink-muted tabular-nums">{labels.join(" · ")}</span></li>)}
            </ul>
          )}
        </Section>

        <Section title="Rendez-vous">
          <p className="text-xs text-ink-muted">Prochains</p>
          {next.length ? <ul>{next.map((l) => appointment(l, now))}</ul> : <p className="py-1 text-[13px] text-ink">Aucun rendez-vous prévu</p>}
          <p className="mt-2 text-xs text-ink-muted">Derniers</p>
          {last.length ? <ul>{last.map((l) => appointment(l, now))}</ul> : <p className="py-1 text-[13px] text-ink">Aucun rendez-vous effectué</p>}
          <dl className="mt-1"><Row label="Non-présentations">{file.stats.noShows}</Row></dl>
        </Section>

        {rights.manage && <div className="border-t border-line px-[18px] py-3 text-center"><ArchiveButton studentId={profile.id} archived={profile.archived} name={name} /></div>}
      </div>
    </div>
  );
}
