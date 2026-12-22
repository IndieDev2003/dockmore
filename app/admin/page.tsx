import type { Metadata } from "next";
import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import { AdminDashboardView, type AdminOverview } from "@/components/admin/admin-dashboard-view";
import { toClientJson } from "@/lib/serialization";
import { getAdminOverview } from "@/modules/admin/admin.service";

export const metadata: Metadata = {
  title: "Admin Console",
};

async function AdminOverviewContent() {
  const overview = await getAdminOverview();
  return <AdminDashboardView initialOverview={toClientJson<AdminOverview>(overview)} />;
}

export default function AdminPage() {
  return (
    <AdminCapabilityGate capability="overview">
      <AdminOverviewContent />
    </AdminCapabilityGate>
  );
}
