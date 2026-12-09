import { AdminSubscriptionsView } from "@/components/admin/admin-billing-view";
import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";

export default function AdminSubscriptionsPage() {
  return (
    <AdminCapabilityGate capability="billing_management">
      <AdminSubscriptionsView />
    </AdminCapabilityGate>
  );
}
