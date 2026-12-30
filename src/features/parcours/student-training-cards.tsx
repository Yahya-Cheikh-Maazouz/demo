import { Card, CardBody } from "@/components/ui/card";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { getTrainingTrack } from "@/lib/api/eleve";
import { MyAffi } from "./affi-documents";
import { CodeStatusCard, MinimumHoursCard } from "./training-progress";

/** /eleve/suivi, every profile: the code (ETG) and the minimum hours. Render inside <Suspense>. */
export async function TrainingProgressCards({ columns = "two" }: { columns?: "one" | "two" }) {
  const track = await getTrainingTrack();
  return (
    <section aria-labelledby="suivi-code-heures">
      <h2 id="suivi-code-heures" className="mb-3 text-xl font-extrabold tracking-[-0.02em] text-ink">
        Code et heures obligatoires
      </h2>
      <div className={columns === "one" ? "grid gap-4" : "grid gap-4 md:grid-cols-2"}>
        <CodeStatusCard codeObtainedAt={track.codeObtainedAt} profile={track.profile} headingLevel="h3" />
        <MinimumHoursCard hours={track.hours} gearbox={track.gearbox} headingLevel="h3" />
      </div>
    </section>
  );
}

/** /eleve/documents: the AFFI once it exists. Render inside a <Card> and <Suspense>. */
export async function AffiEntry() {
  const { affi, affiRevision } = await getTrainingTrack();
  if (!affi) return null;
  return (
    <CardBody className="border-b border-line">
      <h3 className="mb-2 font-semibold text-ink">Attestation de fin de formation initiale</h3>
      <MyAffi affi={affi} revision={affiRevision} />
    </CardBody>
  );
}

export function TrainingProgressCardsSkeleton({ columns = "two" }: { columns?: "one" | "two" }) {
  return (
    <div className={columns === "one" ? "grid gap-4" : "grid gap-4 md:grid-cols-2"}>
      <LoadingLabel>Chargement du code et des heures…</LoadingLabel>
      <Skeleton className="h-7 w-72 max-w-full md:col-span-2" />
      {[0, 1].map((i) => (
        <Card key={i} className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Skeleton className="size-(--button-height) rounded-2xl" />
              <div className="space-y-2">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-6 w-52 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
          <Skeleton className="mt-5 h-7 w-56 max-w-full" />
          <Skeleton className="mt-3 h-2.5 w-full rounded-full" />
          <Skeleton className="mt-5 h-4 w-full" />
        </Card>
      ))}
    </div>
  );
}
