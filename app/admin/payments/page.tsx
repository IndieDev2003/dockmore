import { AdminPaymentsView } from "@/components/admin/admin-billing-view";
import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";

export default function AdminPaymentsPage() {
  return (
    <AdminCapabilityGate capability="billing_management">
      <AdminPaymentsView />
    </AdminCapabilityGate>
  );
}
