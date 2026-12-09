import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import { AdminSupportView } from "@/components/admin/admin-support-view";

export default function AdminSupportPage() {
  return (
    <AdminCapabilityGate capability="support_tickets">
      <AdminSupportView />
    </AdminCapabilityGate>
  );
}
