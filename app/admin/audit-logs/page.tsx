import {
  type AdminAuditLogItem,
  AdminAuditLogsView,
} from "@/components/admin/admin-audit-settings-view";
import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import { toClientJson } from "@/lib/serialization";
import { listAdminAuditLogs } from "@/modules/admin/admin.service";

async function AdminAuditLogsContent() {
  const logs = await listAdminAuditLogs(100);
  return <AdminAuditLogsView logs={toClientJson<AdminAuditLogItem[]>(logs)} />;
}

export default function AdminAuditLogsPage() {
  return (
    <AdminCapabilityGate capability="audit_logs">
      <AdminAuditLogsContent />
    </AdminCapabilityGate>
  );
}
