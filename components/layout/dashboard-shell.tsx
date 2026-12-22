"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeftRight,
  Bell,
  CheckCheck,
  Clock,
  Cloud,
  CreditCard,
  Database,
  FolderOpen,
  HardDrive,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Moon,
  Search,
  Settings,
  ShieldAlert,
  Star,
  Sun,
  User,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { type ReactNode, Suspense, useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { apiFetch } from "@/lib/api/client";
import { signOut } from "@/lib/auth/auth-client";
import { isAdminRole } from "@/lib/authorization/admin-rbac";
import { cn } from "@/lib/utils";
import { formatRelativeDate, getProviderLabel } from "@/lib/utils/format";
import type { UserRole } from "@/models/user-profile.model";

export interface ShellUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  role: UserRole;
  workspaceName: string;
  planCode: string;
}

interface ConnectionSummary {
  id: string;
  name: string;
  provider: string;
  status: string;
  providerConfig?: { preset?: string };
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  severity: "info" | "success" | "warning" | "error";
  read: boolean;
  actionUrl?: string;
  createdAt: string;
}

export interface InitialNotificationsData {
  notifications: NotificationItem[];
  unreadCount: number;
}

const WORKSPACE_NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/explorer", label: "All Files", icon: FolderOpen },
  { href: "/recent", label: "Recent", icon: Clock },
  { href: "/favorites", label: "Favorites", icon: Star },
];

const OPERATIONS_NAV = [
  { href: "/transfers", label: "Transfers", icon: ArrowLeftRight },
  { href: "/search", label: "Search", icon: Search },
];

const ACCOUNT_NAV = [
  { href: "/billing", label: "Billing & Plan", icon: CreditCard },
  { href: "/usage", label: "Usage & Quotas", icon: Activity },
  { href: "/dashboard/support", label: "Support", icon: LifeBuoy },
  { href: "/settings", label: "Settings", icon: Settings },
];

