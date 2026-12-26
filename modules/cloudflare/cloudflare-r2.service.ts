import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import type mongoose from "mongoose";
import { type AuthInstance, getAuth } from "@/lib/auth/auth";
import {
  type CloudflareOAuthClientConfig,
  resolveCloudflareR2OAuthClient,
} from "@/lib/auth/oauth-config";
import { CLOUDFLARE_R2_BETTER_AUTH_PROVIDER_ID } from "@/lib/auth/storage-oauth-providers";
import { connectDB } from "@/lib/db/mongoose";
import { ProviderError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { recordActivity } from "@/modules/activity/activity.service";
import { createOrUpdateCloudflareR2OAuthConnection } from "@/modules/connections/connection.service";
import { runConnectionSync } from "@/modules/indexing/indexing.service";
import { createNotification } from "@/modules/notifications/notification.service";

const CLOUDFLARE_API_BASE = "https://api.cloudflare.com/client/v4";
const CLOUDFLARE_TOKEN_URL = "https://dash.cloudflare.com/oauth2/token";
const CLOUDFLARE_REVOKE_URL = "https://dash.cloudflare.com/oauth2/revoke";

export const CLOUDFLARE_R2_BUCKET_NAME_REGEX = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

export type CloudflareR2LocationHint = "wnam" | "enam" | "weur" | "eeur" | "apac" | "oc";
export type CloudflareR2StorageClass = "Standard" | "InfrequentAccess";
export type CloudflareR2Jurisdiction = "default" | "eu" | "fedramp";

export interface CloudflareAccountSummary {
  id: string;
  name: string;
  type?: string;
}

export interface CloudflareR2Bucket {
  name: string;
  creationDate?: string;
  location?: string;
  storageClass?: string;
  jurisdiction?: string;
}

export interface CloudflareR2BucketUsage {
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

export interface CloudflareR2BucketWithUsage extends CloudflareR2Bucket {
  usage?: CloudflareR2BucketUsage;
  usageError?: string;
  s3Endpoint: string;
}

export interface CloudflareR2UsageSummary {
  bucketCount: number;
  totalStorageBytes: number;
  totalObjectCount: number;
  totalStandardBytes: number;
  totalInfrequentAccessBytes: number;
}

export interface CloudflareOAuthStatus {
  configured: boolean;
  connected: boolean;
  betterAuthAccountId?: string;
  email?: string;
  accounts: CloudflareAccountSummary[];
  accountLoadError?: string;
}

export interface CreateCloudflareR2BucketInput {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  accountId: string;
  name: string;
  locationHint?: CloudflareR2LocationHint;
  storageClass?: CloudflareR2StorageClass;
  jurisdiction?: CloudflareR2Jurisdiction;
}

type AuthRuntimeContext = Awaited<AuthInstance["$context"]>;

function isEncryptedToken(value: string): boolean {
  if (value.startsWith("$ba$")) {
    return true;
  }
  return value.length % 2 === 0 && /^[0-9a-f]+$/i.test(value);
}

async function decryptToken(
  token: string | null | undefined,
  authCtx: AuthRuntimeContext,
): Promise<string | undefined> {
  if (!token) return undefined;
  if (!authCtx.options.account?.encryptOAuthTokens || !isEncryptedToken(token)) {
    return token;
  }
  return symmetricDecrypt({ key: authCtx.secretConfig, data: token });
}

async function encryptToken(
  token: string | undefined,
  authCtx: AuthRuntimeContext,
): Promise<string | undefined> {
  if (!token) return undefined;
  if (!authCtx.options.account?.encryptOAuthTokens) {
    return token;
  }
  return symmetricEncrypt({ key: authCtx.secretConfig, data: token });
}

function toSafeNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return 0;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  return 0;
}

export function parseCloudflareR2Usage(
  bucketName: string,
  raw: Record<string, unknown>,
): CloudflareR2BucketUsage {
  const payloadSizeBytes = toSafeNumber(raw.payloadSize);
  const metadataSizeBytes = toSafeNumber(raw.metadataSize);
  const objectCount = toSafeNumber(raw.objectCount);
  const uploadCount = toSafeNumber(raw.uploadCount);

  const infrequentAccessPayloadSizeBytes = toSafeNumber(raw.infrequentAccessPayloadSize);
  const infrequentAccessMetadataSizeBytes = toSafeNumber(raw.infrequentAccessMetadataSize);
  const infrequentAccessObjectCount = toSafeNumber(raw.infrequentAccessObjectCount);
  const infrequentAccessUploadCount = toSafeNumber(raw.infrequentAccessUploadCount);

  return {
    bucketName,
    asOf: typeof raw.end === "string" && raw.end.trim() ? raw.end.trim() : undefined,
    payloadSizeBytes,
    metadataSizeBytes,
    objectCount,
    uploadCount,
    infrequentAccessPayloadSizeBytes,
    infrequentAccessMetadataSizeBytes,
    infrequentAccessObjectCount,
    infrequentAccessUploadCount,
    totalStorageBytes:
      payloadSizeBytes +
      metadataSizeBytes +
      infrequentAccessPayloadSizeBytes +
      infrequentAccessMetadataSizeBytes,
    totalObjectCount: objectCount + infrequentAccessObjectCount,
  };
}

function encodeFormUrlComponent(value: string): string {
  return new URLSearchParams({ v: value }).toString().slice(2);
}

export function buildCloudflareTokenEndpointRequest(
  client: CloudflareOAuthClientConfig,
  params: Record<string, string>,
): { headers: Record<string, string>; body: URLSearchParams } {
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };
  const body = new URLSearchParams(params);

  if (client.tokenEndpointAuth.method === "none" || !client.clientSecret) {
    body.set("client_id", client.clientId);
  } else if (client.tokenEndpointAuth.method === "client_secret_basic") {
    const basicPayload = `${encodeFormUrlComponent(client.clientId)}:${encodeFormUrlComponent(client.clientSecret)}`;
    headers.Authorization = `Basic ${Buffer.from(basicPayload).toString("base64")}`;
  } else {
    body.set("client_id", client.clientId);
    body.set("client_secret", client.clientSecret);
  }

  return { headers, body };
}

