"use client";

import { useQuery } from "@tanstack/react-query";
import { Clock, Download, FileText, Folder } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiFetch } from "@/lib/api/client";
import { formatBytes, formatRelativeDate } from "@/lib/utils/format";

interface RecentItem {
  id: string;
  connectionId: string;
  connectionName: string;
  provider: string;
  providerFileId: string;
  name: string;
  isFolder: boolean;
  size?: number;
  action: string;
  accessedAt: string;
}

export function RecentView() {
  const { data, isLoading } = useQuery({
    queryKey: ["recent-files"],
    queryFn: () => apiFetch<{ items: RecentItem[] }>("/api/v1/recent"),
  });

  const items = data?.items ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Recent Files</h1>
        <p className="text-sm text-muted-foreground">
          Files you recently previewed, downloaded, uploaded, or renamed across your connections.
        </p>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : items.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-14 text-center">
            <Clock className="mx-auto mb-2 size-8 text-muted-foreground" />
            <p className="text-sm font-medium">No recent files yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Preview, download, or upload files in the Explorer to see them listed here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <section aria-label="Recent files" className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Storage</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Accessed</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {item.isFolder ? (
                        <Folder className="size-4 text-amber-500" />
                      ) : (
                        <FileText className="size-4 text-muted-foreground" />
                      )}
                      <span className="font-medium">{item.name}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/explorer?connectionId=${encodeURIComponent(item.connectionId)}`}
                      className="text-sm hover:underline"
                    >
                      {item.connectionName}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="capitalize">
                      {item.action}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {item.isFolder ? "—" : formatBytes(item.size)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatRelativeDate(item.accessedAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    {!item.isFolder && (
                      <Button
                        variant="ghost"
                        size="xs"
                        render={
                          <a
                            href={`/api/v1/files/${encodeURIComponent(item.providerFileId)}/download?connectionId=${encodeURIComponent(item.connectionId)}`}
                            download
                          />
                        }
                      >
                        <Download className="size-3.5" />
                        Download
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
    </div>
  );
}