function DashboardSidebarNav({
  connections,
  user,
}: {
  connections: ConnectionSummary[];
  user: ShellUser;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { isMobile, setOpenMobile } = useSidebar();
  const activeConnectionId = searchParams.get("connectionId");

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
            href="/dashboard"
            onClick={handleNavigate}
            className="flex items-center gap-2 font-semibold tracking-tight"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Cloud className="size-4" />
            </span>
            <span className="group-data-[collapsible=icon]:hidden">DockMore</span>
          </Link>
          <Badge
            variant="outline"
            className="text-[10px] uppercase group-data-[collapsible=icon]:hidden"
          >
            {user.planCode}
          </Badge>
        </div>

        <div className="border-t px-4 py-2 group-data-[collapsible=icon]:hidden">
          <p className="truncate text-xs font-medium text-foreground">{user.workspaceName}</p>
          <p className="text-[11px] text-muted-foreground">Personal Workspace</p>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {WORKSPACE_NAV.map((item) => {
                const isActive =
                  pathname === item.href && (item.href !== "/explorer" || !activeConnectionId);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      isActive={isActive}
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

        <SidebarGroup>
          <SidebarGroupLabel>Storage</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={pathname === "/connections"}
                  tooltip="Connections"
                  render={<Link href="/connections" onClick={handleNavigate} />}
                >
                  <HardDrive />
                  <span>Connections</span>
                </SidebarMenuButton>
                {connections.length > 0 && (
                  <SidebarMenuBadge>{connections.length}</SidebarMenuBadge>
                )}
              </SidebarMenuItem>

              {connections.map((conn) => {
                const isSelected = pathname === "/explorer" && activeConnectionId === conn.id;
                const providerTitle = `${getProviderLabel(conn.provider, conn.providerConfig?.preset)} (${conn.status})`;
                return (
                  <SidebarMenuItem key={conn.id}>
                    <SidebarMenuButton
                      isActive={isSelected}
                      tooltip={conn.name}
                      render={
                        <Link
                          href={`/explorer?connectionId=${encodeURIComponent(conn.id)}`}
                          onClick={handleNavigate}
                        />
                      }
                    >
                      <Database />
                      <span className="min-w-0 flex-1 truncate">{conn.name}</span>
                      <span
                        className={cn(
                          "ml-auto size-2 shrink-0 rounded-full group-data-[collapsible=icon]:hidden",
                          conn.status === "active"
                            ? "bg-emerald-500"
                            : conn.status === "expired" ||
                                conn.status === "reauthorization_required"
                              ? "bg-amber-500"
                              : "bg-destructive",
                        )}
                        title={providerTitle}
                      />
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Operations</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {OPERATIONS_NAV.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    isActive={pathname === item.href}
                    tooltip={item.label}
                    render={<Link href={item.href} onClick={handleNavigate} />}
                  >
                    <item.icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator />

        <SidebarGroup>
          <SidebarGroupLabel>Account &amp; Billing</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {ACCOUNT_NAV.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    isActive={pathname === item.href}
                    tooltip={item.label}
                    render={<Link href={item.href} onClick={handleNavigate} />}
                  >
                    <item.icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}

              {isAdminRole(user.role) && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={pathname.startsWith("/admin")}
                    tooltip="Admin Console"
                    render={<Link href="/admin" onClick={handleNavigate} />}
                  >
                    <ShieldAlert />
                    <span>Admin Console</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </>
  );
}

export function DashboardShell({
  user,
  children,
  initialConnections,
  initialNotifications,
}: {
  user: ShellUser;
  children: ReactNode;
  initialConnections?: ConnectionSummary[];
  initialNotifications?: InitialNotificationsData;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setTheme, resolvedTheme } = useTheme();
  const [quickSearch, setQuickSearch] = useState("");

  const { data: connectionsData } = useQuery({
    queryKey: ["connections"],
    queryFn: () => apiFetch<{ connections: ConnectionSummary[] }>("/api/v1/connections"),
    initialData: initialConnections ? { connections: initialConnections } : undefined,
  });

  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () =>
      apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>("/api/v1/notifications"),
    initialData: initialNotifications,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/notifications/${id}/read`, { method: "PATCH" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => apiFetch("/api/v1/notifications/read-all", { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const connections = connectionsData?.connections ?? [];
  const notifications = notificationsQuery.data?.notifications ?? [];
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;

  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  async function handleSignOut() {
    try {
      await signOut();
      toast.success("Signed out");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Failed to sign out");
    }
  }

  function handleQuickSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = quickSearch.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <Suspense fallback={null}>
          <DashboardSidebarNav connections={connections} user={user} />
        </Suspense>
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur-md">
          <SidebarTrigger aria-label="Toggle navigation sidebar" />

          <form onSubmit={handleQuickSearchSubmit} className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              enterKeyHint="search"
              placeholder="Search indexed files across storage..."
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              className="pl-8"
              aria-label="Search indexed files"
            />
          </form>

          <div className="ml-auto flex items-center gap-1.5">
            {/* Notifications bell */}
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="relative"
                    aria-label="Notifications"
                  />
                }
              >
                <Bell className="size-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1 top-1 flex size-2 rounded-full bg-destructive" />
                )}
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0">
                <PopoverHeader className="flex flex-row items-center justify-between border-b px-3 py-2.5">
                  <PopoverTitle className="text-sm">Notifications</PopoverTitle>
                  {unreadCount > 0 && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => markAllReadMutation.mutate()}
                      disabled={markAllReadMutation.isPending}
                    >
                      <CheckCheck className="size-3.5" />
                      Mark all read
                    </Button>
                  )}
                </PopoverHeader>
                <ScrollArea className="max-h-72">
                  {notifications.length === 0 ? (
                    <p className="py-8 text-center text-xs text-muted-foreground">
                      No notifications yet.
                    </p>
                  ) : (
                    <div className="divide-y">
                      {notifications.map((n) => (
                        <Button
                          key={n.id}
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            if (!n.read) markReadMutation.mutate(n.id);
                            if (n.actionUrl) router.push(n.actionUrl);
                          }}
                          className={cn(
                            "h-auto w-full flex-col items-stretch justify-start gap-0.5 whitespace-normal rounded-none px-3 py-2.5 text-left font-normal",
                            !n.read && "bg-accent/30",
                          )}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-foreground">
                              {n.title}
                            </span>
                            <span
                              className="shrink-0 text-[10px] text-muted-foreground"
                              suppressHydrationWarning
                            >
                              {formatRelativeDate(n.createdAt)}
                            </span>
                          </div>
                          <p className="line-clamp-2 text-xs text-muted-foreground">{n.message}</p>
                        </Button>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </PopoverContent>
            </Popover>

            <Button
              variant="ghost"
              size="icon-sm"
              className="relative"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              aria-label="Toggle color theme"
            >
              <Sun className="size-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute size-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="sm" className="gap-2 pl-1.5 pr-2">
                    <Avatar size="sm">
                      {user.image ? <AvatarImage src={user.image} alt={user.name} /> : null}
                      <AvatarFallback>{initials || "U"}</AvatarFallback>
                    </Avatar>
                    <span className="hidden max-w-32 truncate text-sm font-medium sm:inline">
                      {user.name}
                    </span>
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium text-foreground">{user.name}</span>
                      <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                    </div>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/billing")}>
                  <CreditCard className="size-4" />
                  Billing &amp; Plan ({user.planCode.toUpperCase()})
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/usage")}>
                  <Activity className="size-4" />
                  Usage &amp; Quotas
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/settings")}>
                  <User className="size-4" />
                  Account &amp; Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={handleSignOut}>
                  <LogOut className="size-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <div className="min-w-0 flex-1 overflow-x-hidden p-4 sm:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