export function isCloudflareOAuthConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return resolveCloudflareR2OAuthClient(env) !== null;
}

function assertValidCloudflareAccountId(accountId: string): string {
  const trimmed = accountId.trim();
  if (!/^[a-f0-9]{32}$/i.test(trimmed) && !/^[a-zA-Z0-9_-]{8,64}$/.test(trimmed)) {
    throw new ValidationError("Invalid Cloudflare account ID format");
  }
  return trimmed;
}

function assertValidR2BucketName(name: string): string {
  const normalized = name.trim().toLowerCase();
  if (!CLOUDFLARE_R2_BUCKET_NAME_REGEX.test(normalized)) {
    throw new ValidationError(
      "R2 bucket name must be 3-63 characters using lowercase letters, numbers, and hyphens",
    );
  }
  return normalized;
}

export function buildCloudflareR2S3Endpoint(accountId: string): string {
  return `https://${assertValidCloudflareAccountId(accountId)}.r2.cloudflarestorage.com`;
}

async function refreshCloudflareAccessToken(params: {
  refreshToken: string;
  accountId: string;
  authCtx: AuthRuntimeContext;
}): Promise<string> {
  const client = resolveCloudflareR2OAuthClient();
  if (!client) {
    throw new ProviderError("Cloudflare OAuth is not configured on the server", {
      code: "CLOUDFLARE_OAUTH_NOT_CONFIGURED",
      statusCode: 503,
    });
  }

  const { headers, body } = buildCloudflareTokenEndpointRequest(client, {
    grant_type: "refresh_token",
    refresh_token: params.refreshToken,
  });

  const res = await fetch(CLOUDFLARE_TOKEN_URL, {
    method: "POST",
    headers,
    body: body.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    throw new ProviderError("Cloudflare OAuth session expired. Please reconnect Cloudflare.", {
      code: "CLOUDFLARE_OAUTH_EXPIRED",
      statusCode: 401,
    });
  }

  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };

  if (!json.access_token) {
    throw new ProviderError("Cloudflare did not return a refreshed access token.", {
      code: "CLOUDFLARE_OAUTH_REFRESH_FAILED",
      statusCode: 401,
    });
  }

  const updatePayload: Record<string, unknown> = {
    accessToken: await encryptToken(json.access_token, params.authCtx),
  };
  if (json.refresh_token) {
    updatePayload.refreshToken = await encryptToken(json.refresh_token, params.authCtx);
  }
  if (typeof json.expires_in === "number" && Number.isFinite(json.expires_in)) {
    updatePayload.accessTokenExpiresAt = new Date(Date.now() + json.expires_in * 1000);
  }

  await params.authCtx.internalAdapter.updateAccount(params.accountId, updatePayload);
  return json.access_token;
}

