import type { Metadata } from "next";
import { Suspense } from "react";
import { parseWeekQuery, type BureauSearchParams } from "@/features/moniteur/bureau/params";
import { WeekPlanning, WeekPlanningSkeleton } from "@/features/moniteur/bureau/week-planning";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ReportsToSign } from "@/features/eleves/reports-to-sign";
import { getReportsToSign } from "@/lib/api/moniteur";
import { PlanningAccess } from "@/features/moniteur/planning-access";

export const metadata: Metadata = {
  title: "Planning & préparation · Vue Bureau",
};

type Props = { searchParams: Promise<BureauSearchParams> };

async function Week({ searchParams }: Props) {
  return <WeekPlanning query={parseWeekQuery(await searchParams)} />;
}

/** The tablet signs both at once at the end of the lesson; here, the reports it did not. */
async function Reports() {
  const sheets = await getReportsToSign();
  return (
    <Card className="mb-3">
      <CardHeader compact title={`Bilans à signer (${sheets.length})`} description="Rédigez le bilan, puis signez-le. L’élève le reçoit après les deux signatures." />
      <CardBody compact>
        <ReportsToSign sheets={sheets} role="instructor" />
        {sheets.length === 0 && <p className="text-sm text-ink-muted">Aucun bilan en attente.</p>}
      </CardBody>
    </Card>
  );
}

/** Tab 1 (M5), ?semaine=YYYY-MM-DD&filtre=a-preparer|cloturees&lecon=<id>. The frame shows the access notice. */
export default function BureauPlanningPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<WeekPlanningSkeleton />}>
      <PlanningAccess denied={null}>
        <Suspense fallback={null}><Reports /></Suspense>
        <Week searchParams={searchParams} />
      </PlanningAccess>
    </Suspense>
  );
}
