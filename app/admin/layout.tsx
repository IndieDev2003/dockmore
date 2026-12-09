import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPageContext } from "@/lib/authorization/tenant";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Admin Console",
  description: "DockMore administration console.",
  path: "/admin",
  noIndex: true,
});

async function AdminAuthBoundary({ children }: { children: ReactNode }) {
  const ctx = await requireAdminPageContext();

  return (
    <AdminShell
      user={{
        id: ctx.user.id,
        name: ctx.user.name,
        email: ctx.user.email,
        role: ctx.profile.role,
      }}
    >
      {children}
    </AdminShell>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-96 w-full rounded-xl" />}>
      <AdminAuthBoundary>{children}</AdminAuthBoundary>
    </Suspense>
  );
}
