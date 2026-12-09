import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import { AdminPlansView } from "@/components/admin/admin-plans-view";

export default function AdminPlansPage() {
  return (
    <AdminCapabilityGate capability="plan_management">
      <AdminPlansView />
    </AdminCapabilityGate>
  );
}