export interface CloudflareOAuthTokenBundle {
  betterAuthAccountId: string;
  externalAccountId: string;
  accessToken: string;
  refreshToken?: string;
  expiryDate?: number;
  scope?: string;
  email?: string;
}

export async function getCloudflareOAuthTokenBundle(
  userId: string,
): Promise<CloudflareOAuthTokenBundle | null> {
  const auth = await getAuth();
  const authCtx = await auth.$context;
  const accounts = await authCtx.internalAdapter.findAccounts(userId);
  const matching = accounts
    .filter((acc) => acc.providerId === CLOUDFLARE_R2_BETTER_AUTH_PROVIDER_ID)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const account = matching[0];
  if (!account) {
    return null;
  }

  let accessToken = await decryptToken(account.accessToken, authCtx);
  const refreshToken = await decryptToken(account.refreshToken, authCtx);

  const expiresAtMs = account.accessTokenExpiresAt
    ? new Date(account.accessTokenExpiresAt).getTime()
    : undefined;
  const needsRefresh =
    !accessToken || (typeof expiresAtMs === "number" && expiresAtMs - Date.now() < 60_000);

  if (needsRefresh && refreshToken) {
    accessToken = await refreshCloudflareAccessToken({
      refreshToken,
      accountId: account.id,
      authCtx,
    });
  } else if (!refreshToken && typeof expiresAtMs === "number" && expiresAtMs <= Date.now()) {
    throw new ProviderError("Cloudflare OAuth session expired. Please reconnect Cloudflare.", {
      code: "CLOUDFLARE_OAUTH_EXPIRED",
      statusCode: 401,
    });
  }

  if (!accessToken) {
    throw new ProviderError("Cloudflare OAuth access token is missing. Please reconnect.", {
      code: "CLOUDFLARE_OAUTH_NOT_CONNECTED",
      statusCode: 401,
    });
  }

  return {
    betterAuthAccountId: account.id,
    externalAccountId: account.accountId,
    accessToken,
    refreshToken,
    expiryDate: expiresAtMs,
    scope: account.scope ?? undefined,
  };
}

async function getValidCloudflareOAuthToken(userId: string): Promise<{
  betterAuthAccountId: string;
  externalAccountId: string;
  accessToken: string;
} | null> {
  const bundle = await getCloudflareOAuthTokenBundle(userId);
  if (!bundle) return null;
  return {
    betterAuthAccountId: bundle.betterAuthAccountId,
    externalAccountId: bundle.externalAccountId,
    accessToken: bundle.accessToken,
  };
}

