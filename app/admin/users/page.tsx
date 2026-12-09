import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import { AdminUsersView } from "@/components/admin/admin-users-view";

export default function AdminUsersPage() {
  return (
    <AdminCapabilityGate capability="user_management">
      <AdminUsersView />
    </AdminCapabilityGate>
  );
}
