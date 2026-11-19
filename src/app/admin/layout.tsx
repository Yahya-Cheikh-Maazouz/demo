import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/admin-shell";

// The platform is not a school's space: its own title suffix ("Auto-écoles · Plateforme").
export const metadata: Metadata = {
  title: { default: "Plateforme", template: "%s · Plateforme" },
};

/** Platform back-office: reachable on the platform host only (proxy.ts), for super-admins (src/lib/api/admin.ts). */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
