import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import { AdminSEOView } from "@/components/admin/admin-seo-view";

export default function AdminSEOPage() {
  return (
    <AdminCapabilityGate capability="seo_management">
      <AdminSEOView />
    </AdminCapabilityGate>
  );
}
