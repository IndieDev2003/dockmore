"use client";

import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Loader2,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CloudflareR2Panel } from "@/components/connections/cloudflare-r2-panel";
import { FormFieldError } from "@/components/forms/field-error";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Checkbox } from "@/components/ui/checkbox";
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
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api/client";
import { linkSocial } from "@/lib/auth/auth-client";
import { formatAuthOAuthError } from "@/lib/auth/oauth-providers";
import {
  type BetterAuthStorageProviderId,
  isOAuthStorageProviderSlug,
  toBetterAuthStorageProviderId,
} from "@/lib/auth/storage-oauth-providers";
import { formatRelativeDate, getProviderLabel } from "@/lib/utils/format";
import type { S3Preset } from "@/lib/validation/schemas";

export interface ConnectionItem {
  id: string;
  provider: string;
  name: string;
  status: "active" | "expired" | "error" | "disconnected" | "reauthorization_required";
  authType: "credentials" | "oauth";
  providerConfig: {
    endpoint?: string;
    region?: string;
    bucket?: string;
    forcePathStyle?: boolean;
    preset?: S3Preset;
    email?: string;
    scope?: string;
    oauthSource?: "better_auth" | "direct_oauth";
  };
  capabilities: Record<string, boolean>;
  lastVerifiedAt?: string;
  lastSyncedAt?: string;
  lastError?: string;
  createdAt: string;
}

export interface ProviderCatalogItem {
  id: string;
  provider: string;
  preset?: S3Preset;
  name: string;
  description: string;
  authType: "credentials" | "oauth";
  status: "available" | "coming_soon";
  configured: boolean;
  betterAuthProviderId?: BetterAuthStorageProviderId;
  oauthAuthorizePath?: string;
  requiredEnvVars?: string[];
}