async function cloudflareApiRequest<T>(params: {
  accessToken: string;
  path: string;
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
}): Promise<T> {
  const res = await fetch(`${CLOUDFLARE_API_BASE}${params.path}`, {
    method: params.method ?? "GET",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      ...(params.body ? { "Content-Type": "application/json" } : {}),
      ...params.headers,
    },
    ...(params.body ? { body: JSON.stringify(params.body) } : {}),
    signal: AbortSignal.timeout(20_000),
  });

  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    errors?: Array<{ code?: number; message?: string }>;
    result?: T;
  } | null;

  if (!res.ok || !json?.success) {
    const firstMsg = json?.errors?.[0]?.message;
    const statusCode =
      res.status === 401 || res.status === 403 ? 401 : res.status >= 400 ? res.status : 502;
    throw new ProviderError(firstMsg || `Cloudflare API request failed (${res.status})`, {
      code: res.status === 401 ? "CLOUDFLARE_OAUTH_EXPIRED" : "CLOUDFLARE_API_ERROR",
      statusCode,
    });
  }

  return json.result as T;
}

export async function getCloudflareOAuthStatus(userId: string): Promise<CloudflareOAuthStatus> {
  const configured = isCloudflareOAuthConfigured();
  const tokenInfo = await getValidCloudflareOAuthToken(userId).catch((error) => {
    logger.warn("Failed to resolve Cloudflare OAuth token during status check", { userId, error });
    return null;
  });

  if (!tokenInfo) {
    return {
      configured,
      connected: false,
      accounts: [],
    };
  }

  let email: string | undefined;
  let accounts: CloudflareAccountSummary[] = [];
  let accountLoadError: string | undefined;

  try {
    const [userRes, accountsRes] = await Promise.all([
      cloudflareApiRequest<{ email?: string }>({
        accessToken: tokenInfo.accessToken,
        path: "/user",
      }).catch(() => null),
      cloudflareApiRequest<Array<{ id: string; name: string; type?: string }>>({
        accessToken: tokenInfo.accessToken,
        path: "/accounts?per_page=50",
      }),
    ]);

    email = userRes?.email?.trim();
    accounts = Array.isArray(accountsRes)
      ? accountsRes.map((acc) => ({
          id: acc.id,
          name: acc.name,
          type: acc.type,
        }))
      : [];
  } catch (error) {
    accountLoadError =
      error instanceof Error ? error.message : "Could not load Cloudflare accounts";
  }

  return {
    configured,
    connected: true,
    betterAuthAccountId: tokenInfo.betterAuthAccountId,
    email,
    accounts,
    accountLoadError,
  };
}

export async function disconnectCloudflareOAuth(userId: string): Promise<{ disconnected: true }> {
  const auth = await getAuth();
  const authCtx = await auth.$context;
  const accounts = await authCtx.internalAdapter.findAccounts(userId);
  const matching = accounts.filter(
    (acc) => acc.providerId === CLOUDFLARE_R2_BETTER_AUTH_PROVIDER_ID,
  );

  const client = resolveCloudflareR2OAuthClient();

  for (const account of matching) {
    try {
      const token =
        (await decryptToken(account.refreshToken, authCtx)) ??
        (await decryptToken(account.accessToken, authCtx));
      if (token && client) {
        const { headers, body } = buildCloudflareTokenEndpointRequest(client, { token });
        await fetch(CLOUDFLARE_REVOKE_URL, {
          method: "POST",
          headers,
          body: body.toString(),
          signal: AbortSignal.timeout(10_000),
        }).catch(() => undefined);
      }
    } catch {
      // Best-effort revocation
    }
    await authCtx.internalAdapter.deleteAccount(account.id);
  }

  return { disconnected: true };
}

async function requireCloudflareAccessToken(userId: string): Promise<string> {
  const tokenInfo = await getValidCloudflareOAuthToken(userId);
  if (!tokenInfo) {
    throw new ValidationError(
      "Connect your Cloudflare account via OAuth first.",
      undefined,
      "CLOUDFLARE_OAUTH_NOT_CONNECTED",
    );
  }
  return tokenInfo.accessToken;
}

