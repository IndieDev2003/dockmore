"use client";

import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronRight,
  Download,
  Eye,
  Folder,
  FolderPlus,
  HardDrive,
  Info,
  LayoutGrid,
  List,
  Loader2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, Fragment, useRef, useState } from "react";
import { toast } from "sonner";
import {
  FilePreviewDialog,
  type PreviewTargetFile,
} from "@/components/explorer/file-preview-dialog";
import { FileThumbnail } from "@/components/explorer/file-thumbnail";
import { FormFieldError } from "@/components/forms/field-error";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
import { cn } from "@/lib/utils";
import {
  formatBytes,
  formatDateTime,
  formatRelativeDate,
  getProviderLabel,
} from "@/lib/utils/format";
import { computeR2RemainingStorage } from "@/lib/utils/r2-storage";

interface ConnectionOption {
  id: string;
  name: string;
  provider: string;
  status: string;
  capabilities: Record<string, boolean>;
  providerConfig?: { preset?: string; bucket?: string; storageBudgetBytes?: number };
}

interface ConnectionQuotaResponse {
  connectionId: string;
  provider: string;
  bucket: string | null;
  accountId: string | null;
  storageBudgetBytes: number | null;
  quota: {
    available: boolean;
    usedBytes?: number;
    totalBytes?: number;
    freeBytes?: number;
  };
}

const R2_BUDGET_PRESETS_GB = [10, 50, 100, 500, 1024] as const;

interface ExplorerFile {
  id: string;
  connectionId: string;
  connectionName: string;
  provider: string;
  providerPreset?: string;
  providerFileId: string;
  parentId?: string;
  name: string;
  mimeType?: string;
  size?: number;
  isFolder: boolean;
  createdAt?: string;
  modifiedAt?: string;
  webUrl?: string;
  thumbnailUrl?: string;
  etag?: string;
  checksum?: string;
  isFavorite: boolean;
  cachedAt?: string;
}

interface FilesApiResponse {
  items: ExplorerFile[];
  total?: number;
  page?: number;
  pageSize?: number;
  nextPageToken?: string;
  source: "live" | "indexed_cache";
  lastCachedAt?: string;
  connection?: {
    id: string;
    name: string;
    provider: string;
    capabilities: Record<string, boolean>;
  };
}

interface BreadcrumbEntry {
  id?: string;
  label: string;
}