interface S3FormValues {
  name: string;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

const PRESET_DEFAULTS: Record<
  S3Preset,
  { endpointPlaceholder: string; regionDefault: string; forcePathStyle: boolean }
> = {
  cloudflare_r2: {
    endpointPlaceholder: "https://<account-id>.r2.cloudflarestorage.com",
    regionDefault: "auto",
    forcePathStyle: false,
  },
  aws_s3: {
    endpointPlaceholder: "https://s3.us-east-1.amazonaws.com",
    regionDefault: "us-east-1",
    forcePathStyle: false,
  },
  backblaze_b2: {
    endpointPlaceholder: "https://s3.us-west-004.backblazeb2.com",
    regionDefault: "us-west-004",
    forcePathStyle: false,
  },
  wasabi: {
    endpointPlaceholder: "https://s3.us-east-1.wasabisys.com",
    regionDefault: "us-east-1",
    forcePathStyle: false,
  },
  digitalocean_spaces: {
    endpointPlaceholder: "https://nyc3.digitaloceanspaces.com",
    regionDefault: "nyc3",
    forcePathStyle: false,
  },
  custom_s3: {
    endpointPlaceholder: "https://s3.example.com",
    regionDefault: "us-east-1",
    forcePathStyle: true,
  },
};

export function ConnectionsView({
  initialConnections,
  initialProviders,
}: {
  initialConnections?: ConnectionItem[];
  initialProviders?: ProviderCatalogItem[];
} = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();

  const [s3DialogOpen, setS3DialogOpen] = useState(false);
  const [s3Preset, setS3Preset] = useState<S3Preset>("cloudflare_r2");
  const [connectingProvider, setConnectingProvider] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<ConnectionItem | null>(null);
  const [disconnectTarget, setDisconnectTarget] = useState<ConnectionItem | null>(null);

  const connectedParam = searchParams.get("connected");
  const cloudflareParam = searchParams.get("cloudflare");
  const oauthErrorParam = searchParams.get("oauthError");
  const betterAuthErrorParam = searchParams.get("error");
  const betterAuthErrorDescParam = searchParams.get("error_description");

  useEffect(() => {
    if (!connectedParam && !cloudflareParam && !oauthErrorParam && !betterAuthErrorParam) {
      return;
    }

    if (connectedParam) {
      toast.success("Cloud storage account connected successfully.");
      void queryClient.invalidateQueries({ queryKey: ["connections"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["usage-summary"] });
    } else if (cloudflareParam === "connected") {
      toast.success("Cloudflare account connected via OAuth.");
      void queryClient.invalidateQueries({ queryKey: ["cloudflare-status"] });
      void queryClient.invalidateQueries({ queryKey: ["cloudflare-r2-buckets"] });
    } else if (oauthErrorParam) {
      const formatted = formatAuthOAuthError(oauthErrorParam);
      toast.error(formatted ?? `OAuth storage connection failed (${oauthErrorParam}).`);
    } else if (betterAuthErrorParam) {
      const formatted = formatAuthOAuthError(betterAuthErrorParam, betterAuthErrorDescParam);
      toast.error(formatted ?? "OAuth storage connection failed.");
    }

    router.replace("/connections");
  }, [
    connectedParam,
    cloudflareParam,
    oauthErrorParam,
    betterAuthErrorParam,
    betterAuthErrorDescParam,
    queryClient,
    router,
  ]);

  const connectionsQuery = useQuery({
    queryKey: ["connections"],
    queryFn: () => apiFetch<{ connections: ConnectionItem[] }>("/api/v1/connections"),
    initialData: initialConnections ? { connections: initialConnections } : undefined,
  });

  const providersQuery = useQuery({
    queryKey: ["providers"],
    queryFn: () => apiFetch<{ providers: ProviderCatalogItem[] }>("/api/v1/connections/providers"),
    initialData: initialProviders ? { providers: initialProviders } : undefined,
  });

  const createS3Mutation = useMutation({
    mutationFn: (values: S3FormValues) =>
      apiFetch<{ connection: ConnectionItem }>("/api/v1/connections", {
        method: "POST",
        body: JSON.stringify({
          provider: "s3",
          name: values.name.trim(),
          config: {
            preset: s3Preset,
            endpoint: values.endpoint.trim(),
            region: values.region.trim(),
            bucket: values.bucket.trim(),
            accessKeyId: values.accessKeyId.trim(),
            secretAccessKey: values.secretAccessKey.trim(),
            forcePathStyle: values.forcePathStyle,
          },
        }),
      }),
    onSuccess: (data) => {
      toast.success(`Connected "${data.connection.name}"`);
      setS3DialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["connections"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["usage-summary"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to connect S3 storage");
    },
  });

  const defaultS3Values: S3FormValues = {
    name: "",
    endpoint: "",
    region: "auto",
    bucket: "",
    accessKeyId: "",
    secretAccessKey: "",
    forcePathStyle: false,
  };

  const s3Form = useForm({
    defaultValues: defaultS3Values,
    onSubmit: async ({ value }) => {
      await createS3Mutation.mutateAsync(value);
    },
  });

  const testMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ testResult: { message: string } }>(`/api/v1/connections/${id}/test`, {
        method: "POST",
      }),
    onSuccess: (res) => {
      toast.success(res.testResult.message);
      void queryClient.invalidateQueries({ queryKey: ["connections"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Connection test failed");
      void queryClient.invalidateQueries({ queryKey: ["connections"] });
    },
  });

  const syncMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ filesProcessed: number }>(`/api/v1/sync/${id}`, {
        method: "POST",
      }),
    onSuccess: (res) => {
      toast.success(`Indexed ${res.filesProcessed.toLocaleString()} items`);
      void queryClient.invalidateQueries({ queryKey: ["connections"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Metadata sync failed");
    },
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      apiFetch(`/api/v1/connections/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      }),
    onSuccess: () => {
      toast.success("Connection renamed");
      setRenameTarget(null);
      renameForm.reset();
      void queryClient.invalidateQueries({ queryKey: ["connections"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to rename connection");
    },
  });

  const renameForm = useForm({
    defaultValues: { name: "" },
    onSubmit: async ({ value }) => {
      const cleaned = value.name.trim();
      if (!renameTarget || !cleaned) return;
      await renameMutation.mutateAsync({ id: renameTarget.id, name: cleaned });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/connections/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      toast.success("Connection disconnected. Your cloud files were not modified.");
      setDisconnectTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["connections"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["usage-summary"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to disconnect storage");
    },
  });

  function openS3Modal(
    preset: S3Preset,
    prefill?: { name?: string; bucket?: string; endpoint?: string; region?: string },
  ) {
    const defaults = PRESET_DEFAULTS[preset];
    setS3Preset(preset);
    s3Form.reset({
      name: prefill?.name ?? "",
      endpoint: prefill?.endpoint ?? "",
      region: prefill?.region ?? defaults.regionDefault,
      bucket: prefill?.bucket ?? "",
      accessKeyId: "",
      secretAccessKey: "",
      forcePathStyle: defaults.forcePathStyle,
    });
    setS3DialogOpen(true);
  }

  async function startBetterAuthStorageOAuth(params: {
    trackingKey: string;
    betterAuthProviderId: BetterAuthStorageProviderId;
    storageProviderSlug: string;
    label: string;
    customName?: string;
  }) {
    setConnectingProvider(params.trackingKey);
    try {
      const completeParams = new URLSearchParams({
        provider: params.storageProviderSlug,
      });
      if (params.customName) {
        completeParams.set("name", params.customName);
      }

      const res = await linkSocial({
        provider: params.betterAuthProviderId,
        callbackURL: `/api/v1/connections/oauth/better-auth/complete?${completeParams.toString()}`,
        errorCallbackURL: "/connections",
        disableRedirect: true,
      });

      if (res?.error) {
        const message =
          formatAuthOAuthError(res.error.code, res.error.message) ??
          res.error.message ??
          `Could not connect ${params.label}.`;
        toast.error(message);
        setConnectingProvider(null);
        return;
      }

      if (res?.data?.url) {
        window.location.assign(res.data.url);
        return;
      }

      toast.error(`Could not start ${params.label} OAuth. Check server configuration.`);
      setConnectingProvider(null);
    } catch {
      toast.error(`Unable to start ${params.label} OAuth right now. Please try again.`);
      setConnectingProvider(null);
    }
  }

  async function handleConnectOAuthProvider(provider: ProviderCatalogItem) {
    if (provider.betterAuthProviderId) {
      await startBetterAuthStorageOAuth({
        trackingKey: provider.id,
        betterAuthProviderId: provider.betterAuthProviderId,
        storageProviderSlug: provider.provider,
        label: provider.name,
      });
      return;
    }

    if (provider.oauthAuthorizePath) {
      window.location.assign(provider.oauthAuthorizePath);
    }
  }

  async function handleReconnectOAuthConnection(conn: ConnectionItem) {
    if (!isOAuthStorageProviderSlug(conn.provider)) {
      return;
    }
    await startBetterAuthStorageOAuth({
      trackingKey: `reconnect:${conn.id}`,
      betterAuthProviderId: toBetterAuthStorageProviderId(conn.provider),
      storageProviderSlug: conn.provider,
      label: conn.name,
      customName: conn.name,
    });
  }

  const connections = connectionsQuery.data?.connections ?? [];
  const providers = providersQuery.data?.providers ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Storage Connections</h1>
          <p className="text-sm text-muted-foreground">
            Connect your cloud storage accounts. Credentials are encrypted with AES-256-GCM on the
            server and never sent to the browser.
          </p>
        </div>
        <Button size="sm" onClick={() => openS3Modal("cloudflare_r2")}>
          <Plus className="size-4" />
          Connect S3 / R2
        </Button>
      </div>

      {/* Connected accounts */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Connected Accounts ({connections.length})
        </h2>

        {connectionsQuery.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-44 rounded-xl" />
            <Skeleton className="h-44 rounded-xl" />
          </div>
        ) : connectionsQuery.isError ? (
          <Card>
            <CardContent className="flex items-center justify-between py-6">
              <div className="flex items-center gap-2 text-sm text-destructive">
                <AlertTriangle className="size-4" />
                Failed to load storage connections.
              </div>
              <Button variant="outline" size="sm" onClick={() => connectionsQuery.refetch()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : connections.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center py-10 text-center">
              <HardDrive className="mb-2 size-8 text-muted-foreground" />
              <p className="text-sm font-medium">No connected storage accounts yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Pick a provider below to connect your first bucket or drive.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {connections.map((conn) => {
              const supportedCaps = Object.entries(conn.capabilities)
                .filter(([, supported]) => supported)
                .map(([key]) => key.replace(/^supports/, ""));

              return (
                <Card key={conn.id}>
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="truncate text-base">{conn.name}</CardTitle>
                        <CardDescription className="truncate">
                          {getProviderLabel(conn.provider, conn.providerConfig.preset)}
                          {conn.providerConfig.bucket
                            ? ` · Bucket: ${conn.providerConfig.bucket}`
                            : conn.providerConfig.email
                              ? ` · ${conn.providerConfig.email}`
                              : ""}
                        </CardDescription>
                      </div>
                      <Badge
                        variant={
                          conn.status === "active"
                            ? "secondary"
                            : conn.status === "expired" ||
                                conn.status === "reauthorization_required"
                              ? "outline"
                              : "destructive"
                        }
                      >
                        {conn.status === "reauthorization_required"
                          ? "Reauth required"
                          : conn.status === "active"
                            ? "Active"
                            : conn.status === "expired"
                              ? "Expired"
                              : conn.status === "error"
                                ? "Error"
                                : conn.status}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {conn.lastError && (
                      <Alert variant="destructive" className="py-2">
                        <AlertCircle />
                        <AlertDescription className="text-xs">{conn.lastError}</AlertDescription>
                      </Alert>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      {supportedCaps.slice(0, 6).map((cap) => (
                        <Badge key={cap} variant="outline" className="text-[11px] font-normal">
                          {cap}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span suppressHydrationWarning>
                        Verified:{" "}
                        {conn.lastVerifiedAt ? formatRelativeDate(conn.lastVerifiedAt) : "never"}
                      </span>
                      <span suppressHydrationWarning>
                        Indexed:{" "}
                        {conn.lastSyncedAt ? formatRelativeDate(conn.lastSyncedAt) : "not yet"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Shield className="size-3" />
                        {conn.authType === "oauth" ? "OAuth 2.0" : "Encrypted keys"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 border-t pt-3">
                      <Button
                        size="xs"
                        render={
                          <Link href={`/explorer?connectionId=${encodeURIComponent(conn.id)}`} />
                        }
                      >
                        <FolderOpen className="size-3.5" />
                        Browse
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => testMutation.mutate(conn.id)}
                        disabled={testMutation.isPending && testMutation.variables === conn.id}
                      >
                        {testMutation.isPending && testMutation.variables === conn.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <PlugZap className="size-3.5" />
                        )}
                        Test
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => syncMutation.mutate(conn.id)}
                        disabled={syncMutation.isPending && syncMutation.variables === conn.id}
                      >
                        <RefreshCw
                          className={`size-3.5 ${
                            syncMutation.isPending && syncMutation.variables === conn.id
                              ? "animate-spin"
                              : ""
                          }`}
                        />
                        Sync Index
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          setRenameTarget(conn);
                          renameForm.reset({ name: conn.name });
                        }}
                      >
                        <Pencil className="size-3.5" />
                        Rename
                      </Button>
                      {conn.authType === "oauth" &&
                        (conn.status === "reauthorization_required" || conn.status === "expired") &&
                        isOAuthStorageProviderSlug(conn.provider) && (
                          <Button
                            variant="outline"
                            size="xs"
                            disabled={connectingProvider !== null}
                            onClick={() => handleReconnectOAuthConnection(conn)}
                          >
                            {connectingProvider === `reconnect:${conn.id}` ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <ExternalLink className="size-3.5" />
                            )}
                            Reconnect
                          </Button>
                        )}
                      <Button
                        variant="ghost"
                        size="xs"
                        className="ml-auto text-destructive hover:text-destructive"
                        onClick={() => setDisconnectTarget(conn)}
                      >
                        <Trash2 className="size-3.5" />
                        Disconnect
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Cloudflare R2 Control Plane (OAuth bucket creation & usage) */}
      <CloudflareR2Panel
        connections={connections}
        onConnectBucketToExplorer={({ bucket, endpoint }) =>
          openS3Modal("cloudflare_r2", {
            name: `Cloudflare R2 (${bucket})`,
            bucket,
            endpoint,
            region: "auto",
          })
        }
      />

      {/* Available providers catalog */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Add a Storage Provider
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {providers.map((p) => (
            <Card
              key={p.id}
              className={`flex flex-col ${p.status === "coming_soon" ? "opacity-70" : ""}`}
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Cloud className="size-4" />
                    {p.name}
                  </CardTitle>
                  {p.status === "coming_soon" ? (
                    <Badge variant="outline">Planned</Badge>
                  ) : (
                    <Badge variant="secondary">
                      <CheckCircle2 className="mr-1 size-3" />
                      Ready
                    </Badge>
                  )}
                </div>
                <CardDescription>{p.description}</CardDescription>
              </CardHeader>
              <CardContent className="mt-auto pt-2">
                {p.status === "coming_soon" ? (
                  <Button variant="outline" size="sm" disabled className="w-full">
                    Coming in future release
                  </Button>
                ) : p.provider === "s3" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => openS3Modal(p.preset ?? "custom_s3")}
                  >
                    <Plus className="size-4" />
                    Connect {p.name}
                  </Button>
                ) : p.authType === "oauth" ? (
                  p.configured && (p.betterAuthProviderId || p.oauthAuthorizePath) ? (
                    <div className="space-y-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full"
                        disabled={connectingProvider !== null}
                        onClick={() => handleConnectOAuthProvider(p)}
                      >
                        {connectingProvider === p.id ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <ExternalLink className="size-4" />
                        )}
                        Connect {p.name}
                      </Button>
                      {p.betterAuthProviderId && (
                        <p className="truncate text-[11px] text-muted-foreground">
                          Callback: <code>/api/auth/callback/{p.betterAuthProviderId}</code>
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Button variant="outline" size="sm" className="w-full" disabled>
                        OAuth Not Configured
                      </Button>
                      <p className="text-[11px] text-muted-foreground">
                        Set{" "}
                        {(p.requiredEnvVars ?? []).map((envKey, index) => (
                          <span key={envKey}>
                            {index > 0 ? " & " : null}
                            <code>{envKey}</code>
                          </span>
                        ))}{" "}
                        in server environment to enable {p.name} OAuth.
                      </p>
                    </div>
                  )
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Connect S3 Modal powered by TanStack Form */}
      <Dialog open={s3DialogOpen} onOpenChange={setS3DialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Connect {getProviderLabel("s3", s3Preset)}</DialogTitle>
            <DialogDescription>
              DockMore verifies your bucket connection and stores credentials using AES-256-GCM
              envelope encryption.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void s3Form.handleSubmit();
            }}
            className="space-y-4"
          >
            <s3Form.Field
              name="name"
              validators={{
                onChange: ({ value }) =>
                  value.trim().length === 0 ? "Connection name is required" : undefined,
              }}
            >
              {(field) => (
                <div className="space-y-1.5">
                  <Label htmlFor="s3-name">Connection Name</Label>
                  <Input
                    id="s3-name"
                    placeholder="e.g., Personal Media R2"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    required
                  />
                  {field.state.meta.isTouched && field.state.meta.errors[0] && (
                    <p className="text-xs text-destructive">{String(field.state.meta.errors[0])}</p>
                  )}
                </div>
              )}
            </s3Form.Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <s3Form.Field
                name="bucket"
                validators={{
                  onChange: ({ value }) =>
                    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(value.trim())
                      ? "Lowercase bucket name (3-63 chars)"
                      : undefined,
                }}
              >
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="s3-bucket">Bucket Name</Label>
                    <Input
                      id="s3-bucket"
                      placeholder="my-storage-bucket"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      required
                    />
                    {field.state.meta.isTouched && field.state.meta.errors[0] && (
                      <p className="text-xs text-destructive">
                        {String(field.state.meta.errors[0])}
                      </p>
                    )}
                  </div>
                )}
              </s3Form.Field>

              <s3Form.Field name="region">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="s3-region">Region</Label>
                    <Input
                      id="s3-region"
                      placeholder="auto"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      required
                    />
                  </div>
                )}
              </s3Form.Field>
            </div>

            <s3Form.Field
              name="endpoint"
              validators={{
                onChange: ({ value }) => {
                  try {
                    const u = new URL(value.trim());
                    return u.protocol === "https:" || u.protocol === "http:"
                      ? undefined
                      : "Must be HTTP or HTTPS URL";
                  } catch {
                    return value.trim() ? "Endpoint must be a valid URL" : undefined;
                  }
                },
              }}
            >
              {(field) => (
                <div className="space-y-1.5">
                  <Label htmlFor="s3-endpoint">Endpoint URL</Label>
                  <Input
                    id="s3-endpoint"
                    type="url"
                    placeholder={PRESET_DEFAULTS[s3Preset].endpointPlaceholder}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    required
                  />
                  {field.state.meta.isTouched && field.state.meta.errors[0] && (
                    <p className="text-xs text-destructive">{String(field.state.meta.errors[0])}</p>
                  )}
                </div>
              )}
            </s3Form.Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <s3Form.Field name="accessKeyId">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="s3-access-key">Access Key ID</Label>
                    <Input
                      id="s3-access-key"
                      autoComplete="off"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      required
                    />
                  </div>
                )}
              </s3Form.Field>

              <s3Form.Field name="secretAccessKey">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="s3-secret-key">Secret Access Key</Label>
                    <Input
                      id="s3-secret-key"
                      type="password"
                      autoComplete="off"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      required
                    />
                  </div>
                )}
              </s3Form.Field>
            </div>

            <s3Form.Field name="forcePathStyle">
              {(field) => (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="s3-path-style"
                    checked={field.state.value}
                    onCheckedChange={(checked) => field.handleChange(Boolean(checked))}
                  />
                  <Label
                    htmlFor="s3-path-style"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    Force path-style URLs (recommended for MinIO and some custom S3 providers)
                  </Label>
                </div>
              )}
            </s3Form.Field>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setS3DialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createS3Mutation.isPending}>
                {createS3Mutation.isPending && <Loader2 className="size-4 animate-spin" />}
                Test &amp; Connect
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Rename dialog */}
      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename connection</DialogTitle>
            <DialogDescription>
              Update the display name for this connection inside DockMore.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void renameForm.handleSubmit();
            }}
            className="space-y-4"
          >
            <renameForm.Field
              name="name"
              validators={{
                onChange: ({ value }) =>
                  !value.trim() ? "Connection name is required" : undefined,
              }}
            >
              {(field) => (
                <div className="space-y-1.5">
                  <Label htmlFor="rename-conn">Connection name</Label>
                  <Input
                    id="rename-conn"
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
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Disconnect confirmation dialog */}
      <AlertDialog
        open={Boolean(disconnectTarget)}
        onOpenChange={(open) => !open && setDisconnectTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect &ldquo;{disconnectTarget?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the connection credentials and DockMore&apos;s cached metadata index.{" "}
              <strong>None of your files in the cloud provider will be deleted.</strong>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => disconnectTarget && disconnectMutation.mutate(disconnectTarget.id)}
              disabled={disconnectMutation.isPending}
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
