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
  Menu,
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
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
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

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  severity: "info" | "success" | "warning" | "error";
  read: boolean;
  actionUrl?: string;
  createdAt: string;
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

function SidebarContent({
  onNavigate,
  connections,
  user,
}: {
  onNavigate?: () => void;
  connections: ConnectionSummary[];
  user: ShellUser;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeConnectionId = searchParams.get("connectionId");

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between gap-2 border-b px-4">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-2 font-semibold tracking-tight"
        >
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Cloud className="size-4" />
          </span>
          <span>DockMore</span>
        </Link>
        <Badge variant="outline" className="uppercase text-[10px]">
          {user.planCode}
        </Badge>
      </div>

      <div className="border-b px-4 py-2">
        <p className="truncate text-xs font-medium text-foreground">{user.workspaceName}</p>
        <p className="text-[11px] text-muted-foreground">Personal Workspace</p>
      </div>

      <ScrollArea className="flex-1 px-3 py-4">
        <div className="space-y-5">
          <div>
            <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Workspace
            </p>
            <nav className="space-y-0.5" aria-label="Workspace navigation">
              {WORKSPACE_NAV.map((item) => {
                const isActive =
                  pathname === item.href && (item.href !== "/explorer" || !activeConnectionId);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
                      isActive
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
          </div>

          <div>
            <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Storage
            </p>
            <nav className="space-y-0.5" aria-label="Storage navigation">
              <Link
                href="/connections"
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
                  pathname === "/connections"
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <HardDrive className="size-4 shrink-0" />
                <span>Connections</span>
                {connections.length > 0 && (
                  <Badge variant="secondary" className="ml-auto h-5 px-1.5 text-[10px]">
                    {connections.length}
                  </Badge>
                )}
              </Link>

              {connections.map((conn) => {
                const isSelected = pathname === "/explorer" && activeConnectionId === conn.id;
                return (
                  <Link
                    key={conn.id}
                    href={`/explorer?connectionId=${encodeURIComponent(conn.id)}`}
                    onClick={onNavigate}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors",
                      isSelected
                        ? "bg-accent font-medium text-accent-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Database className="size-3.5 shrink-0" />
                    <span className="truncate">{conn.name}</span>
                    <span
                      className={cn(
                        "ml-auto size-2 shrink-0 rounded-full",
                        conn.status === "active"
                          ? "bg-emerald-500"
                          : conn.status === "expired" || conn.status === "reauthorization_required"
                            ? "bg-amber-500"
                            : "bg-destructive",
                      )}
                      title={`${getProviderLabel(conn.provider, conn.providerConfig?.preset)} (${conn.status})`}
                    />
                  </Link>
                );
              })}
            </nav>
          </div>

          <div>
            <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Operations
            </p>
            <nav className="space-y-0.5" aria-label="Operations navigation">
              {OPERATIONS_NAV.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
                      isActive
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
          </div>

          <Separator />

          <div>
            <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Account &amp; Billing
            </p>
            <nav className="space-y-0.5" aria-label="Account navigation">
              {ACCOUNT_NAV.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <item.icon className="size-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}

              {isAdminRole(user.role) && (
                <Link
                  href="/admin"
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
                    pathname.startsWith("/admin")
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <ShieldAlert className="size-4 shrink-0" />
                  <span>Admin Console</span>
                </Link>
              )}
            </nav>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}

export function DashboardShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setTheme, resolvedTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState("");

  const { data: connectionsData } = useQuery({
    queryKey: ["connections"],
    queryFn: () => apiFetch<{ connections: ConnectionSummary[] }>("/api/v1/connections"),
  });

  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () =>
      apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>("/api/v1/notifications"),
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
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 border-r bg-sidebar text-sidebar-foreground md:block">
        <div className="sticky top-0 h-screen">
          <Suspense fallback={null}>
            <SidebarContent connections={connections} user={user} />
          </Suspense>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur-md">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="md:hidden"
                  aria-label="Open menu"
                />
              }
            >
              <Menu className="size-4" />
            </SheetTrigger>
            <SheetContent side="left" className="w-64 p-0">
              <SheetHeader className="sr-only">
                <SheetTitle>Navigation</SheetTitle>
              </SheetHeader>
              <Suspense fallback={null}>
                <SidebarContent
                  connections={connections}
                  user={user}
                  onNavigate={() => setMobileOpen(false)}
                />
              </Suspense>
            </SheetContent>
          </Sheet>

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
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.read) markReadMutation.mutate(n.id);
                            if (n.actionUrl) router.push(n.actionUrl);
                          }}
                          className={cn(
                            "flex w-full flex-col gap-0.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/60",
                            !n.read && "bg-accent/30",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-foreground">
                              {n.title}
                            </span>
                            <span className="shrink-0 text-[10px] text-muted-foreground">
                              {formatRelativeDate(n.createdAt)}
                            </span>
                          </div>
                          <p className="line-clamp-2 text-xs text-muted-foreground">{n.message}</p>
                        </button>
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

        <main className="min-w-0 flex-1 overflow-x-hidden p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
