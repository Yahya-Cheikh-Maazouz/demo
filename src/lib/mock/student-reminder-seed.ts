import { parisTime } from "@/lib/paris-time";
import { reminderLabels, type JournalEntry, type ReminderReason } from "@/lib/student-reminders";
import { DEFAULT_TENANT_SLUG } from "./data";
import type { TenantState } from "./store";

/** Example history for the default demo school; entries are local simulations, never deliveries. */
export function seedReminderHistoryDemo(t: TenantState, now: Date): void {
  if (t.slug !== DEFAULT_TENANT_SLUG) return;

  const examples: Array<{
    id: string;
    studentId: string;
    daysAgo: number;
    hour: number;
    minute: number;
    reason: ReminderReason;
    origin: NonNullable<JournalEntry["origin"]>;
    channel: string;
    result: string;
    message: string;
    comment: string;
  }> = [
    {
      id: "demo-relance-romain-20261126",
      studentId: "s-romain",
      daysAgo: 17,
      hour: 10,
      minute: 15,
      reason: "impaye",
      origin: "automatique",
      channel: "SMS et e-mail",
      result: "Simulation locale · non transmise",
      message: "Bonjour Romain, un règlement reste à régulariser. Contactez l’auto-école pour faire le point sur votre dossier.",
      comment: "Exemple de suivi : vérifier le règlement avant la prochaine leçon.",
    },
    {
      id: "demo-relance-jules-20261202",
      studentId: "u-jules",
      daysAgo: 11,
      hour: 14,
      minute: 5,
      reason: "pieces",
      origin: "manuelle",
      channel: "E-mail",
      result: "Préparée · simulation locale",
      message: "Bonjour Jules, une pièce de votre dossier doit être remplacée. Merci de nous transmettre un justificatif à jour.",
      comment: "Exemple de note interne : contrôler le document reçu avant la prochaine relance.",
    },
    {
      id: "demo-relance-romain-20261203",
      studentId: "s-romain",
      daysAgo: 10,
      hour: 9,
      minute: 30,
      reason: "impaye",
      origin: "automatique",
      channel: "SMS",
      result: "Simulation locale · non transmise",
      message: "Bonjour Romain, votre échéance est toujours à régulariser. L’auto-école reste disponible pour vous accompagner.",
      comment: "Deuxième exemple de suivi, pour illustrer l’historique chronologique.",
    },
    {
      id: "demo-relance-mehdi-20261209",
      studentId: "s-mehdi",
      daysAgo: 4,
      hour: 11,
      minute: 20,
      reason: "echeance",
      origin: "automatique",
      channel: "SMS et e-mail",
      result: "Simulation locale · non transmise",
      message: "Bonjour Mehdi, une échéance de votre formation approche. Pensez à vérifier votre espace élève.",
      comment: "Exemple de relance multicanale visible pour la présentation.",
    },
    {
      id: "demo-relance-zoe-20261211",
      studentId: "s-zoe",
      daysAgo: 2,
      hour: 16,
      minute: 10,
      reason: "contrat",
      origin: "automatique",
      channel: "E-mail",
      result: "Simulation locale · non transmise",
      message: "Bonjour Zoé, une action reste à effectuer sur votre contrat de formation. Retrouvez les détails dans votre espace élève.",
      comment: "Exemple de suivi automatique, sans transmission réelle.",
    },
  ];

  for (const example of examples) {
    const student = t.students.get(example.studentId);
    if (!student || student.journal?.some((entry) => entry.id === example.id)) continue;

    const entry: JournalEntry = {
      id: example.id,
      date: parisTime(now, -example.daysAgo, example.hour, example.minute).toISOString(),
      category: "Relance",
      reason: example.reason,
      origin: example.origin,
      label: reminderLabels[example.reason],
      channel: example.channel,
      author: "Claire Dupont",
      result: example.result,
      message: example.message,
      comment: example.comment,
      simulation: true,
    };
    student.journal ??= [];
    student.journal.push(entry);
  }
}
