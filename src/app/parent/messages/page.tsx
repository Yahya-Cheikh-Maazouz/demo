import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingLabel, Skeleton } from "@/components/ui/skeleton";
import { ParentMessages } from "@/features/parent/messages";
import { childParam } from "@/features/parent/query";

export const metadata: Metadata = { title: "Messages" };

async function Content({ searchParams }: { searchParams: PageProps<"/parent/messages">["searchParams"] }) {
  return <ParentMessages child={childParam(await searchParams)} />;
}

export default function ParentMessagesPage({ searchParams }: PageProps<"/parent/messages">) {
  return (
    <>
      <PageHeader eyebrow="Mes informations" title="Messages" description="Vos échanges avec l’auto-école, dont les relances sur le dossier de votre enfant." />
      <Suspense
        fallback={
          <>
            <LoadingLabel>Chargement de vos messages…</LoadingLabel>
            <Skeleton className="h-80 rounded-3xl" />
          </>
        }
      >
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