export async function getCloudflareR2BucketUsage(
  userId: string,
  accountId: string,
  bucketName: string,
): Promise<CloudflareR2BucketUsage> {
  const validAccountId = assertValidCloudflareAccountId(accountId);
  const validBucketName = assertValidR2BucketName(bucketName);
  const accessToken = await requireCloudflareAccessToken(userId);

  const raw = await cloudflareApiRequest<Record<string, unknown>>({
    accessToken,
    path: `/accounts/${encodeURIComponent(validAccountId)}/r2/buckets/${encodeURIComponent(validBucketName)}/usage`,
  });

  return parseCloudflareR2Usage(validBucketName, raw ?? {});
}

export async function listCloudflareR2Buckets(
  userId: string,
  accountId: string,
  options?: { includeUsage?: boolean },
): Promise<{
  accountId: string;
  s3Endpoint: string;
  buckets: CloudflareR2BucketWithUsage[];
  summary: CloudflareR2UsageSummary;
}> {
  const validAccountId = assertValidCloudflareAccountId(accountId);
  const accessToken = await requireCloudflareAccessToken(userId);
  const s3Endpoint = buildCloudflareR2S3Endpoint(validAccountId);

  const rawResult = await cloudflareApiRequest<
    | {
        buckets?: Array<{
          name: string;
          creation_date?: string;
          location?: string;
          storage_class?: string;
          jurisdiction?: string;
        }>;
      }
    | Array<{
        name: string;
        creation_date?: string;
        location?: string;
        storage_class?: string;
        jurisdiction?: string;
      }>
  >({
    accessToken,
    path: `/accounts/${encodeURIComponent(validAccountId)}/r2/buckets`,
  });

  const rawList = Array.isArray(rawResult) ? rawResult : (rawResult?.buckets ?? []);
  const buckets: CloudflareR2BucketWithUsage[] = rawList.map((item) => ({
    name: item.name,
    creationDate: item.creation_date,
    location: item.location,
    storageClass: item.storage_class,
    jurisdiction: item.jurisdiction,
    s3Endpoint,
  }));

  if (options?.includeUsage && buckets.length > 0) {
    const concurrency = 4;
    for (let i = 0; i < buckets.length; i += concurrency) {
      const slice = buckets.slice(i, i + concurrency);
      await Promise.all(
        slice.map(async (bucket) => {
          try {
            const rawUsage = await cloudflareApiRequest<Record<string, unknown>>({
              accessToken,
              path: `/accounts/${encodeURIComponent(validAccountId)}/r2/buckets/${encodeURIComponent(bucket.name)}/usage`,
            });
            bucket.usage = parseCloudflareR2Usage(bucket.name, rawUsage ?? {});
          } catch (error) {
            bucket.usageError =
              error instanceof Error ? error.message : "Failed to load bucket usage";
          }
        }),
      );
    }
  }

  let totalStorageBytes = 0;
  let totalObjectCount = 0;
  let totalStandardBytes = 0;
  let totalInfrequentAccessBytes = 0;

  for (const bucket of buckets) {
    if (bucket.usage) {
      totalStorageBytes += bucket.usage.totalStorageBytes;
      totalObjectCount += bucket.usage.totalObjectCount;
      totalStandardBytes += bucket.usage.payloadSizeBytes + bucket.usage.metadataSizeBytes;
      totalInfrequentAccessBytes +=
        bucket.usage.infrequentAccessPayloadSizeBytes +
        bucket.usage.infrequentAccessMetadataSizeBytes;
    }
  }

  return {
    accountId: validAccountId,
    s3Endpoint,
    buckets,
    summary: {
      bucketCount: buckets.length,
      totalStorageBytes,
      totalObjectCount,
      totalStandardBytes,
      totalInfrequentAccessBytes,
    },
  };
}

