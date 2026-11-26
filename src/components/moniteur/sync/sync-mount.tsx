import { INSTRUCTOR_PERMISSION, getInstructorUser } from "@/lib/api/moniteur";
import { can } from "@/lib/permissions";
import { SyncProvider } from "./sync-provider";

/**
 * Reads the session and starts the sync engine for this school + instructor. Render inside
 * <Suspense fallback={null}>: the rest of the shell does not wait for it.
 */
export async function SyncMount() {
  const user = await getInstructorUser();
  return <SyncProvider tenant={user.tenantSlug} instructorId={user.id} enabled={can(user, INSTRUCTOR_PERMISSION)} />;
}
