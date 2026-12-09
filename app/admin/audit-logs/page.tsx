import { AdminAuditLogsView } from "@/components/admin/admin-audit-settings-view";
import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";

export default function AdminAuditLogsPage() {
  return (
    <AdminCapabilityGate capability="audit_logs">
      <AdminAuditLogsView />
    </AdminCapabilityGate>
  );
}