export function ExplorerView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const activeConnectionId = searchParams.get("connectionId") ?? "";
  const activeParentId = searchParams.get("parentId") ?? "";

  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [providerFilter, setProviderFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"name" | "modifiedAt" | "size">("modifiedAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbEntry[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Modals & sheets
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);

  const [renameTarget, setRenameTarget] = useState<ExplorerFile | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ExplorerFile | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const [previewFile, setPreviewFile] = useState<PreviewTargetFile | null>(null);
  const [detailsFile, setDetailsFile] = useState<ExplorerFile | null>(null);

  const [transferTarget, setTransferTarget] = useState<ExplorerFile | null>(null);
  const [transferOperation, setTransferOperation] = useState<"copy" | "move">("copy");

  const [budgetDialogOpen, setBudgetDialogOpen] = useState(false);
  const [budgetInputGb, setBudgetInputGb] = useState("10");

  // Upload state
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const connectionsQuery = useQuery({
    queryKey: ["connections"],
    queryFn: () => apiFetch<{ connections: ConnectionOption[] }>("/api/v1/connections"),
  });

  const connections = connectionsQuery.data?.connections ?? [];
  const activeConnection = connections.find((c) => c.id === activeConnectionId);

  const quotaQuery = useQuery({
    queryKey: ["connection-quota", activeConnectionId],
    enabled: Boolean(activeConnectionId && activeConnection),
    queryFn: () =>
      apiFetch<ConnectionQuotaResponse>(
        `/api/v1/connections/${encodeURIComponent(activeConnectionId)}/quota`,
      ),
  });

  const updateBudgetMutation = useMutation({
    mutationFn: (storageBudgetBytes: number | null) =>
      apiFetch(`/api/v1/connections/${encodeURIComponent(activeConnectionId)}`, {
        method: "PATCH",
        body: JSON.stringify({ storageBudgetBytes }),
      }),
    onSuccess: (_res, storageBudgetBytes) => {
      toast.success(
        storageBudgetBytes === null
          ? "Reset to Cloudflare R2 10 GB/mo Free Tier tracker"
          : `Saved storage budget (${formatBytes(storageBudgetBytes)})`,
      );
      setBudgetDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["connection-quota", activeConnectionId] });
      void queryClient.invalidateQueries({ queryKey: ["connections"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update storage budget");
    },
  });

  const filesQuery = useQuery({
    queryKey: [
      "explorer-files",
      activeConnectionId,
      activeParentId,
      providerFilter,
      sortBy,
      sortDir,
      page,
    ],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (activeConnectionId) {
        qs.set("connectionId", activeConnectionId);
        if (activeParentId) qs.set("parentId", activeParentId);
      } else {
        if (providerFilter !== "all") qs.set("provider", providerFilter);
        qs.set("sortBy", sortBy);
        qs.set("sortDir", sortDir);
        qs.set("page", String(page));
      }
      return apiFetch<FilesApiResponse>(`/api/v1/files?${qs.toString()}`);
    },
  });

  const rawItems = filesQuery.data?.items ?? [];
  // Client-side sort for live connection views
  const items = activeConnectionId
    ? [...rawItems].sort((a, b) => {
        if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
        const factor = sortDir === "asc" ? 1 : -1;
        if (sortBy === "name") return a.name.localeCompare(b.name) * factor;
        if (sortBy === "size") return ((a.size ?? 0) - (b.size ?? 0)) * factor;
        return (
          ((a.modifiedAt ? Date.parse(a.modifiedAt) : 0) -
            (b.modifiedAt ? Date.parse(b.modifiedAt) : 0)) *
          factor
        );
      })
    : rawItems;

  const createFolderMutation = useMutation({
    mutationFn: (name: string) =>
      apiFetch("/api/v1/folders", {
        method: "POST",
        body: JSON.stringify({
          connectionId: activeConnectionId,
          parentId: activeParentId || undefined,
          name,
        }),
      }),
    onSuccess: (_res, name) => {
      toast.success(`Folder "${name}" created`);
      setFolderDialogOpen(false);
      folderForm.reset();
      void queryClient.invalidateQueries({ queryKey: ["explorer-files"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create folder"),
  });

  const folderForm = useForm({
    defaultValues: { name: "" },
    onSubmit: async ({ value }) => {
      const cleaned = value.name.trim();
      if (!cleaned) return;
      await createFolderMutation.mutateAsync(cleaned);
    },
  });

  const renameMutation = useMutation({
    mutationFn: ({ file, name }: { file: ExplorerFile; name: string }) =>
      apiFetch(`/api/v1/files/${encodeURIComponent(file.providerFileId)}`, {
        method: "PATCH",
        body: JSON.stringify({ connectionId: file.connectionId, name }),
      }),
    onSuccess: () => {
      toast.success("Item renamed");
      setRenameTarget(null);
      renameForm.reset();
      void queryClient.invalidateQueries({ queryKey: ["explorer-files"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Rename failed"),
  });

  const renameForm = useForm({
    defaultValues: { name: "" },
    onSubmit: async ({ value }) => {
      const cleaned = value.name.trim();
      if (!renameTarget || !cleaned) return;
      await renameMutation.mutateAsync({ file: renameTarget, name: cleaned });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (file: ExplorerFile) =>
      apiFetch(
        `/api/v1/files/${encodeURIComponent(file.providerFileId)}?connectionId=${encodeURIComponent(file.connectionId)}`,
        { method: "DELETE" },
      ),
    onSuccess: () => {
      toast.success("Deleted from cloud storage");
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["explorer-files"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Delete failed"),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (targets: Array<{ connectionId: string; providerFileId: string }>) =>
      apiFetch<{ succeeded: number; failed: number }>("/api/v1/files/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ items: targets }),
      }),
    onSuccess: (report) => {
      if (report.failed > 0) {
        toast.warning(`Deleted ${report.succeeded} items; ${report.failed} failed.`);
      } else {
        toast.success(`Deleted ${report.succeeded} items`);
      }
      setSelectedIds(new Set());
      setBulkDeleteOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["explorer-files"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Bulk delete failed"),
  });

  const favoriteMutation = useMutation({
    mutationFn: (file: ExplorerFile) =>
      apiFetch<{ isFavorite: boolean }>("/api/v1/favorites", {
        method: "POST",
        body: JSON.stringify({
          connectionId: file.connectionId,
          providerFileId: file.providerFileId,
          name: file.name,
          isFolder: file.isFolder,
          mimeType: file.mimeType,
          size: file.size,
          parentId: file.parentId,
        }),
      }),
    onSuccess: (res) => {
      toast.success(res.isFavorite ? "Added to favorites" : "Removed from favorites");
      void queryClient.invalidateQueries({ queryKey: ["explorer-files"] });
      void queryClient.invalidateQueries({ queryKey: ["favorites"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Favorite update failed"),
  });

  const transferMutation = useMutation({
    mutationFn: (values: {
      destinationConnectionId: string;
      destinationName: string;
      destinationParentId: string;
    }) => {
      if (!transferTarget) throw new Error("No file selected");
      return apiFetch<{ transfer: { id: string }; enqueued: boolean }>("/api/v1/transfers", {
        method: "POST",
        body: JSON.stringify({
          sourceConnectionId: transferTarget.connectionId,
          destinationConnectionId: values.destinationConnectionId,
          sourceFileId: transferTarget.providerFileId,
          destinationParentId: values.destinationParentId.trim() || undefined,
          destinationName: values.destinationName.trim() || undefined,
          operation: transferOperation,
          idempotencyKey: `ui-${transferTarget.connectionId}-${transferTarget.providerFileId}-${Date.now()}`,
        }),
      });
    },
    onSuccess: (res) => {
      toast.success(
        res.enqueued
          ? `Transfer queued (${transferOperation}). Track progress in Transfers.`
          : `Transfer saved (${transferOperation}). Start the background worker to execute queued jobs.`,
      );
      setTransferTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["transfers"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Transfer request failed"),
  });

  const transferForm = useForm({
    defaultValues: {
      destinationConnectionId: "",
      destinationName: "",
      destinationParentId: "",
    },
    onSubmit: async ({ value }) => {
      if (!value.destinationConnectionId) return;
      await transferMutation.mutateAsync(value);
    },
  });

  function navigateToConnection(
    connId: string,
    parentId?: string,
    nextBreadcrumbs?: BreadcrumbEntry[],
  ) {
    setSelectedIds(new Set());
    setPage(1);
    setBreadcrumbs(nextBreadcrumbs ?? []);
    const qs = new URLSearchParams();
    if (connId) qs.set("connectionId", connId);
    if (parentId) qs.set("parentId", parentId);
    router.push(qs.toString() ? `/explorer?${qs.toString()}` : "/explorer");
  }

  function openFolder(file: ExplorerFile) {
    if (!file.isFolder) return;
    const nextCrumbs =
      activeConnectionId === file.connectionId
        ? [...breadcrumbs, { id: file.providerFileId, label: file.name }]
        : [{ id: file.providerFileId, label: file.name }];
    navigateToConnection(file.connectionId, file.providerFileId, nextCrumbs);
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === items.length && items.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((item) => item.id)));
    }
  }

  async function handleFileUpload(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || !activeConnectionId) return;
    const file = fileList[0];
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setUploadingName(file.name);
    setUploadProgress(5);

    try {
      const init = await apiFetch<{
        uploadSessionId: string;
        strategy: "presigned" | "multipart" | "server";
        uploadUrl?: string;
        partSizeBytes?: number;
        totalParts?: number;
      }>("/api/v1/uploads/init", {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({
          connectionId: activeConnectionId,
          parentId: activeParentId || undefined,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          size: file.size,
        }),
      });

      if (init.strategy === "presigned" && init.uploadUrl) {
        setUploadProgress(35);
        const putRes = await fetch(init.uploadUrl, {
          method: "PUT",
          body: file,
          signal: controller.signal,
          headers: { "Content-Type": file.type || "application/octet-stream" },
        });
        if (!putRes.ok) {
          throw new Error("Direct cloud upload failed (check bucket CORS configuration)");
        }
        setUploadProgress(85);
        await apiFetch("/api/v1/uploads/complete", {
          method: "POST",
          signal: controller.signal,
          body: JSON.stringify({ uploadSessionId: init.uploadSessionId }),
        });
      } else if (init.strategy === "multipart" && init.partSizeBytes && init.totalParts) {
        const completedParts: Array<{ partNumber: number; etag: string }> = [];
        for (let partNumber = 1; partNumber <= init.totalParts; partNumber += 1) {
          const start = (partNumber - 1) * init.partSizeBytes;
          const end = Math.min(start + init.partSizeBytes, file.size);
          const blob = file.slice(start, end);
          const { url } = await apiFetch<{ url: string }>(
            `/api/v1/uploads/${init.uploadSessionId}/part`,
            {
              method: "POST",
              signal: controller.signal,
              body: JSON.stringify({ partNumber }),
            },
          );
          const partRes = await fetch(url, {
            method: "PUT",
            body: blob,
            signal: controller.signal,
          });
          if (!partRes.ok) {
            await apiFetch(`/api/v1/uploads/${init.uploadSessionId}/abort`, {
              method: "POST",
            }).catch(() => undefined);
            throw new Error(`Multipart upload failed on part ${partNumber}`);
          }
          const etag = partRes.headers.get("etag") ?? "";
          completedParts.push({ partNumber, etag });
          setUploadProgress(Math.round((partNumber / init.totalParts) * 90));
        }

        await apiFetch("/api/v1/uploads/complete", {
          method: "POST",
          signal: controller.signal,
          body: JSON.stringify({
            uploadSessionId: init.uploadSessionId,
            parts: completedParts,
          }),
        });
      } else {
        // Server-streamed upload (e.g., Google Drive where OAuth tokens remain server-side)
        const formData = new FormData();
        formData.append("file", file);
        formData.append("connectionId", activeConnectionId);
        if (activeParentId) formData.append("parentId", activeParentId);
        setUploadProgress(45);
        await apiFetch("/api/v1/files/upload", {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });
      }

      setUploadProgress(100);
      toast.success(`Uploaded "${file.name}"`);
      setUploadDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["explorer-files"] });
    } catch (error) {
      if ((error as { name?: string })?.name === "AbortError") {
        toast.info("Upload cancelled");
      } else {
        toast.error(error instanceof Error ? error.message : "Upload failed");
      }
    } finally {
      uploadAbortRef.current = null;
      setUploadProgress(null);
      setUploadingName(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function openTransferDialog(file: ExplorerFile, op: "copy" | "move") {
    setTransferTarget(file);
    setTransferOperation(op);
    const otherConn = connections.find((c) => c.id !== file.connectionId) ?? connections[0];
    transferForm.reset({
      destinationConnectionId: otherConn?.id ?? file.connectionId,
      destinationParentId: "",
      destinationName: file.name,
    });
  }

  const selectedItemsList = items.filter((item) => selectedIds.has(item.id));

  return (
    <div className="space-y-4">
      {/* Header + Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {activeConnection ? activeConnection.name : "All Files"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {activeConnection
              ? `Live browsing · ${getProviderLabel(activeConnection.provider, activeConnection.providerConfig?.preset)}`
              : "Unified metadata index across your connected storage accounts (files remain in their native providers)."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeConnectionId && (
            <>
              <Button size="sm" onClick={() => setUploadDialogOpen(true)}>
                <Upload className="size-4" />
                Upload
              </Button>
              {activeConnection?.capabilities?.supportsFolders !== false && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    folderForm.reset({ name: "" });
                    setFolderDialogOpen(true);
                  }}
                >
                  <FolderPlus className="size-4" />
                  New Folder
                </Button>
              )}
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => filesQuery.refetch()}
            disabled={filesQuery.isFetching}
          >
            <RefreshCw className={`size-4 ${filesQuery.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Scope bar & breadcrumbs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={activeConnectionId || "__all__"}
            onValueChange={(value) => {
              const nextId = !value || value === "__all__" ? "" : String(value);
              navigateToConnection(nextId);
            }}
          >
            <SelectTrigger size="sm" className="w-48">
              <SelectValue placeholder="All Files" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All Files (Indexed)</SelectItem>
              {connections.map((conn) => (
                <SelectItem key={conn.id} value={conn.id}>
                  {conn.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {activeConnection && (
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbLink
                    render={
                      <button
                        type="button"
                        onClick={() => navigateToConnection(activeConnection.id, undefined, [])}
                      />
                    }
                  >
                    Root
                  </BreadcrumbLink>
                </BreadcrumbItem>
                {breadcrumbs.map((crumb, idx) => (
                  <Fragment key={crumb.id ?? crumb.label}>
                    <BreadcrumbSeparator>
                      <ChevronRight className="size-3.5" />
                    </BreadcrumbSeparator>
                    <BreadcrumbItem>
                      {idx === breadcrumbs.length - 1 ? (
                        <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                      ) : (
                        <BreadcrumbLink
                          render={
                            <button
                              type="button"
                              onClick={() =>
                                navigateToConnection(
                                  activeConnection.id,
                                  crumb.id,
                                  breadcrumbs.slice(0, idx + 1),
                                )
                              }
                            />
                          }
                        >
                          {crumb.label}
                        </BreadcrumbLink>
                      )}
                    </BreadcrumbItem>
                  </Fragment>
                ))}
              </BreadcrumbList>
            </Breadcrumb>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!activeConnectionId && (
            <Select
              value={providerFilter}
              onValueChange={(v) => {
                setProviderFilter(String(v ?? "all"));
                setPage(1);
              }}
            >
              <SelectTrigger size="sm" className="w-36">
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
          )}

          <Select
            value={`${sortBy}:${sortDir}`}
            onValueChange={(v) => {
              const [field, dir] = String(v ?? "modifiedAt:desc").split(":");
              setSortBy(field as "name" | "modifiedAt" | "size");
              setSortDir(dir as "asc" | "desc");
            }}
          >
            <SelectTrigger size="sm" className="w-40">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="modifiedAt:desc">Newest first</SelectItem>
              <SelectItem value="modifiedAt:asc">Oldest first</SelectItem>
              <SelectItem value="name:asc">Name (A-Z)</SelectItem>
              <SelectItem value="name:desc">Name (Z-A)</SelectItem>
              <SelectItem value="size:desc">Largest first</SelectItem>
              <SelectItem value="size:asc">Smallest first</SelectItem>
            </SelectContent>
          </Select>

          <div className="flex items-center rounded-lg border p-0.5">
            <Button
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="icon-xs"
              onClick={() => setViewMode("list")}
              aria-label="List view"
            >
              <List className="size-3.5" />
            </Button>
            <Button
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="icon-xs"
              onClick={() => setViewMode("grid")}
              aria-label="Grid view"
            >
              <LayoutGrid className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Live storage quota / remaining bar */}
      {activeConnection &&
        quotaQuery.data?.quota.available &&
        quotaQuery.data.quota.usedBytes !== undefined &&
        (() => {
          const usedBytes = quotaQuery.data.quota.usedBytes;
          if (activeConnection.provider === "cloudflare_r2") {
            const allowance = computeR2RemainingStorage({
              usedBytes,
              customBudgetBytes: quotaQuery.data.storageBudgetBytes,
            });
            return (
              <div className="space-y-2 rounded-lg border bg-card px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <HardDrive className="size-3.5 text-muted-foreground" />
                    <span className="font-medium">
                      {allowance.mode === "custom_budget"
                        ? "Custom Bucket Budget"
                        : "Cloudflare R2 Free Tier (10 GB/mo)"}
                    </span>
                    <span className="text-muted-foreground">
                      {formatBytes(allowance.usedBytes)} / {formatBytes(allowance.limitBytes)}
                    </span>
                    <span className="font-semibold text-foreground">
                      {allowance.overLimitBytes > 0
                        ? `${formatBytes(allowance.overLimitBytes)} over limit`
                        : `${formatBytes(allowance.remainingBytes)} remaining`}
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      const currentGb = quotaQuery.data?.storageBudgetBytes
                        ? Math.round((quotaQuery.data.storageBudgetBytes / 1024 ** 3) * 100) / 100
                        : 10;
                      setBudgetInputGb(String(currentGb));
                      setBudgetDialogOpen(true);
                    }}
                  >
                    {allowance.mode === "custom_budget" ? "Edit Budget" : "Set Budget"}
                  </Button>
                </div>
                <Progress value={allowance.percent} className="h-1.5" />
                <p className="text-[11px] text-muted-foreground">
                  {allowance.mode === "custom_budget"
                    ? "Soft budget set in DockMore · R2 has no hard cap (pay-as-you-go)."
                    : "Cloudflare R2 includes 10 GB/mo free account-wide · pay-as-you-go beyond."}
                </p>
              </div>
            );
          }

          const totalBytes = quotaQuery.data.quota.totalBytes;
          if (totalBytes && totalBytes > 0) {
            const remaining = Math.max(0, totalBytes - usedBytes);
            const pct = Math.min(100, Math.round((usedBytes / totalBytes) * 100));
            return (
              <div className="space-y-1.5 rounded-lg border bg-card px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 font-medium">
                    <HardDrive className="size-3.5 text-muted-foreground" />
                    Storage Usage
                  </span>
                  <span>
                    {formatBytes(usedBytes)} / {formatBytes(totalBytes)} ·{" "}
                    <strong className="font-semibold">{formatBytes(remaining)} remaining</strong>
                  </span>
                </div>
                <Progress value={pct} className="h-1.5" />
              </div>
            );
          }

          return null;
        })()}

      {/* Bulk selection bar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between rounded-lg border bg-accent/50 px-3 py-2 text-sm">
          <span className="font-medium">{selectedIds.size} selected</span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="xs" onClick={() => setSelectedIds(new Set())}>
              Clear selection
            </Button>
            <Button variant="destructive" size="xs" onClick={() => setBulkDeleteOpen(true)}>
              <Trash2 className="size-3.5" />
              Delete selected
            </Button>
          </div>
        </div>
      )}

      {/* Freshness notice in All Files mode */}
      {!activeConnectionId && filesQuery.data?.source === "indexed_cache" && (
        <p className="text-xs text-muted-foreground">
          Showing indexed metadata cache
          {filesQuery.data.lastCachedAt
            ? ` · Last updated ${formatRelativeDate(filesQuery.data.lastCachedAt)}`
            : ""}
          . Select a connection above to browse live or upload files.
        </p>
      )}

      {/* Main Content */}
      {filesQuery.isLoading ? (
        <div className="space-y-2">
          {["r1", "r2", "r3", "r4", "r5", "r6"].map((key) => (
            <Skeleton key={key} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : filesQuery.isError ? (
        <Card>
          <CardContent className="flex items-center justify-between py-8">
            <div className="flex items-center gap-2 text-sm text-destructive">
              <AlertTriangle className="size-4" />
              {filesQuery.error instanceof Error
                ? filesQuery.error.message
                : "Failed to load files."}
            </div>
            <Button variant="outline" size="sm" onClick={() => filesQuery.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : connections.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center py-14 text-center">
            <HardDrive className="mb-3 size-9 text-muted-foreground" />
            <p className="text-sm font-medium">No storage providers connected</p>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              Add Cloudflare R2, Amazon S3, Custom S3, or Google Drive to browse and manage files.
            </p>
            <Button size="sm" className="mt-4" render={<Link href="/connections" />}>
              Connect Storage
            </Button>
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center py-14 text-center">
            <Folder className="mb-3 size-9 text-muted-foreground" />
            <p className="text-sm font-medium">
              {activeConnectionId ? "This folder is empty" : "No indexed files yet"}
            </p>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              {activeConnectionId
                ? "Upload a file or create a folder to get started."
                : "Browse a connection or click Sync Index on the Connections page to populate All Files."}
            </p>
          </CardContent>
        </Card>
      ) : viewMode === "list" ? (
        <section aria-label="Files table" className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={selectedIds.size === items.length && items.length > 0}
                    onCheckedChange={toggleSelectAll}
                    aria-label="Select all files"
                  />
                </TableHead>
                <TableHead>Name</TableHead>
                {!activeConnectionId && <TableHead>Storage</TableHead>}
                <TableHead>Size</TableHead>
                <TableHead>Modified</TableHead>
                <TableHead className="w-24 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((file) => (
                <TableRow key={file.id}>
                  <TableCell>
                    <Checkbox
                      checked={selectedIds.has(file.id)}
                      onCheckedChange={() => toggleSelect(file.id)}
                      aria-label={`Select ${file.name}`}
                    />
                  </TableCell>
                  <TableCell className="max-w-xs sm:max-w-md">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => (file.isFolder ? openFolder(file) : setPreviewFile(file))}
                        aria-label={file.isFolder ? `Open ${file.name}` : `Preview ${file.name}`}
                        className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <FileThumbnail file={file} variant="list" />
                      </button>
                      {file.isFolder ? (
                        <Button
                          type="button"
                          variant="link"
                          onClick={() => openFolder(file)}
                          className="h-auto max-w-full justify-start p-0 font-medium text-foreground"
                        >
                          <span className="truncate">{file.name}</span>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="link"
                          onClick={() => setPreviewFile(file)}
                          className="h-auto max-w-full justify-start p-0 font-medium text-foreground"
                        >
                          <span className="truncate">{file.name}</span>
                        </Button>
                      )}
                    </div>
                  </TableCell>
                  {!activeConnectionId && (
                    <TableCell>
                      <Badge variant="outline" className="font-normal">
                        {file.connectionName}
                      </Badge>
                    </TableCell>
                  )}
                  <TableCell className="text-muted-foreground">
                    {file.isFolder ? "—" : formatBytes(file.size)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatRelativeDate(file.modifiedAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => favoriteMutation.mutate(file)}
                        aria-label={file.isFavorite ? "Remove favorite" : "Add favorite"}
                      >
                        <Star
                          className={cn(
                            "size-3.5",
                            file.isFavorite
                              ? "fill-amber-400 text-amber-500"
                              : "text-muted-foreground",
                          )}
                        />
                      </Button>

                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              aria-label={`Actions for ${file.name}`}
                            />
                          }
                        >
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          {file.isFolder ? (
                            <DropdownMenuItem onClick={() => openFolder(file)}>
                              <Folder className="size-4" />
                              Open folder
                            </DropdownMenuItem>
                          ) : (
                            <>
                              <DropdownMenuItem onClick={() => setPreviewFile(file)}>
                                <Eye className="size-4" />
                                Preview
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => {
                                  window.open(
                                    `/api/v1/files/${encodeURIComponent(file.providerFileId)}/download?connectionId=${encodeURIComponent(file.connectionId)}`,
                                    "_blank",
                                  );
                                }}
                              >
                                <Download className="size-4" />
                                Download
                              </DropdownMenuItem>
                            </>
                          )}
                          <DropdownMenuItem onClick={() => setDetailsFile(file)}>
                            <Info className="size-4" />
                            Details
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              setRenameTarget(file);
                              renameForm.reset({ name: file.name });
                            }}
                          >
                            <Pencil className="size-4" />
                            Rename
                          </DropdownMenuItem>
                          {!file.isFolder && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => openTransferDialog(file, "copy")}>
                                <ArrowLeftRight className="size-4" />
                                Copy to storage...
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => openTransferDialog(file, "move")}>
                                <ArrowLeftRight className="size-4" />
                                Move to storage...
                              </DropdownMenuItem>
                            </>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setDeleteTarget(file)}
                          >
                            <Trash2 className="size-4" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {items.map((file) => (
            <Card
              key={file.id}
              className="group overflow-hidden transition-colors hover:border-foreground/30"
            >
              <CardContent className="space-y-2.5 p-2.5">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => (file.isFolder ? openFolder(file) : setPreviewFile(file))}
                    aria-label={file.isFolder ? `Open ${file.name}` : `Preview ${file.name}`}
                    className="block w-full rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <FileThumbnail file={file} variant="grid" />
                  </button>

                  <div className="absolute top-2 left-2 rounded bg-background/85 p-1 shadow-xs backdrop-blur-xs">
                    <Checkbox
                      checked={selectedIds.has(file.id)}
                      onCheckedChange={() => toggleSelect(file.id)}
                      aria-label={`Select ${file.name}`}
                      className="block"
                    />
                  </div>

                  <div className="absolute top-2 right-2 flex items-center gap-0.5 rounded bg-background/85 p-0.5 shadow-xs backdrop-blur-xs">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => favoriteMutation.mutate(file)}
                      aria-label="Toggle favorite"
                    >
                      <Star
                        className={cn(
                          "size-3.5",
                          file.isFavorite
                            ? "fill-amber-400 text-amber-500"
                            : "text-muted-foreground",
                        )}
                      />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setDetailsFile(file)}
                      aria-label="File details"
                    >
                      <Info className="size-3.5" />
                    </Button>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="link"
                  onClick={() => (file.isFolder ? openFolder(file) : setPreviewFile(file))}
                  className="block h-auto w-full justify-start p-0 text-left text-sm font-medium text-foreground"
                >
                  <span className="block truncate">{file.name}</span>
                </Button>

                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="truncate">{file.connectionName}</span>
                  <span>{file.isFolder ? "Folder" : formatBytes(file.size)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Pagination for All Files */}
      {!activeConnectionId && (filesQuery.data?.total ?? 0) > (filesQuery.data?.pageSize ?? 50) && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {page} · {(filesQuery.data?.total ?? 0).toLocaleString()} indexed items
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="xs"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="xs"
              disabled={page * (filesQuery.data?.pageSize ?? 50) >= (filesQuery.data?.total ?? 0)}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Upload Dialog */}
      <Dialog
        open={uploadDialogOpen}
        onOpenChange={(open) => {
          if (!open && uploadAbortRef.current) {
            uploadAbortRef.current.abort();
          }
          setUploadDialogOpen(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upload file</DialogTitle>
            <DialogDescription>
              Destination: {activeConnection?.name}
              {activeParentId ? ` / ${activeParentId}` : " (Root)"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Input
              ref={fileInputRef}
              type="file"
              disabled={uploadProgress !== null}
              onChange={(e) => void handleFileUpload(e.target.files)}
            />
            {uploadProgress !== null && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="truncate">{uploadingName}</span>
                  <span>{uploadProgress}%</span>
                </div>
                <Progress value={uploadProgress} className="h-2" />
              </div>
            )}
          </div>
          <DialogFooter>
            {uploadProgress !== null ? (
              <Button variant="destructive" onClick={() => uploadAbortRef.current?.abort()}>
                Cancel upload
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setUploadDialogOpen(false)}>
                Close
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* New Folder Dialog */}
      <Dialog open={folderDialogOpen} onOpenChange={setFolderDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create folder</DialogTitle>
            <DialogDescription>Create a new folder in {activeConnection?.name}.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              e.stopPropagation();
              void folderForm.handleSubmit();
            }}
            className="space-y-4"
          >
            <folderForm.Field
              name="name"
              validators={{
                onChange: ({ value }) => (!value.trim() ? "Folder name is required" : undefined),
              }}
            >
              {(field) => (
                <div className="space-y-1.5">
                  <Label htmlFor="folder-name">Folder name</Label>
                  <Input
                    id="folder-name"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder="Documents"
                    required
                  />
                  <FormFieldError meta={field.state.meta} />
                </div>
              )}
            </folderForm.Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFolderDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createFolderMutation.isPending}>
                {createFolderMutation.isPending && <Loader2 className="size-4 animate-spin" />}
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Rename Dialog */}
      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename {renameTarget?.isFolder ? "folder" : "file"}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              e.stopPropagation();
              void renameForm.handleSubmit();
            }}
            className="space-y-4"
          >
            <renameForm.Field
              name="name"
              validators={{
                onChange: ({ value }) => (!value.trim() ? "New name is required" : undefined),
              }}
            >
              {(field) => (
                <div className="space-y-1.5">
                  <Label htmlFor="rename-file">New name</Label>
                  <Input
                    id="rename-file"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    required
                  />
                  <FormFieldError meta={field.state.meta} />
                </div>
              )}
            </renameForm.Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={renameMutation.isPending}>
                Rename
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Transfer (Copy / Move) Dialog */}
      <Dialog
        open={Boolean(transferTarget)}
        onOpenChange={(open) => !open && setTransferTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="capitalize">
              {transferOperation} &ldquo;{transferTarget?.name}&rdquo;
            </DialogTitle>
            <DialogDescription>
              {transferOperation === "move"
                ? "DockMore copies and verifies the file at the destination before removing the source."
                : "Copy this file to another connected storage account via background workers."}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              e.stopPropagation();
              void transferForm.handleSubmit();
            }}
            className="space-y-4"
          >
            <transferForm.Field name="destinationConnectionId">
              {(field) => (
                <div className="space-y-1.5">
                  <Label>Destination storage</Label>
                  <Select
                    value={field.state.value}
                    onValueChange={(v) => field.handleChange(String(v ?? ""))}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose destination" />
                    </SelectTrigger>
                    <SelectContent>
                      {connections.map((conn) => (
                        <SelectItem key={conn.id} value={conn.id}>
                          {conn.name} (
                          {getProviderLabel(conn.provider, conn.providerConfig?.preset)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </transferForm.Field>

            <transferForm.Field
              name="destinationName"
              validators={{
                onChange: ({ value }) =>
                  !value.trim() ? "Destination file name is required" : undefined,
              }}
            >
              {(field) => (
                <div className="space-y-1.5">
                  <Label htmlFor="transfer-dest-name">Destination file name</Label>
                  <Input
                    id="transfer-dest-name"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    required
                  />
                  <FormFieldError meta={field.state.meta} />
                </div>
              )}
            </transferForm.Field>

            <transferForm.Field name="destinationParentId">
              {(field) => (
                <div className="space-y-1.5">
                  <Label htmlFor="transfer-dest-parent">
                    Destination folder path / ID (optional)
                  </Label>
                  <Input
                    id="transfer-dest-parent"
                    placeholder="Leave blank for root folder"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </div>
              )}
            </transferForm.Field>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTransferTarget(null)}>
                Cancel
              </Button>
              <transferForm.Subscribe selector={(s) => s.values.destinationConnectionId}>
                {(destConnId) => (
                  <Button type="submit" disabled={transferMutation.isPending || !destConnId}>
                    {transferMutation.isPending && <Loader2 className="size-4 animate-spin" />}
                    Start {transferOperation}
                  </Button>
                )}
              </transferForm.Subscribe>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Single Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{deleteTarget?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the{" "}
              {deleteTarget?.isFolder ? "folder and its contents" : "file"} from{" "}
              <strong>{deleteTarget?.connectionName}</strong>. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
              disabled={deleteMutation.isPending}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Delete Confirmation */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selectedItemsList.length} selected items?</AlertDialogTitle>
            <AlertDialogDescription>
              Selected files and folders will be deleted from their cloud storage providers.
              Individual success and failure results will be reported.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                bulkDeleteMutation.mutate(
                  selectedItemsList.map((i) => ({
                    connectionId: i.connectionId,
                    providerFileId: i.providerFileId,
                  })),
                )
              }
              disabled={bulkDeleteMutation.isPending}
            >
              Delete {selectedItemsList.length} items
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Preview Dialog */}
      <FilePreviewDialog file={previewFile} onClose={() => setPreviewFile(null)} />

      {/* R2 Custom Storage Budget Dialog */}
      <Dialog open={budgetDialogOpen} onOpenChange={setBudgetDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>R2 Storage Budget</DialogTitle>
            <DialogDescription>
              Set a soft storage budget for this bucket to track remaining space in DockMore.
              Cloudflare R2 has no hard cap; usage beyond 10 GB/mo account-wide is pay-as-you-go.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsedGb = Number(budgetInputGb);
              if (!Number.isFinite(parsedGb) || parsedGb <= 0) {
                toast.error("Enter a storage budget greater than 0 GB.");
                return;
              }
              updateBudgetMutation.mutate(Math.round(parsedGb * 1024 ** 3));
            }}
            className="space-y-4"
          >
            <div className="flex flex-wrap gap-1.5">
              {R2_BUDGET_PRESETS_GB.map((gb) => (
                <Button
                  key={gb}
                  type="button"
                  variant={Number(budgetInputGb) === gb ? "default" : "outline"}
                  size="xs"
                  onClick={() => setBudgetInputGb(String(gb))}
                >
                  {gb >= 1024 ? `${gb / 1024} TB` : `${gb} GB`}
                </Button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="r2-budget-gb">Budget (GB)</Label>
              <Input
                id="r2-budget-gb"
                type="number"
                min="0.1"
                max="102400"
                step="any"
                value={budgetInputGb}
                onChange={(e) => setBudgetInputGb(e.target.value)}
                required
              />
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={updateBudgetMutation.isPending}
                onClick={() => updateBudgetMutation.mutate(null)}
              >
                Use 10 GB Free Tier
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={() => setBudgetDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={updateBudgetMutation.isPending}>
                  {updateBudgetMutation.isPending && <Loader2 className="size-4 animate-spin" />}
                  Save Budget
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* File Details Sheet */}
      <Sheet open={Boolean(detailsFile)} onOpenChange={(open) => !open && setDetailsFile(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="truncate pr-6">{detailsFile?.name}</SheetTitle>
            <SheetDescription>File metadata and provider details</SheetDescription>
          </SheetHeader>
          {detailsFile && (
            <div className="space-y-3 px-4 text-sm">
              <div className="space-y-2 pb-1">
                <FileThumbnail file={detailsFile} variant="detail" />
                {!detailsFile.isFolder && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      setPreviewFile(detailsFile);
                      setDetailsFile(null);
                    }}
                  >
                    <Eye className="size-3.5" />
                    Open full preview
                  </Button>
                )}
              </div>
              <div className="flex justify-between gap-2 border-b pb-2">
                <span className="text-muted-foreground">Connection</span>
                <span className="font-medium">{detailsFile.connectionName}</span>
              </div>
              <div className="flex justify-between gap-2 border-b pb-2">
                <span className="text-muted-foreground">Provider</span>
                <span>{getProviderLabel(detailsFile.provider, detailsFile.providerPreset)}</span>
              </div>
              <div className="flex justify-between gap-2 border-b pb-2">
                <span className="text-muted-foreground">Type</span>
                <span>{detailsFile.isFolder ? "Folder" : (detailsFile.mimeType ?? "Unknown")}</span>
              </div>
              <div className="flex justify-between gap-2 border-b pb-2">
                <span className="text-muted-foreground">Size</span>
                <span>{detailsFile.isFolder ? "—" : formatBytes(detailsFile.size)}</span>
              </div>
              <div className="flex justify-between gap-2 border-b pb-2">
                <span className="text-muted-foreground">Modified</span>
                <span>{formatDateTime(detailsFile.modifiedAt)}</span>
              </div>
              <div className="space-y-1 border-b pb-2">
                <span className="text-muted-foreground">Provider File ID / Key</span>
                <p className="break-all rounded bg-muted px-2 py-1 font-mono text-xs">
                  {detailsFile.providerFileId}
                </p>
              </div>
              {(detailsFile.checksum || detailsFile.etag) && (
                <div className="space-y-1 border-b pb-2">
                  <span className="text-muted-foreground">ETag / Checksum</span>
                  <p className="break-all font-mono text-xs">
                    {detailsFile.checksum ?? detailsFile.etag}
                  </p>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