export async function createCloudflareR2Bucket(input: CreateCloudflareR2BucketInput): Promise<{
  bucket: CloudflareR2Bucket;
  s3Endpoint: string;
}> {
  await connectDB();
  const validAccountId = assertValidCloudflareAccountId(input.accountId);
  const validName = assertValidR2BucketName(input.name);
  const accessToken = await requireCloudflareAccessToken(input.userId);

  const payload: Record<string, string> = {
    name: validName,
  };
  if (input.locationHint) {
    payload.locationHint = input.locationHint;
  }
  if (input.storageClass) {
    payload.storageClass = input.storageClass;
  }

  const headers: Record<string, string> = {};
  if (input.jurisdiction && input.jurisdiction !== "default") {
    headers["cf-r2-jurisdiction"] = input.jurisdiction;
  }

  const created = await cloudflareApiRequest<{
    name?: string;
    creation_date?: string;
    location?: string;
    storage_class?: string;
    jurisdiction?: string;
  }>({
    accessToken,
    method: "POST",
    path: `/accounts/${encodeURIComponent(validAccountId)}/r2/buckets`,
    body: payload,
    headers,
  });

  const bucket: CloudflareR2Bucket = {
    name: created?.name ?? validName,
    creationDate: created?.creation_date,
    location: created?.location ?? input.locationHint,
    storageClass: created?.storage_class ?? input.storageClass ?? "Standard",
    jurisdiction: created?.jurisdiction ?? input.jurisdiction ?? "default",
  };

  await Promise.all([
    recordActivity({
      userId: input.userId,
      workspaceId: input.workspaceId,
      action: "cloudflare.r2.bucket.create",
      resourceType: "connection",
      resourceId: `${validAccountId}:${bucket.name}`,
      resourceName: bucket.name,
      status: "success",
      details: {
        accountId: validAccountId,
        location: bucket.location,
        storageClass: bucket.storageClass,
        jurisdiction: bucket.jurisdiction,
      },
    }),
    createNotification({
      ownerId: input.userId,
      workspaceId: input.workspaceId,
      type: "cloudflare_r2_bucket_created",
      title: `Created R2 bucket "${bucket.name}"`,
      message:
        "Bucket created in Cloudflare R2. Connect it to DockMore Explorer with an R2 S3 API token to browse and transfer files.",
      severity: "success",
      actionUrl: "/connections",
    }),
  ]).catch(() => undefined);

  return {
    bucket,
    s3Endpoint: buildCloudflareR2S3Endpoint(validAccountId),
  };
}

export async function connectCloudflareR2BucketViaOAuth(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  accountId: string;
  bucket: string;
  jurisdiction?: CloudflareR2Jurisdiction;
  name?: string;
}) {
  const validAccountId = assertValidCloudflareAccountId(params.accountId);
  const validBucket = assertValidR2BucketName(params.bucket);
  const bundle = await getCloudflareOAuthTokenBundle(params.userId);
  if (!bundle) {
    throw new ValidationError(
      "Connect your Cloudflare account via OAuth first.",
      undefined,
      "CLOUDFLARE_OAUTH_NOT_CONNECTED",
    );
  }

  let email: string | undefined;
  try {
    const userRes = await cloudflareApiRequest<{ email?: string }>({
      accessToken: bundle.accessToken,
      path: "/user",
    });
    email = userRes?.email?.trim();
  } catch {
    email = undefined;
  }

  const endpoint = buildCloudflareR2S3Endpoint(validAccountId);
  const { connection, testResult } = await createOrUpdateCloudflareR2OAuthConnection({
    userId: params.userId,
    workspaceId: params.workspaceId,
    accountId: validAccountId,
    bucket: validBucket,
    jurisdiction: params.jurisdiction ?? "default",
    endpoint,
    name: params.name,
    betterAuthAccountId: bundle.betterAuthAccountId,
    credentials: {
      accessToken: bundle.accessToken,
      refreshToken: bundle.refreshToken,
      expiryDate: bundle.expiryDate,
      scope: bundle.scope,
      email,
    },
  });

  // Trigger an immediate best-effort metadata sync so bucket files appear in Dashboard & All Files right away.
  await runConnectionSync({
    userId: params.userId,
    workspaceId: params.workspaceId,
    connectionId: connection.id,
    mode: "manual",
  }).catch((error) => {
    logger.warn("Initial R2 OAuth bucket sync failed", {
      connectionId: connection.id,
      bucket: validBucket,
      error,
    });
  });

  return { connection, testResult };
}
