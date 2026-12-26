import { Readable } from "node:stream";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import {
  type CloudflareOAuthClientConfig,
  resolveCloudflareR2OAuthClient,
} from "@/lib/auth/oauth-config";
import { NotFoundError, ProviderError, ValidationError } from "@/lib/errors";
import type {
  ConnectionTestResult,
  DownloadAccessResult,
  DownloadStreamResult,
  ListFilesOptions,
  ListFilesResult,
  ProviderCapabilities,
  ProviderFile,
  QuotaInfo,
  StorageProviderAdapter,
  UploadInitOptions,
  UploadInitResult,
} from "@/providers/contracts/storage-provider";

const CLOUDFLARE_API_BASE = "https://api.cloudflare.com/client/v4";
const CLOUDFLARE_TOKEN_URL = "https://dash.cloudflare.com/oauth2/token";
const MAX_DELETE_PAGES = 100;

export const CLOUDFLARE_R2_OAUTH_CAPABILITIES: ProviderCapabilities = {
  supportsFolders: true,
  supportsMultipartUpload: false,
  supportsResumableUpload: false,
  supportsNativeCopy: true,
  supportsMove: true,
  supportsSearch: false,
  supportsWebhooks: false,
  supportsSharing: false,
  supportsQuota: true,
};

export interface CloudflareR2OAuthCredentials {
  accessToken?: string;
  refreshToken?: string;
  expiryDate?: number;
  scope?: string;
  tokenType?: string;
  email?: string;
}

export interface CloudflareR2OAuthConfig {
  accountId: string;
  bucket: string;
  jurisdiction?: string;
}

interface CloudflareR2ObjectEntry {
  key: string;
  size?: number;
  etag?: string;
  last_modified?: string;
  http_metadata?: {
    contentType?: string;
    content_type?: string;
  };
}

interface CloudflareApiEnvelope<T> {
  success?: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: T;
  result_info?: {
    cursor?: string;
    is_truncated?: boolean;
    delimited?: string[];
  };
}

function toSafeNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, value);
  }
  if (typeof value === "string") {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  return 0;
}

function encodeFormUrlComponent(value: string): string {
  return new URLSearchParams({ v: value }).toString().slice(2);
}

function buildTokenEndpointRequest(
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
    const payload = `${encodeFormUrlComponent(client.clientId)}:${encodeFormUrlComponent(client.clientSecret)}`;
    headers.Authorization = `Basic ${Buffer.from(payload).toString("base64")}`;
  } else {
    body.set("client_id", client.clientId);
    body.set("client_secret", client.clientSecret);
  }

  return { headers, body };
}

/**
 * Encodes each segment of an R2 object key while preserving literal `/` separators,
 * as required by Cloudflare's REST v4 `/objects/{key}` endpoints.
 */
