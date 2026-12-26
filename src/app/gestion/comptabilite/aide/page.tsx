import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BookOpenText, Download, Eye, ShieldCheck } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { AccountingTitle, InvalidOfficeNotice, NoAssignmentNotice } from "@/features/comptabilite/accounting-ui";
import { getAccountingSnapshot } from "@/lib/api/comptabilite";
import { getGestionUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Centre d’aide · Comptabilité" };
type Search = Promise<{ office?: string | string[] }>;
const one = (value: string | string[] | undefined) => typeof value === "string" ? value : null;

export default async function AccountingHelpPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const [user, snapshot] = await Promise.all([getGestionUser(), getAccountingSnapshot({ office: one(params.office) })]);
  return <div className="space-y-4"><AccountingTitle title="Centre d’aide" description="Comprendre les montants, les filtres et les autorisations de cet espace." scope={snapshot.scope} office={snapshot.scope.selectedOffice} />{snapshot.scope.noAssignment ? <NoAssignmentNotice /> : <>{snapshot.scope.invalidSelection && <InvalidOfficeNotice />}<div className="grid gap-3 lg:grid-cols-2"><HelpCard icon={<BookOpenText className="size-5" aria-hidden />} title="Lire les montants"><p><strong>Facturé net</strong> correspond aux factures émises moins les avoirs. Les devis et brouillons sont exclus. <strong>Encaissé</strong> inclut les règlements confirmés à leur date d’encaissement.</p><p>Les soldes « non échus » et « en retard » sont calculés selon l’échéance et le reste à régler, au jour de consultation. Un règlement signalé sans encaissement confirmé n’est pas compté dans la trésorerie.</p></HelpCard><HelpCard icon={<Eye className="size-5" aria-hidden />} title="Filtrer et consulter"><p>La recherche porte sur les références, les pièces et les payeurs du périmètre autorisé. Les filtres de période et d’agence sont conservés dans l’adresse de la page.</p><p>Les détails financiers distinguent le payeur de l’élève bénéficiaire et n’ouvrent pas le dossier élève complet.</p></HelpCard><HelpCard icon={<ShieldCheck className="size-5" aria-hidden />} title="Lecture seule"><p>Les commandes de création, modification, remboursement, validation, transmission, relance, suppression et changement de droits ne sont pas disponibles dans l’espace Comptable.</p><p>Les vérifications de rôle et d’agence s’effectuent côté serveur sur chaque consultation.</p></HelpCard><HelpCard icon={<Download className="size-5" aria-hidden />} title="Téléchargements"><p>{can(user, "comptabilite.exporter") ? "Un responsable habilité vous a attribué l’autorisation d’export. Elle est vérifiée à chaque demande de fichier." : "Le téléchargement est désactivé pour votre compte. Une personne habilitée à gérer l’équipe peut accorder une autorisation d’export distincte."}</p><p>Les justificatifs individuels et les exports groupés suivent des permissions séparées. Le FEC n’est pas proposé sans source comptable complète et générateur validé.</p></HelpCard></div></>}</div>;
}

function HelpCard({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <Card><CardHeader title={title} icon={icon} /><CardBody className="space-y-2 text-sm leading-relaxed text-ink-muted">{children}</CardBody></Card>;
}

