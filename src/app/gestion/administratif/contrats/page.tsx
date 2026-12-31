import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied } from "@/components/gestion/access-denied";
import { Skeleton } from "@/components/ui/skeleton";
import { AdministratifHeader } from "@/features/administratif/header";
import { ContractList, ContractListSkeleton } from "@/features/contrats/list/contract-list";
import { CreateContractButton, type ContractCandidate } from "@/features/contrats/list/create-contract-button";
import { parseContractListParams } from "@/features/contrats/meta";
import { TRAINING_PROFILE_META } from "@/features/parcours/training-meta";
import { getContractReadyIds, getContracts } from "@/lib/api/contrats";
import { getStaffUser, getStudentRows } from "@/lib/api/gestion";
import { isReadOnly } from "@/lib/api/subscription-status";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Contrats" };

type SearchParams = PageProps<"/gestion/administratif/contrats">["searchParams"];

/** « Créer un contrat »: an evaluated student with a signed quote and no contract. Nothing while the space is read-only. */
async function CreateAction() {
  const [user, readOnly] = await Promise.all([getStaffUser(), isReadOnly()]);
  if (!can(user, "contrats.gerer") || !can(user, "eleves.voir") || readOnly) return null;
  const [rows, ready] = await Promise.all([getStudentRows(), getContractReadyIds()]);
  const students: ContractCandidate[] = rows
    .filter((r) => !r.archived && r.contract.state === "a_creer" && ready.includes(r.id))
    .sort((a, b) => Number(b.isNew) - Number(a.isNew) || a.lastName.localeCompare(b.lastName, "fr"))
    .map((r) => ({
      id: r.id,
      name: `${r.lastName} ${r.firstName}`,
      detail: `${TRAINING_PROFILE_META[r.training].label}${r.isMinor ? ", mineur" : ""}`,
      isNew: r.isNew,
    }));
  return <CreateContractButton students={students} canEnrol={can(user, "eleves.gerer")} />;
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const user = await getStaffUser();
  if (!can(user, "contrats.gerer")) return <AccessDenied what="aux contrats de formation" />;
  const list = await getContracts(parseContractListParams(await searchParams));
  return (
    <ContractList
      list={list}
      createAction={
        <Suspense fallback={<Skeleton className="h-(--button-height) w-40 rounded-xl" />}>
          <CreateAction />
        </Suspense>
      }
    />
  );
}

/** « Contrats » tab of the Administratif module: every training contract of the school (C2). */
export default function ContractsPage({ searchParams }: PageProps<"/gestion/administratif/contrats">) {
  return (
    <>
      <AdministratifHeader
        active="contrats"
        actions={
          <Suspense fallback={<Skeleton className="h-(--button-height) w-40 rounded-xl" />}>
            <CreateAction />
          </Suspense>
        }
      />
      <Suspense fallback={<ContractListSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