export function encodeCloudflareR2ObjectKey(key: string): string {
  const stripped = key.replace(/^\/+/, "");
  if (!stripped) return "";
  return stripped
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function normalizePrefix(parentId?: string): string {
  if (!parentId || parentId === "/" || parentId === "root") {
    return "";
  }
  const stripped = parentId.replace(/^\/+/, "");
  if (!stripped) return "";
  return stripped.endsWith("/") ? stripped : `${stripped}/`;
}

function getParentPrefixFromKey(key: string): string | undefined {
  const trimmed = key.replace(/\/+$/, "");
  const lastSlash = trimmed.lastIndexOf("/");
  if (lastSlash === -1) return undefined;
  return trimmed.slice(0, lastSlash + 1);
}

function getDisplayNameFromKey(key: string): string {
  const trimmed = key.replace(/\/+$/, "");
  const lastSlash = trimmed.lastIndexOf("/");
  return lastSlash === -1 ? trimmed : trimmed.slice(lastSlash + 1);
}

function mapObjectToProviderFile(obj: CloudflareR2ObjectEntry): ProviderFile {
  const isFolder = obj.key.endsWith("/");
  const mimeType =
    obj.http_metadata?.contentType ??
    obj.http_metadata?.content_type ??
    (isFolder ? undefined : "application/octet-stream");
  const modifiedAt = obj.last_modified ? new Date(obj.last_modified) : undefined;

  return {
    providerFileId: obj.key,
    parentId: getParentPrefixFromKey(obj.key),
    name: getDisplayNameFromKey(obj.key),
    mimeType,
    size: isFolder ? 0 : typeof obj.size === "number" ? obj.size : 0,
    isFolder,
    modifiedAt: modifiedAt && !Number.isNaN(modifiedAt.getTime()) ? modifiedAt : undefined,
    etag: obj.etag?.replace(/"/g, ""),
  };
}

function mapPrefixToFolder(prefix: string): ProviderFile {
  return {
    providerFileId: prefix,
    parentId: getParentPrefixFromKey(prefix),
    name: getDisplayNameFromKey(prefix),
    isFolder: true,
    size: 0,
  };
}

async function readStreamToBuffer(input: Readable | Buffer): Promise<Buffer> {
  if (Buffer.isBuffer(input)) {
    return input;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of input) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export class CloudflareR2OAuthAdapter implements StorageProviderAdapter {
  public readonly provider = "cloudflare_r2" as const;
  public readonly capabilities: ProviderCapabilities = CLOUDFLARE_R2_OAUTH_CAPABILITIES;

  private credentials: CloudflareR2OAuthCredentials;
  private readonly config: CloudflareR2OAuthConfig;
  private readonly onTokensRefreshed?: (
    updated: CloudflareR2OAuthCredentials,
  ) => Promise<void> | void;
  private refreshPromise: Promise<string> | null = null;

  constructor(
    credentials: CloudflareR2OAuthCredentials,
    config: CloudflareR2OAuthConfig,
    options?: {
      onTokensRefreshed?: (updated: CloudflareR2OAuthCredentials) => Promise<void> | void;
    },
  ) {
    this.credentials = { ...credentials };
    this.config = config;
    this.onTokensRefreshed = options?.onTokensRefreshed;
  }

  private get bucketBasePath(): string {
    return `/accounts/${encodeURIComponent(this.config.accountId)}/r2/buckets/${encodeURIComponent(this.config.bucket)}`;
  }

  private get jurisdictionHeaders(): Record<string, string> {
    if (this.config.jurisdiction && this.config.jurisdiction !== "default") {
      return { "cf-r2-jurisdiction": this.config.jurisdiction };
    }
    return {};
  }

  private async refreshAccessToken(): Promise<string> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    const executeRefresh = async (): Promise<string> => {
      if (!this.credentials.refreshToken) {
        throw new ProviderError("Cloudflare OAuth session expired. Please reconnect Cloudflare.", {
          code: "CLOUDFLARE_OAUTH_EXPIRED",
          statusCode: 401,
        });
      }

      const client = resolveCloudflareR2OAuthClient();
      if (!client) {
        throw new ProviderError("Cloudflare OAuth is not configured on the server.", {
          code: "CLOUDFLARE_OAUTH_NOT_CONFIGURED",
          statusCode: 503,
        });
      }

      const { headers, body } = buildTokenEndpointRequest(client, {
        grant_type: "refresh_token",
        refresh_token: this.credentials.refreshToken,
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
        scope?: string;
        token_type?: string;
      };

      if (!json.access_token) {
        throw new ProviderError("Cloudflare did not return a refreshed access token.", {
          code: "CLOUDFLARE_OAUTH_REFRESH_FAILED",
          statusCode: 401,
        });
      }

      const updated: CloudflareR2OAuthCredentials = {
        ...this.credentials,
        accessToken: json.access_token,
        ...(json.refresh_token ? { refreshToken: json.refresh_token } : {}),
        ...(typeof json.expires_in === "number" && Number.isFinite(json.expires_in)
          ? { expiryDate: Date.now() + json.expires_in * 1000 }
          : {}),
        ...(json.scope ? { scope: json.scope } : {}),
        ...(json.token_type ? { tokenType: json.token_type } : {}),
      };
      this.credentials = updated;

      if (this.onTokensRefreshed) {
        await this.onTokensRefreshed(updated);
      }

      return json.access_token;
    };

    this.refreshPromise = executeRefresh().finally(() => {
      this.refreshPromise = null;
    });

    return this.refreshPromise;
  }

  private async getValidAccessToken(forceRefresh = false): Promise<string> {
    const expiresAt = this.credentials.expiryDate;
    const isExpiring = typeof expiresAt === "number" && expiresAt - Date.now() < 60_000;

    if (forceRefresh || !this.credentials.accessToken || isExpiring) {
      if (this.credentials.refreshToken) {
        return this.refreshAccessToken();
      }
      if (
        forceRefresh ||
        !this.credentials.accessToken ||
        (typeof expiresAt === "number" && expiresAt <= Date.now())
      ) {
        throw new ProviderError("Cloudflare OAuth session expired. Please reconnect Cloudflare.", {
          code: "CLOUDFLARE_OAUTH_EXPIRED",
          statusCode: 401,
        });
      }
    }

    return this.credentials.accessToken;
  }

  private async fetchWithAuth(
    path: string,
    init: RequestInit = {},
    allowRetry = true,
  ): Promise<Response> {
    const token = await this.getValidAccessToken(false);
    const res = await fetch(`${CLOUDFLARE_API_BASE}${path}`, {
      ...init,
      headers: {
        ...this.jurisdictionHeaders,
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
      signal: init.signal ?? AbortSignal.timeout(30_000),
    });

    if (res.status === 401 && allowRetry && this.credentials.refreshToken) {
      const refreshedToken = await this.refreshAccessToken();
      return fetch(`${CLOUDFLARE_API_BASE}${path}`, {
        ...init,
        headers: {
          ...this.jurisdictionHeaders,
          ...(init.headers ?? {}),
          Authorization: `Bearer ${refreshedToken}`,
        },
        signal: init.signal ?? AbortSignal.timeout(30_000),
      });
    }

    return res;
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<CloudflareApiEnvelope<T>> {
    const res = await this.fetchWithAuth(path, init);
    const json = (await res.json().catch(() => null)) as CloudflareApiEnvelope<T> | null;

    if (!res.ok || !json?.success) {
      const message = json?.errors?.[0]?.message || `Cloudflare R2 API error (${res.status})`;
      if (res.status === 404) {
        throw new NotFoundError(message);
      }
      const statusCode =
        res.status === 401 || res.status === 403
          ? res.status
          : res.status >= 400
            ? res.status
            : 502;
      throw new ProviderError(message, {
        code: res.status === 401 ? "CLOUDFLARE_OAUTH_EXPIRED" : "CLOUDFLARE_R2_API_ERROR",
        statusCode,
      });
    }

    return json;
  }

  async testConnection(): Promise<ConnectionTestResult> {
    const quota = await this.getQuota();
    return {
      ok: true,
      message: `Connected to Cloudflare R2 bucket "${this.config.bucket}" via OAuth.`,
      accountLabel: this.credentials.email ?? this.config.bucket,
      quota,
    };
  }

  async getQuota(): Promise<QuotaInfo> {
    const envelope = await this.requestJson<Record<string, unknown>>(
      `${this.bucketBasePath}/usage`,
    );
    const raw = envelope.result ?? {};
    const usedBytes =
      toSafeNumber(raw.payloadSize) +
      toSafeNumber(raw.metadataSize) +
      toSafeNumber(raw.infrequentAccessPayloadSize) +
      toSafeNumber(raw.infrequentAccessMetadataSize);

    // R2 has no fixed capacity ceiling, so honestly expose usedBytes only.
    return {
      available: true,
      usedBytes,
    };
  }

  async listFiles(options: ListFilesOptions = {}): Promise<ListFilesResult> {
    const prefix = normalizePrefix(options.parentId);
    const perPage = Math.min(Math.max(options.pageSize ?? 100, 1), 1000);
    const params = new URLSearchParams();
    params.set("per_page", String(perPage));
    if (prefix) {
      params.set("prefix", prefix);
    }
    if (!options.recursive) {
      params.set("delimiter", "/");
    }
    if (options.pageToken) {
      params.set("cursor", options.pageToken);
    }

    const envelope = await this.requestJson<
      CloudflareR2ObjectEntry[] | { objects?: CloudflareR2ObjectEntry[] }
    >(`${this.bucketBasePath}/objects?${params.toString()}`);

    const rawResult = envelope.result;
    const objects = Array.isArray(rawResult) ? rawResult : (rawResult?.objects ?? []);
    const delimited = envelope.result_info?.delimited ?? [];

    const items: ProviderFile[] = [];
    const seen = new Set<string>();

    for (const folderPrefix of delimited) {
      if (!folderPrefix || folderPrefix === prefix || seen.has(folderPrefix)) continue;
      seen.add(folderPrefix);
      items.push(mapPrefixToFolder(folderPrefix));
    }

    for (const obj of objects) {
      if (!obj?.key || obj.key === prefix || seen.has(obj.key)) continue;
      seen.add(obj.key);
      items.push(mapObjectToProviderFile(obj));
    }

    const nextPageToken =
      envelope.result_info?.is_truncated && envelope.result_info.cursor
        ? envelope.result_info.cursor
        : undefined;

    return { items, nextPageToken };
  }

  async getMetadata(providerFileId: string): Promise<ProviderFile> {
    const key = providerFileId.replace(/^\/+/, "");
    if (!key) {
      throw new ValidationError("Object key is required");
    }
    if (key.endsWith("/")) {
      return mapPrefixToFolder(key);
    }

    const params = new URLSearchParams({ prefix: key, per_page: "10" });
    const envelope = await this.requestJson<
      CloudflareR2ObjectEntry[] | { objects?: CloudflareR2ObjectEntry[] }
    >(`${this.bucketBasePath}/objects?${params.toString()}`);

    const rawResult = envelope.result;
    const objects = Array.isArray(rawResult) ? rawResult : (rawResult?.objects ?? []);
    const match = objects.find((obj) => obj.key === key);
    if (!match) {
      throw new NotFoundError(`Object "${key}" not found in R2 bucket "${this.config.bucket}"`);
    }
    return mapObjectToProviderFile(match);
  }

  async createFolder(name: string, parentId?: string): Promise<ProviderFile> {
    const trimmed = name.trim().replace(/^\/+|\/+$/g, "");
    if (!trimmed) {
      throw new ValidationError("Folder name is required");
    }
    const prefix = normalizePrefix(parentId);
    const folderKey = `${prefix}${trimmed}/`;

    await this.requestJson(
      `${this.bucketBasePath}/objects/${encodeCloudflareR2ObjectKey(folderKey)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/x-directory" },
        body: new Uint8Array(0),
      },
    );

    return mapPrefixToFolder(folderKey);
  }

  async initUpload(options: UploadInitOptions): Promise<UploadInitResult> {
    const prefix = normalizePrefix(options.parentId);
    const targetKey = `${prefix}${options.fileName}`;
    // OAuth tokens stay strictly server-side; never expose bearer tokens to browser uploads.
    return {
      strategy: "server",
      providerFileId: targetKey,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    };
  }

  async uploadStream(options: {
    parentId?: string;
    fileName: string;
    mimeType: string;
    size?: number;
    stream: Readable | Buffer;
    onProgress?: (transferredBytes: number) => void;
  }): Promise<ProviderFile> {
    const prefix = normalizePrefix(options.parentId);
    const key = `${prefix}${options.fileName}`;
    const body = await readStreamToBuffer(options.stream);
    const contentType = options.mimeType || "application/octet-stream";

    await this.requestJson(`${this.bucketBasePath}/objects/${encodeCloudflareR2ObjectKey(key)}`, {
      method: "PUT",
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(body.byteLength),
      },
      body: new Uint8Array(body),
    });

    options.onProgress?.(body.byteLength);

    return {
      providerFileId: key,
      parentId: getParentPrefixFromKey(key),
      name: options.fileName,
      mimeType: contentType,
      size: body.byteLength,
      isFolder: false,
      modifiedAt: new Date(),
    };
  }

  async getDownloadAccess(providerFileId: string): Promise<DownloadAccessResult> {
    const streamResult = await this.downloadStream(providerFileId);
    return { mode: "stream", streamResult };
  }

  async downloadStream(providerFileId: string): Promise<DownloadStreamResult> {
    const key = providerFileId.replace(/^\/+/, "");
    if (!key || key.endsWith("/")) {
      throw new ValidationError("Cannot download a folder or empty key");
    }

    const res = await this.fetchWithAuth(
      `${this.bucketBasePath}/objects/${encodeCloudflareR2ObjectKey(key)}`,
      { method: "GET" },
    );

    if (!res.ok) {
      if (res.status === 404) {
        throw new NotFoundError(`Object "${key}" not found in R2 bucket "${this.config.bucket}"`);
      }
      const errJson = (await res.json().catch(() => null)) as {
        errors?: Array<{ message?: string }>;
      } | null;
      throw new ProviderError(
        errJson?.errors?.[0]?.message || `Failed to download "${key}" (${res.status})`,
        {
          code: res.status === 401 ? "CLOUDFLARE_OAUTH_EXPIRED" : "CLOUDFLARE_R2_DOWNLOAD_ERROR",
          statusCode: res.status,
        },
      );
    }

    if (!res.body) {
      throw new ProviderError("Cloudflare R2 download response contained no stream body", {
        code: "CLOUDFLARE_R2_DOWNLOAD_ERROR",
        statusCode: 502,
      });
    }

    const contentLengthHeader = res.headers.get("content-length");
    const size = contentLengthHeader ? Number(contentLengthHeader) : undefined;

    return {
      stream: Readable.fromWeb(res.body as unknown as NodeWebReadableStream),
      name: getDisplayNameFromKey(key),
      mimeType: res.headers.get("content-type") ?? "application/octet-stream",
      size: typeof size === "number" && Number.isFinite(size) ? size : undefined,
      etag: res.headers.get("etag")?.replace(/"/g, ""),
    };
  }

  async deleteItem(providerFileId: string): Promise<void> {
    const key = providerFileId.replace(/^\/+/, "");
    if (!key) {
      throw new ValidationError("Object key is required");
    }

    if (key.endsWith("/")) {
      let pageToken: string | undefined;
      let pages = 0;
      const keysToDelete: string[] = [];

      do {
        const listed = await this.listFiles({
          parentId: key,
          recursive: true,
          pageSize: 1000,
          pageToken,
        });
        for (const item of listed.items) {
          keysToDelete.push(item.providerFileId);
        }
        pageToken = listed.nextPageToken;
        pages += 1;
      } while (pageToken && pages < MAX_DELETE_PAGES);

      if (!keysToDelete.includes(key)) {
        keysToDelete.push(key);
      }

      for (const target of keysToDelete) {
        await this.requestJson(
          `${this.bucketBasePath}/objects/${encodeCloudflareR2ObjectKey(target)}`,
          { method: "DELETE" },
        ).catch((err) => {
          if (target === key && err instanceof NotFoundError) {
            return;
          }
          throw err;
        });
      }
      return;
    }

    await this.requestJson(`${this.bucketBasePath}/objects/${encodeCloudflareR2ObjectKey(key)}`, {
      method: "DELETE",
    });
  }

  async nativeCopy(
    sourceFileId: string,
    destinationParentId: string | undefined,
    destinationName: string,
  ): Promise<ProviderFile> {
    const downloaded = await this.downloadStream(sourceFileId);
    return this.uploadStream({
      parentId: destinationParentId,
      fileName: destinationName,
      mimeType: downloaded.mimeType,
      size: downloaded.size,
      stream: downloaded.stream,
    });
  }

  async renameItem(providerFileId: string, newName: string): Promise<ProviderFile> {
    const key = providerFileId.replace(/^\/+/, "");
    if (!key || key.endsWith("/")) {
      throw new ValidationError("Renaming folders is not supported on Cloudflare R2 REST API");
    }
    const parentId = getParentPrefixFromKey(key);
    const copied = await this.nativeCopy(key, parentId, newName);
    await this.getMetadata(copied.providerFileId);
    await this.deleteItem(key);
    return copied;
  }
}
