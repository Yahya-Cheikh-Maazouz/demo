import { Phone } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { getTenant } from "@/lib/tenant";

/** The school's phone, on the public pages opened by a secret link. Render inside <Suspense>. */
export async function CallSchool() {
  const tenant = await getTenant();
  if (!tenant?.phone) return null;
  return (
    <a href={`tel:${tenant.phone.replace(/[^\d+]/g, "")}`} aria-label={`Appeler ${tenant.name} au ${tenant.phone}`} className={buttonStyles({ variant: "secondary" })}>
      <Phone className="size-4" aria-hidden />{tenant.phone}
    </a>
  );
}
