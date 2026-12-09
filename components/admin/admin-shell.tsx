"use client";

import {
  Activity,
  ArrowLeft,
  ArrowLeftRight,
  Bot,
  CreditCard,
  FileText,
  Globe,
  HardDrive,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Menu,
  Receipt,
  Settings,
  ShieldAlert,
  Sliders,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { type AdminCapability, hasAdminPermission } from "@/lib/authorization/admin-rbac";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/models/user-profile.model";

interface AdminNavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  capability: AdminCapability;
}

const ADMIN_NAV: AdminNavItem[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, capability: "overview" },
  { href: "/admin/users", label: "Users", icon: Users, capability: "user_management" },
  { href: "/admin/workspaces", label: "Workspaces", icon: Layers, capability: "user_management" },
  {
    href: "/admin/subscriptions",
    label: "Subscriptions",
    icon: CreditCard,
    capability: "billing_management",
  },
  {
    href: "/admin/payments",
    label: "Payments & Webhooks",
    icon: Receipt,
    capability: "billing_management",
  },
  { href: "/admin/plans", label: "Plans & Quotas", icon: Sliders, capability: "plan_management" },
  { href: "/admin/connections", label: "Connections", icon: HardDrive, capability: "overview" },
  { href: "/admin/transfers", label: "Transfers", icon: ArrowLeftRight, capability: "overview" },
  { href: "/admin/blogs", label: "Blog CMS", icon: FileText, capability: "blog_management" },
  { href: "/admin/ai", label: "AI Studio & Prompts", icon: Bot, capability: "ai_tools" },
  { href: "/admin/support", label: "Support & KB", icon: LifeBuoy, capability: "support_tickets" },
  { href: "/admin/seo", label: "SEO & FAQs", icon: Globe, capability: "seo_management" },
  { href: "/admin/audit-logs", label: "Audit Logs", icon: Activity, capability: "audit_logs" },
  { href: "/admin/settings", label: "Settings", icon: Settings, capability: "system_settings" },
];

export interface AdminShellUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

function AdminSidebar({ user, onNavigate }: { user: AdminShellUser; onNavigate?: () => void }) {
  const pathname = usePathname();
  const visibleItems = ADMIN_NAV.filter((item) => hasAdminPermission(user.role, item.capability));

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b px-4">
        <Link href="/admin" onClick={onNavigate} className="flex items-center gap-2 font-semibold">
          <ShieldAlert className="size-4 text-primary" />
          <span>DockMore Admin</span>
        </Link>
        <Badge variant="outline" className="text-[10px]">
          {user.role.replace("_", " ")}
        </Badge>
      </div>

      <ScrollArea className="flex-1 px-3 py-4">
        <nav aria-label="Admin navigation" className="space-y-0.5">
          {visibleItems.map((item) => {
            const active =
              item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <item.icon className="size-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </ScrollArea>

      <div className="border-t p-3">
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start"
          render={<Link href="/dashboard" onClick={onNavigate} />}
        >
          <ArrowLeft className="size-4" />
          Back to Workspace
        </Button>
      </div>
    </div>
  );
}

export function AdminShell({ user, children }: { user: AdminShellUser; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-60 shrink-0 border-r bg-sidebar text-sidebar-foreground md:block">
        <div className="sticky top-0 h-screen">
          <AdminSidebar user={user} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b bg-background/85 px-4 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="md:hidden"
                    aria-label="Open admin menu"
                  />
                }
              >
                <Menu className="size-4" />
              </SheetTrigger>
              <SheetContent side="left" className="w-64 p-0">
                <SheetHeader className="sr-only">
                  <SheetTitle>Admin Navigation</SheetTitle>
                </SheetHeader>
                <AdminSidebar user={user} onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
            <span className="text-sm font-medium text-muted-foreground">
              Administration Console
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="hidden sm:inline">{user.email}</span>
            <Badge variant="secondary">{user.role}</Badge>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
