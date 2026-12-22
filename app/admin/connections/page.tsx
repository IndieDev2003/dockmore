import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import {
  type AdminConnectionRow,
  AdminConnectionsView,
} from "@/components/admin/admin-operations-view";
import { toClientJson } from "@/lib/serialization";
import { listAdminConnections } from "@/modules/admin/admin.service";

async function AdminConnectionsContent() {
  const connections = await listAdminConnections(60);
  return <AdminConnectionsView connections={toClientJson<AdminConnectionRow[]>(connections)} />;
}

export default function AdminConnectionsPage() {
  return (
    <AdminCapabilityGate capability="overview">
      <AdminConnectionsContent />
    </AdminCapabilityGate>
  );
}
