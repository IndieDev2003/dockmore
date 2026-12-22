import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";
import {
  type AdminTransferRow,
  AdminTransfersView,
} from "@/components/admin/admin-operations-view";
import { getQueueHealthSnapshot } from "@/lib/queue/monitoring";
import { toClientJson } from "@/lib/serialization";
import { listAdminTransfers } from "@/modules/admin/admin.service";

async function AdminTransfersContent() {
  const [transfers, queueSnapshot] = await Promise.all([
    listAdminTransfers(60),
    getQueueHealthSnapshot(),
  ]);
  return (
    <AdminTransfersView
      transfers={toClientJson<AdminTransferRow[]>(transfers)}
      queues={queueSnapshot.queues}
    />
  );
}

export default function AdminTransfersPage() {
  return (
    <AdminCapabilityGate capability="overview">
      <AdminTransfersContent />
    </AdminCapabilityGate>
  );
}
