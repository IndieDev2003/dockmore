import { AdminBlogsView } from "@/components/admin/admin-blogs-view";
import { AdminCapabilityGate } from "@/components/admin/admin-capability-gate";

export default function AdminBlogsPage() {
  return (
    <AdminCapabilityGate capability="blog_management">
      <AdminBlogsView />
    </AdminCapabilityGate>
  );
}
