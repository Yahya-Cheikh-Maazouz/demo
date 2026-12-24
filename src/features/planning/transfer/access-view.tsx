// Page of a personal link given after a transfer: its owner's lessons and their reports to sign, or
// a plain refusal. Never says whose link it is.

import Link from "next/link";
import { CalendarX2, ChevronRight, ShieldAlert } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ReportsToSign } from "@/features/eleves/reports-to-sign";
import { compact } from "@/features/relances/compact";
import { formatDate, formatDateLong, formatTimeRange } from "@/lib/format";
import type { LessonSheet } from "@/lib/lesson-file";
import type { AccessLesson, OpenedAccess } from "@/lib/lesson-transfer";
import { LessonDoneButton } from "./lesson-done-button";

const REFUSALS = {
  refuse: { title: "Ce lien ne correspond pas à votre compte", description: "Il est personnel. Vérifiez que vous êtes connecté avec le bon compte, ou contactez l'agence." },
  expire: { title: "Ce lien a expiré", description: "Les leçons concernées sont passées. Contactez l'agence si vous devez encore signer un bilan." },
  retire: { title: "Ce lien n'est plus valable", description: "Les leçons ont été réaffectées ou annulées. L'agence peut vous transmettre un nouveau lien." },
} as const;

type AccessViewProps = { role: "moniteur" | "eleve"; access: OpenedAccess; toSign: LessonSheet[]; published: string[] };

export function AccessView({ role, access, toSign, published }: AccessViewProps) {
  const instructor = role === "moniteur";
  if (access.state !== "valide") {
    const { title, description } = REFUSALS[access.state];
    return (
      <Card>
        <EmptyState
          icon={access.state === "refuse" ? ShieldAlert : CalendarX2}
          title={title}
          description={description}
          action={<Link href={instructor ? "/moniteur" : "/eleve/planning"} className={compact()}>{instructor ? "Voir ma journée" : "Voir mon planning"}</Link>}
        />
      </Card>
    );
  }
  const { lessons } = access;
  return (
    <div className="space-y-3">
      <Card>
        <CardHeader compact title={`${lessons.length} leçon${lessons.length > 1 ? "s" : ""}`} description={instructor ? `À la place de ${access.from} · lien valable jusqu'au ${formatDate(access.expiresAt)}` : `Votre moniteur remplace ${access.from} · lien valable jusqu'au ${formatDate(access.expiresAt)}`} />
        <CardBody compact>
          <ul className="divide-y divide-line">
            {lessons.map((lesson) => (
              <li key={lesson.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{formatDateLong(lesson.start)}, {formatTimeRange(lesson.start, lesson.end)}</p>
                  <p className="text-xs break-words text-ink-muted">{[instructor ? lesson.who : `Avec ${lesson.who}`, lesson.motifs, lesson.place, lesson.vehicle].filter(Boolean).join(" · ")}</p>
                  <p className="text-xs font-medium text-ink-muted">{statusOf(lesson, instructor, toSign, published)}</p>
                </div>
                {instructor && (
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/moniteur/lecons/${encodeURIComponent(lesson.id)}`} className={compact()}>Ouvrir la fiche<ChevronRight className="size-4" aria-hidden /></Link>
                    {lesson.started && !lesson.done && <LessonDoneButton lessonId={lesson.id} who={lesson.who} when={`${formatDate(lesson.start)}, ${formatTimeRange(lesson.start, lesson.end)}`} />}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>
      <Card>
        <CardHeader compact title="Bilans à signer" description={instructor ? "Rédigez le bilan après la leçon, puis signez-le. L'élève signe de son côté." : "Après chaque leçon, relisez le bilan puis signez-le. Il est publié après les deux signatures."} />
        <CardBody compact>
          {/* Kept without anything to sign: it announces the signature just given. */}
          <ReportsToSign sheets={toSign} role={instructor ? "instructor" : "student"} />
          {toSign.length === 0 && <p className="text-sm text-ink-muted">Aucun bilan à signer pour le moment.</p>}
        </CardBody>
      </Card>
      {!instructor && published.length > 0 && <Link href="/eleve/suivi#bilans" className={compact()}>Lire mes bilans publiés<ChevronRight className="size-4" aria-hidden /></Link>}
    </div>
  );
}

function statusOf(lesson: AccessLesson, instructor: boolean, toSign: LessonSheet[], published: string[]): string {
  if (!lesson.started) return "À venir : rien à signer avant la leçon";
  if (!lesson.done) return instructor ? "Leçon à déclarer réalisée avant de signer" : "En attente du bilan de votre moniteur";
  if (published.includes(lesson.id)) return "Bilan signé et publié";
  return toSign.some((s) => s.id === lesson.id) ? "Bilan en attente de votre signature" : instructor ? "En attente de la signature de l'élève" : "En attente du bilan de votre moniteur";
}
