"use client";

import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  HardDrive,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Unlink,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { OAuthProviderIcon } from "@/components/auth/oauth-provider-icon";
import { FormFieldError } from "@/components/forms/field-error";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api/client";
import { linkSocial } from "@/lib/auth/auth-client";
import { formatAuthOAuthError } from "@/lib/auth/oauth-providers";
import { CLOUDFLARE_R2_BETTER_AUTH_PROVIDER_ID } from "@/lib/auth/storage-oauth-providers";
import { formatBytes, formatDateTime } from "@/lib/utils/format";
import { computeR2RemainingStorage } from "@/lib/utils/r2-storage";

interface CloudflareAccount {
  id: string;
  name: string;
  type?: string;
}

interface CloudflareStatusResponse {
  configured: boolean;
  connected: boolean;
  betterAuthAccountId?: string;
  email?: string;
  accounts: CloudflareAccount[];
  accountLoadError?: string;
}

interface CloudflareR2BucketUsage {
  bucketName: string;
  asOf?: string;
  payloadSizeBytes: number;
  metadataSizeBytes: number;
  objectCount: number;
  uploadCount: number;
  infrequentAccessPayloadSizeBytes: number;
  infrequentAccessMetadataSizeBytes: number;
  infrequentAccessObjectCount: number;
  infrequentAccessUploadCount: number;
  totalStorageBytes: number;
  totalObjectCount: number;
}

interface CloudflareR2BucketWithUsage {
  name: string;
  creationDate?: string;
  location?: string;
  storageClass?: string;
  jurisdiction?: string;
  s3Endpoint: string;
  usage?: CloudflareR2BucketUsage;
  usageError?: string;
}

interface CloudflareBucketsResponse {
  accountId: string;
  s3Endpoint: string;
  buckets: CloudflareR2BucketWithUsage[];
  summary: {
    bucketCount: number;
    totalStorageBytes: number;
    totalObjectCount: number;
    totalStandardBytes: number;
    totalInfrequentAccessBytes: number;
  };
}

interface ExistingConnectionSummary {
  id: string;
  provider: string;
  providerConfig?: {
    preset?: string;
    bucket?: string;
    accountId?: string;
    storageBudgetBytes?: number;
  };
}

interface CloudflareR2PanelProps {
  connections: ExistingConnectionSummary[];
  onConnectBucketToExplorer: (params: {
    bucket: string;
    accountId: string;
    endpoint: string;
  }) => void;
}

const BUCKET_NAME_REGEX = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

