import { Disclosure } from "@/components/ui/disclosure";
import { MapPin } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getAgencyPlaces, getMeetingPlaces, getStaffUser } from "@/lib/api/gestion";
import { can } from "@/lib/permissions";
import { MeetingPlacesForm } from "./lieux-form";

/**
 * « Lieux de rendez-vous » (V-6, R07): the agency of each office stays the default place; the
 * saved places (stations, car parks…) are offered by the booking form and the unavailability
 * conditions. Needs "regles.gerer"; nothing for the others. Anchor #lieux. Render inside <Suspense>.
 */
export async function MeetingPlacesSection() {
  const user = await getStaffUser();
  if (!can(user, "regles.gerer")) return null;
  const [places, agencies] = await Promise.all([getMeetingPlaces(), getAgencyPlaces()]);

  return (
    <Disclosure title="Lieux de rendez-vous">
      <section id="lieux" aria-labelledby="lieux-titre" className="scroll-mt-24">
        <Card>
          <CardHeader
            title={<span id="lieux-titre">Lieux de rendez-vous</span>}
            description="L'agence reste le lieu par défaut. Les lieux enregistrés servent aux départs fréquents."
            icon={<MapPin className="size-5" aria-hidden />}
          />
          <CardBody>
            <MeetingPlacesForm places={places} agencies={agencies} />
          </CardBody>
        </Card>
      </section>
    </Disclosure>
  );
}
