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
  Receipt,
  Settings,
  ShieldAlert,
  Sliders,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { type AdminCapability, hasAdminPermission } from "@/lib/authorization/admin-rbac";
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

function AdminSidebarNav({ user }: { user: AdminShellUser }) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const visibleItems = ADMIN_NAV.filter((item) => hasAdminPermission(user.role, item.capability));

  function handleNavigate() {
    if (isMobile) {
      setOpenMobile(false);
    }
  }

  return (
    <>
      <SidebarHeader className="border-b p-0">
        <div className="flex h-14 items-center justify-between gap-2 px-4 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2">
          <Link
            href="/admin"
            onClick={handleNavigate}
            className="flex items-center gap-2 font-semibold"
          >
            <ShieldAlert className="size-4 shrink-0 text-primary" />
            <span className="group-data-[collapsible=icon]:hidden">DockMore Admin</span>
          </Link>
          <Badge variant="outline" className="text-[10px] group-data-[collapsible=icon]:hidden">
            {user.role.replace("_", " ")}
          </Badge>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {visibleItems.map((item) => {
                const active =
                  item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      isActive={active}
                      tooltip={item.label}
                      render={<Link href={item.href} onClick={handleNavigate} />}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t p-3 group-data-[collapsible=icon]:p-2">
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
          render={<Link href="/dashboard" onClick={handleNavigate} />}
        >
          <ArrowLeft className="size-4 shrink-0" />
          <span className="group-data-[collapsible=icon]:hidden">Back to Workspace</span>
        </Button>
      </SidebarFooter>
    </>
  );
}

export function AdminShell({ user, children }: { user: AdminShellUser; children: ReactNode }) {
  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <AdminSidebarNav user={user} />
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b bg-background/85 px-4 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <SidebarTrigger aria-label="Toggle admin sidebar" />
            <span className="text-sm font-medium text-muted-foreground">
              Administration Console
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="hidden sm:inline">{user.email}</span>
            <Badge variant="secondary">{user.role}</Badge>
          </div>
        </header>

        <div className="min-w-0 flex-1 overflow-x-hidden p-4 sm:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