export function CloudflareR2Panel({
  connections,
  onConnectBucketToExplorer,
}: CloudflareR2PanelProps) {
  const queryClient = useQueryClient();
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [connecting, setConnecting] = useState(false);
  const [connectingBucketName, setConnectingBucketName] = useState<string | null>(null);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);

  const connectBucketOAuthMutation = useMutation({
    mutationFn: (payload: { accountId: string; bucket: string; jurisdiction?: string }) =>
      apiFetch<{ connection: { id: string; name: string } }>("/api/v1/cloudflare/buckets/connect", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onMutate: (variables) => {
      setConnectingBucketName(variables.bucket);
    },
    onSuccess: (res, variables) => {
      toast.success(`Connected "${variables.bucket}" via Cloudflare OAuth.`);
      void queryClient.invalidateQueries({ queryKey: ["connections"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["usage-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["files"] });
      return res;
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to connect R2 bucket via OAuth");
    },
    onSettled: () => {
      setConnectingBucketName(null);
    },
  });

  const statusQuery = useQuery({
    queryKey: ["cloudflare-status"],
    queryFn: () => apiFetch<CloudflareStatusResponse>("/api/v1/cloudflare/status"),
  });

  const accounts = statusQuery.data?.accounts ?? [];

  useEffect(() => {
    if (accounts.length > 0 && !accounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(accounts[0].id);
    }
  }, [accounts, selectedAccountId]);

  const activeAccountId = selectedAccountId || accounts[0]?.id || "";

  const bucketsQuery = useQuery({
    queryKey: ["cloudflare-r2-buckets", activeAccountId],
    enabled: Boolean(statusQuery.data?.connected && activeAccountId),
    queryFn: () =>
      apiFetch<CloudflareBucketsResponse>(
        `/api/v1/cloudflare/buckets?accountId=${encodeURIComponent(activeAccountId)}&includeUsage=true`,
      ),
  });

  const disconnectMutation = useMutation({
    mutationFn: () => apiFetch("/api/v1/cloudflare/status", { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Cloudflare OAuth disconnected.");
      setDisconnectOpen(false);
      setSelectedAccountId("");
      void queryClient.invalidateQueries({ queryKey: ["cloudflare-status"] });
      void queryClient.invalidateQueries({ queryKey: ["cloudflare-r2-buckets"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to disconnect Cloudflare");
    },
  });

  const createBucketMutation = useMutation({
    mutationFn: (payload: {
      accountId: string;
      name: string;
      locationHint?: string;
      storageClass: string;
      jurisdiction: string;
    }) =>
      apiFetch<{ bucket: { name: string }; s3Endpoint: string }>("/api/v1/cloudflare/buckets", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      toast.success(`R2 bucket "${res.bucket.name}" created.`);
      setCreateDialogOpen(false);
      createBucketForm.reset();
      void queryClient.invalidateQueries({ queryKey: ["cloudflare-r2-buckets", activeAccountId] });
      void queryClient.invalidateQueries({ queryKey: ["usage-summary"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to create R2 bucket");
    },
  });

  const createBucketForm = useForm({
    defaultValues: {
      name: "",
      locationHint: "auto",
      storageClass: "Standard",
      jurisdiction: "default",
    },
    onSubmit: async ({ value }) => {
      if (!activeAccountId) return;
      await createBucketMutation.mutateAsync({
        accountId: activeAccountId,
        name: value.name.trim().toLowerCase(),
        locationHint: value.locationHint === "auto" ? undefined : value.locationHint,
        storageClass: value.storageClass,
        jurisdiction: value.jurisdiction,
      });
    },
  });

  async function handleConnectCloudflare() {
    setConnecting(true);
    try {
      const res = await linkSocial({
        provider: CLOUDFLARE_R2_BETTER_AUTH_PROVIDER_ID,
        callbackURL: "/connections?cloudflare=connected",
        errorCallbackURL: "/connections",
        disableRedirect: true,
      });

      if (res?.error) {
        const message =
          formatAuthOAuthError(res.error.code, res.error.message) ??
          res.error.message ??
          "Could not start Cloudflare OAuth.";
        toast.error(message);
        setConnecting(false);
        return;
      }

      if (res?.data?.url) {
        window.location.assign(res.data.url);
        return;
      }

      toast.error("Could not start Cloudflare OAuth. Check server configuration.");
      setConnecting(false);
    } catch {
      toast.error("Unable to connect with Cloudflare right now. Please try again.");
      setConnecting(false);
    }
  }

  const status = statusQuery.data;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Cloudflare R2 Control Plane (OAuth)
        </h2>
        {status?.connected && (
          <div className="flex flex-wrap items-center gap-2">
            {accounts.length > 1 && (
              <Select value={activeAccountId} onValueChange={(v) => setSelectedAccountId(v ?? "")}>
                <SelectTrigger className="h-8 w-56 text-xs">
                  <SelectValue placeholder="Select Cloudflare account" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => bucketsQuery.refetch()}
              disabled={bucketsQuery.isFetching || !activeAccountId}
            >
              <RefreshCw className={`size-3.5 ${bucketsQuery.isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button
              size="sm"
              onClick={() => {
                createBucketForm.reset();
                setCreateDialogOpen(true);
              }}
              disabled={!activeAccountId}
            >
              <Plus className="size-3.5" />
              Create R2 Bucket
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => setDisconnectOpen(true)}
            >
              <Unlink className="size-3.5" />
              Disconnect
            </Button>
          </div>
        )}
      </div>

      {statusQuery.isLoading ? (
        <Skeleton className="h-36 w-full rounded-xl" />
      ) : statusQuery.isError ? (
        <Card>
          <CardContent className="flex items-center justify-between py-6 text-sm text-destructive">
            <span className="flex items-center gap-2">
              <AlertTriangle className="size-4" />
              Failed to load Cloudflare OAuth status.
            </span>
            <Button variant="outline" size="sm" onClick={() => statusQuery.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : !status?.configured ? (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <OAuthProviderIcon providerId="cloudflare" />
                Cloudflare R2 OAuth
              </CardTitle>
              <Badge variant="outline">Setup needed</Badge>
            </div>
            <CardDescription>
              Authorize Cloudflare via Better Auth OAuth to create R2 buckets and inspect live
              storage usage.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p>
              Set <code>CLOUDFLARE_CLIENT_ID</code> in the server environment and register callback
              URL <code>/api/auth/callback/storage_cloudflare_r2</code>.{" "}
              <code>CLOUDFLARE_CLIENT_SECRET</code> is optional for public PKCE (<code>none</code>)
              clients; set <code>CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD</code> to{" "}
              <code>client_secret_basic</code>, <code>client_secret_post</code>, or{" "}
              <code>none</code> to override the default.
            </p>
            <p>
              You can still connect existing R2 buckets anytime using the{" "}
              <strong>Connect S3 / R2</strong> button above.
            </p>
          </CardContent>
        </Card>
      ) : !status.connected ? (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-base">
                  <OAuthProviderIcon providerId="cloudflare" />
                  Connect Cloudflare R2 via OAuth
                </CardTitle>
                <CardDescription>
                  Create R2 buckets directly from DockMore, view real-time bucket storage &amp;
                  object usage, and link buckets into Explorer.
                </CardDescription>
              </div>
              <Button onClick={handleConnectCloudflare} disabled={connecting}>
                {connecting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <OAuthProviderIcon providerId="cloudflare" />
                )}
                Connect Cloudflare via OAuth
              </Button>
            </div>
          </CardHeader>
        </Card>
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-base">
                  <OAuthProviderIcon providerId="cloudflare" />
                  Cloudflare Connected
                  <Badge variant="secondary">
                    <CheckCircle2 className="mr-1 size-3" />
                    OAuth Active
                  </Badge>
                </CardTitle>
                <CardDescription>
                  {status.email ? `Signed in as ${status.email}` : "Cloudflare OAuth active"}
                  {accounts.find((a) => a.id === activeAccountId)
                    ? ` · Account: ${accounts.find((a) => a.id === activeAccountId)?.name}`
                    : ""}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {status.accountLoadError && (
              <Alert
                variant="destructive"
                className="items-center has-data-[slot=alert-action]:pr-2.5 sm:has-data-[slot=alert-action]:pr-44"
              >
                <AlertTriangle />
                <AlertDescription className="text-xs">{status.accountLoadError}</AlertDescription>
                <AlertAction className="static col-span-full mt-2 sm:absolute sm:top-1/2 sm:right-2.5 sm:mt-0 sm:-translate-y-1/2">
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={handleConnectCloudflare}
                    disabled={connecting}
                  >
                    Reconnect Cloudflare
                  </Button>
                </AlertAction>
              </Alert>
            )}

            {bucketsQuery.isLoading ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Skeleton className="h-28 rounded-lg" />
                <Skeleton className="h-28 rounded-lg" />
                <Skeleton className="h-28 rounded-lg" />
              </div>
            ) : bucketsQuery.isError ? (
              <Alert
                variant="destructive"
                className="items-center has-data-[slot=alert-action]:pr-2.5 sm:has-data-[slot=alert-action]:pr-24"
              >
                <AlertTriangle />
                <AlertDescription className="text-xs">
                  {bucketsQuery.error instanceof Error
                    ? bucketsQuery.error.message
                    : "Could not load R2 buckets"}
                </AlertDescription>
                <AlertAction className="static col-span-full mt-2 sm:absolute sm:top-1/2 sm:right-2.5 sm:mt-0 sm:-translate-y-1/2">
                  <Button variant="outline" size="xs" onClick={() => bucketsQuery.refetch()}>
                    Retry
                  </Button>
                </AlertAction>
              </Alert>
            ) : bucketsQuery.data ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs text-muted-foreground">R2 Buckets</p>
                    <p className="mt-1 text-lg font-semibold">
                      {bucketsQuery.data.summary.bucketCount}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs text-muted-foreground">Total R2 Storage</p>
                    <p className="mt-1 text-lg font-semibold">
                      {formatBytes(bucketsQuery.data.summary.totalStorageBytes)}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs text-muted-foreground">Total Objects</p>
                    <p className="mt-1 text-lg font-semibold">
                      {bucketsQuery.data.summary.totalObjectCount.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs text-muted-foreground">Standard / Infrequent</p>
                    <p className="mt-1 text-sm font-medium">
                      {formatBytes(bucketsQuery.data.summary.totalStandardBytes)} /{" "}
                      {formatBytes(bucketsQuery.data.summary.totalInfrequentAccessBytes)}
                    </p>
                  </div>
                </div>

                {(() => {
                  const accountAllowance = computeR2RemainingStorage({
                    usedBytes: bucketsQuery.data.summary.totalStorageBytes,
                  });
                  return (
                    <div className="space-y-1.5 rounded-lg border bg-muted/20 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium">Account R2 Free Tier (10 GB/mo)</span>
                        <span className="text-muted-foreground">
                          {formatBytes(accountAllowance.usedBytes)} /{" "}
                          {formatBytes(accountAllowance.limitBytes)} ·{" "}
                          <strong className="font-semibold text-foreground">
                            {accountAllowance.overLimitBytes > 0
                              ? `${formatBytes(accountAllowance.overLimitBytes)} over`
                              : `${formatBytes(accountAllowance.remainingBytes)} remaining`}
                          </strong>
                        </span>
                      </div>
                      <Progress value={accountAllowance.percent} className="h-1.5" />
                      <p className="text-[11px] text-muted-foreground">
                        Account-wide 10 GB/mo Free Tier; usage beyond 10 GB is pay-as-you-go.
                      </p>
                    </div>
                  );
                })()}

                {bucketsQuery.data.buckets.length === 0 ? (
                  <div className="flex flex-col items-center rounded-lg border border-dashed py-8 text-center">
                    <Database className="mb-2 size-7 text-muted-foreground" />
                    <p className="text-sm font-medium">No R2 buckets in this Cloudflare account</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Create your first bucket right from DockMore.
                    </p>
                    <Button
                      size="sm"
                      className="mt-3"
                      onClick={() => {
                        createBucketForm.reset();
                        setCreateDialogOpen(true);
                      }}
                    >
                      <Plus className="size-3.5" />
                      Create R2 Bucket
                    </Button>
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {bucketsQuery.data.buckets.map((bucket) => {
                      const existingConn = connections.find(
                        (c) =>
                          c.providerConfig?.bucket === bucket.name &&
                          (c.provider === "cloudflare_r2" ||
                            (c.provider === "s3" && c.providerConfig?.preset === "cloudflare_r2")),
                      );
                      const isConnectingThis = connectingBucketName === bucket.name;

                      return (
                        <div
                          key={bucket.name}
                          className="flex flex-col justify-between gap-3 rounded-lg border p-3.5"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <p className="truncate text-sm font-semibold">{bucket.name}</p>
                              <div className="flex shrink-0 items-center gap-1">
                                {existingConn && (
                                  <Badge variant="secondary" className="text-[10px]">
                                    Connected
                                  </Badge>
                                )}
                                <Badge variant="outline" className="text-[10px]">
                                  {bucket.storageClass ?? "Standard"}
                                </Badge>
                              </div>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {bucket.location
                                ? `Location: ${bucket.location.toUpperCase()}`
                                : "Auto"}
                              {bucket.jurisdiction && bucket.jurisdiction !== "default"
                                ? ` · ${bucket.jurisdiction.toUpperCase()}`
                                : ""}
                            </p>
                            {bucket.usage ? (
                              (() => {
                                const bucketAllowance = computeR2RemainingStorage({
                                  usedBytes: bucket.usage.totalStorageBytes,
                                  customBudgetBytes:
                                    existingConn?.providerConfig?.storageBudgetBytes,
                                });
                                return (
                                  <div className="space-y-2 rounded-md bg-muted/30 p-2 text-xs">
                                    <div className="grid grid-cols-2 gap-2">
                                      <div>
                                        <p className="text-[11px] text-muted-foreground">Storage</p>
                                        <p className="font-medium">
                                          {formatBytes(bucket.usage.totalStorageBytes)}
                                        </p>
                                      </div>
                                      <div>
                                        <p className="text-[11px] text-muted-foreground">Objects</p>
                                        <p className="font-medium">
                                          {bucket.usage.totalObjectCount.toLocaleString()}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="border-t pt-1.5">
                                      <p className="text-[11px] text-muted-foreground">
                                        {bucketAllowance.mode === "custom_budget"
                                          ? `Remaining (${formatBytes(bucketAllowance.limitBytes)} budget)`
                                          : "Remaining (10 GB free tier)"}
                                      </p>
                                      <p className="font-medium">
                                        {bucketAllowance.overLimitBytes > 0
                                          ? `${formatBytes(bucketAllowance.overLimitBytes)} over`
                                          : formatBytes(bucketAllowance.remainingBytes)}
                                      </p>
                                    </div>
                                  </div>
                                );
                              })()
                            ) : bucket.usageError ? (
                              <p className="text-[11px] text-muted-foreground">
                                {bucket.usageError}
                              </p>
                            ) : null}
                            {bucket.creationDate && (
                              <p className="text-[11px] text-muted-foreground">
                                Created {formatDateTime(bucket.creationDate)}
                              </p>
                            )}
                          </div>

                          {existingConn ? (
                            <Button
                              variant="outline"
                              size="xs"
                              className="w-full"
                              render={
                                <Link
                                  href={`/explorer?connectionId=${encodeURIComponent(existingConn.id)}`}
                                />
                              }
                            >
                              <HardDrive className="size-3.5" />
                              Open in Explorer
                              <ExternalLink className="ml-auto size-3 text-muted-foreground" />
                            </Button>
                          ) : (
                            <div className="flex flex-col gap-1.5">
                              <Button
                                size="xs"
                                className="w-full"
                                disabled={connectBucketOAuthMutation.isPending}
                                onClick={() =>
                                  connectBucketOAuthMutation.mutate({
                                    accountId: bucketsQuery.data.accountId,
                                    bucket: bucket.name,
                                    jurisdiction: bucket.jurisdiction,
                                  })
                                }
                              >
                                {isConnectingThis ? (
                                  <Loader2 className="size-3.5 animate-spin" />
                                ) : (
                                  <Link2 className="size-3.5" />
                                )}
                                Connect via OAuth
                              </Button>
                              <Button
                                variant="outline"
                                size="xs"
                                className="w-full"
                                onClick={() =>
                                  onConnectBucketToExplorer({
                                    bucket: bucket.name,
                                    accountId: bucketsQuery.data.accountId,
                                    endpoint: bucket.s3Endpoint,
                                  })
                                }
                              >
                                <HardDrive className="size-3.5" />
                                S3 Keys
                                <ExternalLink className="ml-auto size-3 text-muted-foreground" />
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="text-[11px] text-muted-foreground">
                  Cloudflare R2 storage and operations are billed directly by Cloudflare. Connect
                  buckets directly via OAuth for Dashboard, All Files &amp; Explorer, or use S3 Keys
                  for direct browser presigned multipart uploads.
                </p>
              </>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Create R2 Bucket Dialog powered by TanStack Form */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Cloudflare R2 Bucket</DialogTitle>
            <DialogDescription>
              Provision a new bucket in your connected Cloudflare account via R2 REST API.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void createBucketForm.handleSubmit();
            }}
            className="space-y-4"
          >
            <createBucketForm.Field
              name="name"
              validators={{
                onChange: ({ value }) => {
                  const normalized = value.trim().toLowerCase();
                  if (!BUCKET_NAME_REGEX.test(normalized)) {
                    return "3-63 chars: lowercase letters, numbers, and hyphens only";
                  }
                  return undefined;
                },
              }}
            >
              {(field) => (
                <div className="space-y-1.5">
                  <Label htmlFor="r2-bucket-name">Bucket name</Label>
                  <Input
                    id="r2-bucket-name"
                    placeholder="dockmore-media-assets"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value.toLowerCase())}
                    required
                  />
                  <FormFieldError meta={field.state.meta} />
                </div>
              )}
            </createBucketForm.Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <createBucketForm.Field name="locationHint">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="r2-location-hint">Location hint</Label>
                    <Select
                      value={field.state.value}
                      onValueChange={(v) => field.handleChange(v ?? "auto")}
                    >
                      <SelectTrigger id="r2-location-hint" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Automatic</SelectItem>
                        <SelectItem value="wnam">Western North America (WNAM)</SelectItem>
                        <SelectItem value="enam">Eastern North America (ENAM)</SelectItem>
                        <SelectItem value="weur">Western Europe (WEUR)</SelectItem>
                        <SelectItem value="eeur">Eastern Europe (EEUR)</SelectItem>
                        <SelectItem value="apac">Asia-Pacific (APAC)</SelectItem>
                        <SelectItem value="oc">Oceania (OC)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </createBucketForm.Field>

              <createBucketForm.Field name="storageClass">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="r2-storage-class">Storage class</Label>
                    <Select
                      value={field.state.value}
                      onValueChange={(v) => field.handleChange(v ?? "Standard")}
                    >
                      <SelectTrigger id="r2-storage-class" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Standard">Standard</SelectItem>
                        <SelectItem value="InfrequentAccess">Infrequent Access</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </createBucketForm.Field>
            </div>

            <createBucketForm.Field name="jurisdiction">
              {(field) => (
                <div className="space-y-1.5">
                  <Label htmlFor="r2-jurisdiction">Data jurisdiction</Label>
                  <Select
                    value={field.state.value}
                    onValueChange={(v) => field.handleChange(v ?? "default")}
                  >
                    <SelectTrigger id="r2-jurisdiction" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="default">Default (Global)</SelectItem>
                      <SelectItem value="eu">European Union (EU)</SelectItem>
                      <SelectItem value="fedramp">FedRAMP Moderate</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </createBucketForm.Field>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createBucketMutation.isPending}>
                {createBucketMutation.isPending && <Loader2 className="size-4 animate-spin" />}
                Create Bucket
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Disconnect Confirmation */}
      <AlertDialog open={disconnectOpen} onOpenChange={setDisconnectOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Cloudflare OAuth?</AlertDialogTitle>
            <AlertDialogDescription>
              This revokes DockMore&apos;s Cloudflare OAuth access. Your R2 buckets, files, and any
              existing S3 Explorer connections remain untouched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => disconnectMutation.mutate()}
              disabled={disconnectMutation.isPending}
            >
              {disconnectMutation.isPending && <Loader2 className="size-4 animate-spin" />}
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
