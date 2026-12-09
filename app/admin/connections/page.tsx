import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import { AdminConnectionsView } from "@/components/admin/admin-operations-view";

export default function AdminConnectionsPage() {
  return (
    <AdminCapabilityGate capability="overview">
      <AdminConnectionsView />
    </AdminCapabilityGate>
  );
}
