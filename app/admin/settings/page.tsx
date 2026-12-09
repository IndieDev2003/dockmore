import { AdminSettingsView } from "@/components/admin/admin-audit-settings-view";
import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";

export default function AdminSettingsPage() {
  return (
    <AdminCapabilityGate capability="system_settings">
      <AdminSettingsView />
    </AdminCapabilityGate>
  );
}
