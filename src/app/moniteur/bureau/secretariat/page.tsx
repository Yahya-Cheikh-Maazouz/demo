import type { Metadata } from "next";
import { Suspense } from "react";
import { parseSecretariatQuery, type BureauSearchParams } from "@/features/moniteur/bureau/params";
import { SecretariatTab, SecretariatTabSkeleton } from "@/features/moniteur/bureau/secretariat-tab";
import { PlanningAccess } from "@/features/moniteur/planning-access";

export const metadata: Metadata = {
  title: "Disponibilités & secrétariat · Vue Bureau",
};

type Props = { searchParams: Promise<BureauSearchParams> };

async function Secretariat({ searchParams }: Props) {
  return <SecretariatTab query={parseSecretariatQuery(await searchParams)} />;
}

/** Tab 4 (M8), ?type=creneau|indisponibilite&eleve=<id>. The frame shows the access notice. */
export default function BureauSecretariatPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<SecretariatTabSkeleton />}>
      <PlanningAccess denied={null}>
        <Secretariat searchParams={searchParams} />
      </PlanningAccess>
    </Suspense>
  );
}
