import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import { AdminWorkspacesView } from "@/components/admin/admin-workspaces-view";

export default function AdminWorkspacesPage() {
  return (
    <AdminCapabilityGate capability="user_management">
      <AdminWorkspacesView />
    </AdminCapabilityGate>
  );
}
