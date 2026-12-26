"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Download,
  FileText,
  Folder,
  Info,
  Search as SearchIcon,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { formatBytes, formatRelativeDate, getProviderLabel } from "@/lib/utils/format";

interface SearchResultItem {
  id: string;
  connectionId: string;
  connectionName: string;
  provider: string;
  providerPreset?: string;
  providerFileId: string;
  name: string;
  isFolder: boolean;
  size?: number;
  modifiedAt?: string;
}

interface SearchResponse {
  items: SearchResultItem[];
  total: number;
  page: number;
  pageSize: number;
  source: "indexed_cache";
  freshness: {
    lastSyncedAt: string | null;
    indexedConnections: number;
    note: string;
  };
}

interface ConnectionOption {
  id: string;
  name: string;
  provider: string;
}

export function SearchView() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";

  const [inputQuery, setInputQuery] = useState(initialQuery);
  const [submittedQuery, setSubmittedQuery] = useState(initialQuery);
  const [provider, setProvider] = useState("all");
  const [connectionId, setConnectionId] = useState("all");
  const [fileType, setFileType] = useState("all");
  const [page, setPage] = useState(1);

  const connectionsQuery = useQuery({
    queryKey: ["connections"],
    queryFn: () => apiFetch<{ connections: ConnectionOption[] }>("/api/v1/connections"),
  });

  const searchQuery = useQuery({
    queryKey: ["search", submittedQuery, provider, connectionId, fileType, page],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (submittedQuery.trim()) qs.set("q", submittedQuery.trim());
      if (provider !== "all") qs.set("provider", provider);
      if (connectionId !== "all") qs.set("connectionId", connectionId);
      if (fileType !== "all") qs.set("type", fileType);
      qs.set("page", String(page));
      return apiFetch<SearchResponse>(`/api/v1/search?${qs.toString()}`);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmittedQuery(inputQuery);
    setPage(1);
  }

  const connections = connectionsQuery.data?.connections ?? [];
  const data = searchQuery.data;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Global Search</h1>
        <p className="text-sm text-muted-foreground">
          Search across indexed metadata from all your connected storage accounts.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-12"
      >
        <div className="relative md:col-span-5">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            enterKeyHint="search"
            placeholder="Search by file or folder name..."
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            className="pl-8"
          />
        </div>

        <div className="md:col-span-2">
          <Select
            value={fileType}
            onValueChange={(v) => {
              setFileType(String(v ?? "all"));
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="folder">Folders</SelectItem>
              <SelectItem value="image">Images</SelectItem>
              <SelectItem value="pdf">PDF</SelectItem>
              <SelectItem value="text">Text / Code</SelectItem>
              <SelectItem value="audio">Audio</SelectItem>
              <SelectItem value="video">Video</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="md:col-span-2">
          <Select
            value={provider}
            onValueChange={(v) => {
              setProvider(String(v ?? "all"));
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Provider" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All providers</SelectItem>
              <SelectItem value="s3">S3-Compatible</SelectItem>
              <SelectItem value="cloudflare_r2">Cloudflare R2 (OAuth)</SelectItem>
              <SelectItem value="google_drive">Google Drive</SelectItem>
              <SelectItem value="dropbox">Dropbox</SelectItem>
              <SelectItem value="onedrive">Microsoft OneDrive</SelectItem>
              <SelectItem value="box">Box</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="md:col-span-2">
          <Select
            value={connectionId}
            onValueChange={(v) => {
              setConnectionId(String(v ?? "all"));
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Connection" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All connections</SelectItem>
              {connections.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button type="submit" className="md:col-span-1">
          Search
        </Button>
      </form>

      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Info className="size-3.5 shrink-0" />
            {data.freshness.note}
          </span>
          <span>
            Last sync:{" "}
            {data.freshness.lastSyncedAt
              ? formatRelativeDate(data.freshness.lastSyncedAt)
              : "not yet"}
          </span>
        </div>
      )}

      {searchQuery.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : searchQuery.isError ? (
        <Card>
          <CardContent className="flex items-center justify-between py-6 text-sm text-destructive">
            <span className="flex items-center gap-2">
              <AlertTriangle className="size-4" />
              Search failed. Please try again.
            </span>
            <Button variant="outline" size="sm" onClick={() => searchQuery.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : !data || data.items.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <SearchIcon className="mx-auto mb-2 size-8 text-muted-foreground" />
            <p className="text-sm font-medium">No matching indexed files found</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Unindexed files may still exist in your cloud accounts. Run Sync Index on your
              connections to refresh DockMore&apos;s search index.
            </p>
          </CardContent>
        </Card>
      ) : (
        <section aria-label="Search results" className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Storage</TableHead>
                <TableHead>Provider</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Modified</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="max-w-xs">
                    <div className="flex items-center gap-2">
                      {item.isFolder ? (
                        <Folder className="size-4 shrink-0 text-amber-500" />
                      ) : (
                        <FileText className="size-4 shrink-0 text-muted-foreground" />
                      )}
                      <span className="truncate font-medium">{item.name}</span>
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
                    <Badge variant="outline" className="font-normal">
                      {getProviderLabel(item.provider, item.providerPreset)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {item.isFolder ? "—" : formatBytes(item.size)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatRelativeDate(item.modifiedAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    {item.isFolder ? (
                      <Button
                        variant="ghost"
                        size="xs"
                        render={
                          <Link
                            href={`/explorer?connectionId=${encodeURIComponent(item.connectionId)}&parentId=${encodeURIComponent(item.providerFileId)}`}
                          />
                        }
                      >
                        Open
                      </Button>
                    ) : (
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
