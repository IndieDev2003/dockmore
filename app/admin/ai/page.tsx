import { AdminAIView } from "@/components/admin/admin-ai-view";
import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";

export default function AdminAIPage() {
  return (
    <AdminCapabilityGate capability="ai_tools">
      <AdminAIView />
    </AdminCapabilityGate>
  );
}
