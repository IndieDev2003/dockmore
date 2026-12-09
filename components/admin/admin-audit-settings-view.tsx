"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, Settings } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SITE_CONFIG } from "@/config/site";
import { apiFetch } from "@/lib/api/client";
import { formatDateTime } from "@/lib/utils/format";

interface AdminAuditLogItem {
  id: string;
  userId: string;
  workspaceId: string | null;
  action: string;
  resourceType: string;
  resourceName: string | null;
  status: string;
  createdAt: string;
}

export function AdminAuditLogsView() {
  const query = useQuery({
    queryKey: ["admin-audit-logs"],
    queryFn: () => apiFetch<{ logs: AdminAuditLogItem[] }>("/api/v1/admin/audit-logs?limit=100"),
  });

  const logs = query.data?.logs ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Activity className="size-5 text-primary" />
          Platform Audit Logs
        </h1>
        <p className="text-sm text-muted-foreground">
          Immutable log of sensitive administrative, billing, editorial, and support operations.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Audit Events ({logs.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {query.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Resource</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Timestamp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs font-medium">{log.action}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {log.resourceType}
                      {log.resourceName ? ` · ${log.resourceName}` : ""}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{log.userId}</TableCell>
                    <TableCell>
                      <Badge variant={log.status === "success" ? "secondary" : "destructive"}>
                        {log.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(log.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function AdminSettingsView() {
  const complianceLinks = [
    { label: "About", href: "/about" },
    { label: "Contact", href: "/contact" },
    { label: "Pricing", href: "/pricing" },
    { label: "Terms", href: "/terms" },
    { label: "Privacy", href: "/privacy" },
    { label: "Refund Policy", href: "/refund-policy" },
    { label: "Cancellation Policy", href: "/cancellation-policy" },
    { label: "Digital Delivery", href: "/shipping-delivery" },
    { label: "Support", href: "/support" },
    { label: "FAQ", href: "/faq" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Settings className="size-5 text-primary" />
          System &amp; Compliance Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Operational identity, security posture, and payment gateway trust-page links.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Configured Merchant Identity</CardTitle>
            <CardDescription>
              Driven by environment variables (`NEXT_PUBLIC_BUSINESS_LEGAL_NAME`,
              `NEXT_PUBLIC_SUPPORT_EMAIL`).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>
              <strong>Legal Name:</strong> {SITE_CONFIG.legalName}
            </p>
            <p>
              <strong>Support Email:</strong> {SITE_CONFIG.supportEmail}
            </p>
            <p>
              <strong>Support Hours:</strong> {SITE_CONFIG.supportHours}
            </p>
            <p>
              <strong>Canonical Origin:</strong> {SITE_CONFIG.appUrl}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Trust &amp; Gateway Compliance Pages</CardTitle>
            <CardDescription>
              Verify business details on every public policy page before submitting for payment
              gateway onboarding.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {complianceLinks.map((item) => (
              <Button
                key={item.href}
                variant="outline"
                size="xs"
                render={<Link href={item.href} target="_blank" />}
              >
                {item.label}
              </Button>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
