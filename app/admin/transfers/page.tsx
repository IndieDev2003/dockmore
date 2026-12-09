import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import { AdminTransfersView } from "@/components/admin/admin-operations-view";

export default function AdminTransfersPage() {
  return (
    <AdminCapabilityGate capability="overview">
      <AdminTransfersView />
    </AdminCapabilityGate>
  );
}
