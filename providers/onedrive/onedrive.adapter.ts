import crypto from "node:crypto";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { NotFoundError, ProviderError, ValidationError } from "@/lib/errors";
import type {
  ChangesPageResult,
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

const GRAPH_API_BASE = "https://graph.microsoft.com/v1.0";
const ONEDRIVE_SIMPLE_UPLOAD_LIMIT = 4 * 1024 * 1024; // 4 MB Graph simple PUT cap
const ONEDRIVE_CHUNK_SIZE = 5 * 1024 * 1024; // 16 * 320 KiB (Graph requires 320 KiB multiples)

export const ONEDRIVE_SCOPES = ["Files.ReadWrite", "offline_access", "User.Read"];

export const ONEDRIVE_CAPABILITIES: ProviderCapabilities = {
  supportsFolders: true,
  supportsMultipartUpload: false,
  supportsResumableUpload: true,
  supportsNativeCopy: true,
  supportsMove: true,
  supportsSearch: true,
  supportsWebhooks: false,
  supportsSharing: false,
  supportsQuota: true,
};

export interface OneDriveCredentials {
  accessToken?: string;
  refreshToken: string;
  expiryDate?: number;
  scope?: string;
  tokenType?: string;
  email?: string;
  accountId?: string;
}

export interface OneDriveOAuthConfig {
  clientId: string;
  clientSecret: string;
  tenantId: string;
  redirectUri: string;
}

interface GraphDriveItem {
  id: string;
  name?: string;
  size?: number;
  eTag?: string;
  webUrl?: string;
  createdDateTime?: string;
  lastModifiedDateTime?: string;
  folder?: { childCount?: number };
  file?: {
    mimeType?: string;
    hashes?: {
      sha256Hash?: string;
      quickXorHash?: string;
    };
  };
  parentReference?: {
    id?: string;
    path?: string;
  };
  deleted?: { state?: string };
  root?: Record<string, unknown>;
}

function normalizeGraphItemId(id?: string): string {
  if (!id || id === "/" || id === "." || id === "root") {
    return "root";
  }
  const trimmed = id.trim();
  if (!trimmed || trimmed.includes("/") || trimmed.includes("\\") || trimmed === "..") {
    throw new ValidationError("Invalid OneDrive item ID");
  }
  return trimmed;
}

function assertSafeGraphUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ValidationError("Invalid OneDrive cursor URL");
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "graph.microsoft.com") {
    throw new ValidationError("Blocked unexpected OneDrive API URL");
  }
  return parsed.toString();
}

function mapDriveItem(item: GraphDriveItem, rootId?: string): ProviderFile {
  const isFolder = Boolean(item.folder || item.root);
  const rawParentId = item.parentReference?.id;
  const normalizedParentId =
    !rawParentId ||
    rawParentId === rootId ||
    item.parentReference?.path === "/drive/root:" ||
    item.parentReference?.path === "/drive/root"
      ? undefined
      : rawParentId;

  return {
    providerFileId: item.id,
    parentId: normalizedParentId,
    name: item.name ?? "Untitled",
    mimeType: isFolder ? undefined : item.file?.mimeType,
    size: isFolder ? undefined : item.size,
    isFolder,
    createdAt: item.createdDateTime ? new Date(item.createdDateTime) : undefined,
    modifiedAt: item.lastModifiedDateTime ? new Date(item.lastModifiedDateTime) : undefined,
    webUrl: item.webUrl,
    etag: item.eTag,
    checksum: item.file?.hashes?.sha256Hash ?? item.file?.hashes?.quickXorHash,
    trashed: Boolean(item.deleted),
  };
}

async function readStreamToBuffer(stream: Readable | Buffer): Promise<Buffer> {
  if (Buffer.isBuffer(stream)) return stream;
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export function getOneDriveOAuthConfig(redirectUriOverride?: string): OneDriveOAuthConfig {
  const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  const tenantId = process.env.MICROSOFT_TENANT_ID?.trim() || "common";
  const redirectUri =
    redirectUriOverride?.trim() ||
    process.env.MICROSOFT_REDIRECT_URI?.trim() ||
    `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/v1/connections/oauth/onedrive/callback`;

  if (!clientId || !clientSecret) {
    throw new ValidationError(
      "Microsoft OneDrive OAuth is not configured on this server (missing MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET)",
      undefined,
      "OAUTH_NOT_CONFIGURED",
    );
  }

  return { clientId, clientSecret, tenantId, redirectUri };
}

export function buildOneDriveAuthorizeUrl(params: {
  state: string;
  codeChallenge: string;
  redirectUri?: string;
}): string {
  const { clientId, tenantId, redirectUri } = getOneDriveOAuthConfig(params.redirectUri);
  const url = new URL(
    `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/authorize`,
  );
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", ONEDRIVE_SCOPES.join(" "));
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function exchangeOneDriveCodeForTokens(params: {
  code: string;
  codeVerifier: string;
  redirectUri?: string;
}): Promise<OneDriveCredentials> {
  const { clientId, clientSecret, tenantId, redirectUri } = getOneDriveOAuthConfig(
    params.redirectUri,
  );
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code: params.code,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: params.codeVerifier,
    scope: ONEDRIVE_SCOPES.join(" "),
  });

  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    },
  );

  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new ProviderError(
      tokenData.error_description || "Failed to exchange Microsoft OneDrive OAuth code",
      { code: "ONEDRIVE_OAUTH_EXCHANGE_FAILED", statusCode: 502 },
    );
  }

  if (!tokenData.refresh_token) {
    throw new ProviderError(
      "Microsoft did not return a refresh token. Ensure offline_access scope is granted and reconnect.",
      { code: "ONEDRIVE_NO_REFRESH_TOKEN", statusCode: 400 },
    );
  }

  let email: string | undefined;
  let accountId: string | undefined;
  const meRes = await fetch(`${GRAPH_API_BASE}/me?$select=id,mail,userPrincipalName`, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (meRes.ok) {
    const me = (await meRes.json().catch(() => ({}))) as {
      id?: string;
      mail?: string;
      userPrincipalName?: string;
    };
    accountId = me.id;
    email = me.mail || me.userPrincipalName;
  }

  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    expiryDate: tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : undefined,
    scope: tokenData.scope,
    tokenType: tokenData.token_type,
    email,
    accountId,
  };
}

export interface OneDriveAdapterOptions {
  onTokensRefreshed?: (updated: OneDriveCredentials) => Promise<void> | void;
}

export class OneDriveAdapter implements StorageProviderAdapter {
  public readonly provider = "onedrive" as const;
  public readonly capabilities: ProviderCapabilities = ONEDRIVE_CAPABILITIES;

  private credentials: OneDriveCredentials;
  private readonly options: OneDriveAdapterOptions;
  private refreshPromise: Promise<string> | null = null;
  private cachedRootId?: string;

  constructor(credentials: OneDriveCredentials, options: OneDriveAdapterOptions = {}) {
    if (!credentials.refreshToken) {
      throw new ValidationError("OneDrive connection is missing refresh token");
    }
    this.credentials = { ...credentials };
    this.options = options;
  }

  private isAccessTokenFresh(): boolean {
    if (!this.credentials.accessToken) return false;
    if (!this.credentials.expiryDate) return true;
    return this.credentials.expiryDate - Date.now() > 60_000;
  }

  private async ensureAccessToken(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.isAccessTokenFresh() && this.credentials.accessToken) {
      return this.credentials.accessToken;
    }

    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = (async () => {
      const { clientId, clientSecret, tenantId } = getOneDriveOAuthConfig();
      const body = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: this.credentials.refreshToken,
        grant_type: "refresh_token",
        scope: ONEDRIVE_SCOPES.join(" "),
      });

      const res = await fetch(
        `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body,
        },
      );

      const data = (await res.json().catch(() => ({}))) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string;
        token_type?: string;
        error_description?: string;
      };

      if (!res.ok || !data.access_token) {
        const statusCode = res.status === 400 || res.status === 401 ? 401 : 502;
        throw new ProviderError(
          data.error_description ||
            "OneDrive token refresh failed. Reauthorization may be required.",
          { code: "ONEDRIVE_TOKEN_REFRESH_FAILED", statusCode },
        );
      }

      const updated: OneDriveCredentials = {
        ...this.credentials,
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? this.credentials.refreshToken,
        expiryDate: data.expires_in ? Date.now() + data.expires_in * 1000 : undefined,
        scope: data.scope ?? this.credentials.scope,
        tokenType: data.token_type ?? this.credentials.tokenType,
      };
      this.credentials = updated;
      await this.options.onTokensRefreshed?.(updated);
      return updated.accessToken as string;
    })();

    try {
      return await this.refreshPromise;
    } finally {
      this.refreshPromise = null;
    }
  }

  private async request(
    pathOrUrl: string,
    init: RequestInit = {},
    retried = false,
  ): Promise<Response> {
    const token = await this.ensureAccessToken(false);
    const fullUrl = pathOrUrl.startsWith("https://")
      ? assertSafeGraphUrl(pathOrUrl)
      : `${GRAPH_API_BASE}${pathOrUrl}`;

    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);

    const res = await fetch(fullUrl, {
      ...init,
      headers,
    });

    if (res.status === 401 && !retried) {
      await this.ensureAccessToken(true);
      return this.request(pathOrUrl, init, true);
    }

    return res;
  }

  private async callJson<T>(
    pathOrUrl: string,
    init: RequestInit = {},
    fallbackError = "Microsoft Graph request failed",
  ): Promise<T> {
    const res = await this.request(pathOrUrl, init);
    const text = await res.text();
    const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};

    if (!res.ok) {
      this.throwMappedError(res.status, data, fallbackError);
    }

    return data as T;
  }

  private throwMappedError(
    status: number,
    payload: Record<string, unknown>,
    fallback: string,
  ): never {
    const graphError = payload.error as { code?: string; message?: string } | undefined;
    const message = graphError?.message || fallback;

    if (status === 404 || graphError?.code === "itemNotFound") {
      throw new NotFoundError("Requested OneDrive file or folder was not found");
    }
    if (status === 400 || status === 409) {
      throw new ValidationError(message);
    }
    if (status === 401 || status === 403) {
      throw new ProviderError("OneDrive authorization expired or missing permissions", {
        code: "ONEDRIVE_AUTH_FAILED",
        statusCode: 401,
      });
    }
    throw new ProviderError(message, {
      code: "ONEDRIVE_API_ERROR",
      statusCode: status >= 400 ? status : 502,
    });
  }

  private async getRootItemId(): Promise<string> {
    if (this.cachedRootId) return this.cachedRootId;
    const root = await this.callJson<{ id: string }>(
      "/me/drive/root?$select=id",
      { method: "GET" },
      "Failed to resolve OneDrive root folder ID",
    );
    this.cachedRootId = root.id;
    return root.id;
  }

  async testConnection(): Promise<ConnectionTestResult> {
    const driveData = await this.callJson<{
      id?: string;
      driveType?: string;
      owner?: { user?: { displayName?: string; email?: string } };
      quota?: { used?: number; total?: number; remaining?: number };
    }>("/me/drive", { method: "GET" }, "Failed to connect to Microsoft OneDrive");

    const label =
      driveData.owner?.user?.email ||
      driveData.owner?.user?.displayName ||
      this.credentials.email ||
      "Microsoft OneDrive";

    const usedBytes = typeof driveData.quota?.used === "number" ? driveData.quota.used : undefined;
    const totalBytes =
      typeof driveData.quota?.total === "number" ? driveData.quota.total : undefined;
    const freeBytes =
      typeof driveData.quota?.remaining === "number"
        ? driveData.quota.remaining
        : usedBytes !== undefined && totalBytes !== undefined
          ? Math.max(0, totalBytes - usedBytes)
          : undefined;

    return {
      ok: true,
      message: `Connected to Microsoft OneDrive (${label})`,
      accountLabel: label,
      quota: {
        available: usedBytes !== undefined,
        usedBytes,
        totalBytes,
        freeBytes,
      },
    };
  }

  async listFiles(options?: ListFilesOptions): Promise<ListFilesResult> {
    const pageSize = Math.min(Math.max(options?.pageSize ?? 100, 1), 999);
    const parentId = normalizeGraphItemId(options?.parentId);

    const url = options?.pageToken
      ? assertSafeGraphUrl(options.pageToken)
      : options?.recursive && parentId === "root"
        ? `/me/drive/root/delta?$top=${pageSize}`
        : parentId === "root"
          ? `/me/drive/root/children?$top=${pageSize}`
          : `/me/drive/items/${encodeURIComponent(parentId)}/children?$top=${pageSize}`;

    const data = await this.callJson<{
      value?: GraphDriveItem[];
      "@odata.nextLink"?: string;
    }>(url, { method: "GET" }, "Failed to list OneDrive files");

    const items = (data.value ?? [])
      .filter((item) => Boolean(item.id) && !item.deleted && !item.root)
      .map((item) => mapDriveItem(item, this.cachedRootId));

    return {
      items,
      nextPageToken: data["@odata.nextLink"] ?? undefined,
    };
  }

  async getMetadata(providerFileId: string): Promise<ProviderFile> {
    const id = normalizeGraphItemId(providerFileId);
    const path = id === "root" ? "/me/drive/root" : `/me/drive/items/${encodeURIComponent(id)}`;
    const item = await this.callJson<GraphDriveItem>(
      path,
      { method: "GET" },
      "Failed to fetch OneDrive item metadata",
    );
    return mapDriveItem(item, this.cachedRootId);
  }

  async createFolder(name: string, parentId?: string): Promise<ProviderFile> {
    const parent = normalizeGraphItemId(parentId);
    const path =
      parent === "root"
        ? "/me/drive/root/children"
        : `/me/drive/items/${encodeURIComponent(parent)}/children`;

    const item = await this.callJson<GraphDriveItem>(
      path,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          folder: {},
          "@microsoft.graph.conflictBehavior": "fail",
        }),
      },
      "Failed to create folder in OneDrive",
    );
    return mapDriveItem(item, this.cachedRootId);
  }

  async renameItem(providerFileId: string, newName: string): Promise<ProviderFile> {
    const id = normalizeGraphItemId(providerFileId);
    if (id === "root") {
      throw new ValidationError("Cannot rename OneDrive root folder");
    }
    const item = await this.callJson<GraphDriveItem>(
      `/me/drive/items/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      },
      "Failed to rename OneDrive item",
    );
    return mapDriveItem(item, this.cachedRootId);
  }

  async deleteItem(providerFileId: string): Promise<void> {
    const id = normalizeGraphItemId(providerFileId);
    if (id === "root") {
      throw new ValidationError("Cannot delete OneDrive root folder");
    }
    const res = await this.request(`/me/drive/items/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const text = await res.text();
      const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      this.throwMappedError(res.status, data, "Failed to delete OneDrive item");
    }
  }

  async initUpload(_options: UploadInitOptions): Promise<UploadInitResult> {
    // Keep OAuth credentials strictly server-side: OneDrive uploads stream through DockMore's authenticated API.
    return {
      strategy: "server",
      providerFileId: `pending:${crypto.randomUUID()}`,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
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
    const parent = normalizeGraphItemId(options.parentId);
    const cleanName = options.fileName.trim();
    if (!cleanName || cleanName.includes("/") || cleanName.includes("\\")) {
      throw new ValidationError("Invalid file name");
    }

    const buffer = await readStreamToBuffer(options.stream);
    const encodedName = encodeURIComponent(cleanName);

    if (buffer.length <= ONEDRIVE_SIMPLE_UPLOAD_LIMIT) {
      const path =
        parent === "root"
          ? `/me/drive/root:/${encodedName}:/content`
          : `/me/drive/items/${encodeURIComponent(parent)}:/${encodedName}:/content`;

      const item = await this.callJson<GraphDriveItem>(
        path,
        {
          method: "PUT",
          headers: {
            "Content-Type": options.mimeType || "application/octet-stream",
          },
          body: new Uint8Array(buffer),
        },
        "Failed to upload file to OneDrive",
      );
      options.onProgress?.(buffer.length);
      return mapDriveItem(item, this.cachedRootId);
    }

    const sessionPath =
      parent === "root"
        ? `/me/drive/root:/${encodedName}:/createUploadSession`
        : `/me/drive/items/${encodeURIComponent(parent)}:/${encodedName}:/createUploadSession`;

    const session = await this.callJson<{ uploadUrl: string }>(
      sessionPath,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: {
            "@microsoft.graph.conflictBehavior": "replace",
            name: cleanName,
          },
        }),
      },
      "Failed to start OneDrive resumable upload session",
    );

    const total = buffer.length;
    let offset = 0;
    let uploadedItem: GraphDriveItem | null = null;

    while (offset < total) {
      const endExclusive = Math.min(offset + ONEDRIVE_CHUNK_SIZE, total);
      const chunk = buffer.subarray(offset, endExclusive);
      const chunkRes = await fetch(session.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Length": String(chunk.length),
          "Content-Range": `bytes ${offset}-${endExclusive - 1}/${total}`,
        },
        body: new Uint8Array(chunk),
      });

      const text = await chunkRes.text();
      const chunkData = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      if (!chunkRes.ok && chunkRes.status !== 202) {
        this.throwMappedError(chunkRes.status, chunkData, "OneDrive chunk upload failed");
      }

      offset = endExclusive;
      options.onProgress?.(offset);

      if (chunkRes.status === 200 || chunkRes.status === 201) {
        uploadedItem = chunkData as unknown as GraphDriveItem;
      }
    }

    if (!uploadedItem) {
      throw new ProviderError("OneDrive upload session completed without item metadata", {
        code: "ONEDRIVE_UPLOAD_INCOMPLETE",
        statusCode: 502,
      });
    }

    return mapDriveItem(uploadedItem, this.cachedRootId);
  }

  async getDownloadAccess(providerFileId: string): Promise<DownloadAccessResult> {
    const streamResult = await this.downloadStream(providerFileId);
    return {
      mode: "stream",
      streamResult,
    };
  }

  async downloadStream(providerFileId: string): Promise<DownloadStreamResult> {
    const id = normalizeGraphItemId(providerFileId);
    if (id === "root") {
      throw new ValidationError("Cannot download OneDrive root folder");
    }

    const meta = await this.getMetadata(id);
    if (meta.isFolder) {
      throw new ValidationError("Cannot download a folder directly");
    }

    const res = await this.request(`/me/drive/items/${encodeURIComponent(id)}/content`, {
      method: "GET",
      redirect: "follow",
    });

    if (!res.ok) {
      const text = await res.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        parsed = {};
      }
      this.throwMappedError(res.status, parsed, "Failed to download file from OneDrive");
    }

    if (!res.body) {
      throw new ProviderError("OneDrive download response contained no stream body", {
        code: "ONEDRIVE_EMPTY_BODY",
        statusCode: 502,
      });
    }

    return {
      stream: Readable.fromWeb(res.body as unknown as NodeReadableStream),
      name: meta.name,
      mimeType: meta.mimeType || "application/octet-stream",
      size: meta.size,
      etag: meta.etag,
    };
  }

  async nativeCopy(
    sourceFileId: string,
    destinationParentId: string | undefined,
    destinationName: string,
  ): Promise<ProviderFile> {
    const sourceId = normalizeGraphItemId(sourceFileId);
    if (sourceId === "root") {
      throw new ValidationError("Cannot copy OneDrive root folder");
    }

    const targetParent = normalizeGraphItemId(destinationParentId);
    const resolvedParentId = targetParent === "root" ? await this.getRootItemId() : targetParent;

    const copyRes = await this.request(`/me/drive/items/${encodeURIComponent(sourceId)}/copy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        parentReference: { id: resolvedParentId },
        name: destinationName.trim(),
      }),
    });

    if (!copyRes.ok && copyRes.status !== 202) {
      const text = await copyRes.text();
      const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      this.throwMappedError(copyRes.status, data, "Failed to copy OneDrive item");
    }

    const monitorUrl = copyRes.headers.get("location");
    if (!monitorUrl) {
      throw new ProviderError("OneDrive copy did not return an async status monitor URL", {
        code: "ONEDRIVE_COPY_NO_MONITOR",
        statusCode: 502,
      });
    }

    for (let attempt = 0; attempt < 20; attempt += 1) {
      const monitorRes = await fetch(monitorUrl);
      const statusData = (await monitorRes.json().catch(() => ({}))) as {
        status?: string;
        resourceId?: string;
      };

      if (statusData.status === "completed" && statusData.resourceId) {
        return this.getMetadata(statusData.resourceId);
      }
      if (statusData.status === "failed") {
        throw new ProviderError("OneDrive copy operation failed on provider side", {
          code: "ONEDRIVE_COPY_FAILED",
          statusCode: 502,
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    throw new ProviderError("Timed out waiting for OneDrive copy operation to complete", {
      code: "ONEDRIVE_COPY_TIMEOUT",
      statusCode: 504,
    });
  }

  async searchFiles(query: string, pageSize = 50): Promise<ProviderFile[]> {
    const escaped = query.replace(/'/g, "''");
    const limit = Math.min(Math.max(pageSize, 1), 100);
    const data = await this.callJson<{ value?: GraphDriveItem[] }>(
      `/me/drive/root/search(q='${encodeURIComponent(escaped)}')?$top=${limit}`,
      { method: "GET" },
      "Failed to search OneDrive files",
    );

    return (data.value ?? [])
      .filter((item) => Boolean(item.id) && !item.deleted && !item.root)
      .map((item) => mapDriveItem(item, this.cachedRootId));
  }

  async getQuota(): Promise<QuotaInfo> {
    try {
      const data = await this.callJson<{
        quota?: { used?: number; total?: number; remaining?: number };
      }>("/me/drive?$select=quota", { method: "GET" });

      const usedBytes = typeof data.quota?.used === "number" ? data.quota.used : undefined;
      const totalBytes = typeof data.quota?.total === "number" ? data.quota.total : undefined;
      const freeBytes =
        typeof data.quota?.remaining === "number"
          ? data.quota.remaining
          : usedBytes !== undefined && totalBytes !== undefined
            ? Math.max(0, totalBytes - usedBytes)
            : undefined;

      return {
        available: usedBytes !== undefined,
        usedBytes,
        totalBytes,
        freeBytes,
      };
    } catch {
      return { available: false };
    }
  }

  async getStartSyncCursor(): Promise<string> {
    const data = await this.callJson<{ "@odata.deltaLink"?: string }>(
      "/me/drive/root/delta?token=latest",
      { method: "GET" },
      "Failed to get OneDrive delta sync cursor",
    );
    const deltaLink = data["@odata.deltaLink"];
    if (!deltaLink) {
      throw new ProviderError("OneDrive did not return a deltaLink sync cursor");
    }
    return assertSafeGraphUrl(deltaLink);
  }

  async listChanges(cursor: string): Promise<ChangesPageResult> {
    const safeUrl = assertSafeGraphUrl(cursor);
    const data = await this.callJson<{
      value?: GraphDriveItem[];
      "@odata.nextLink"?: string;
      "@odata.deltaLink"?: string;
    }>(safeUrl, { method: "GET" }, "Failed to list OneDrive delta changes");

    const changes = (data.value ?? [])
      .filter((item) => Boolean(item.id) && !item.root)
      .map((item) => {
        const removed = Boolean(item.deleted);
        return {
          providerFileId: item.id,
          removed,
          file: removed ? undefined : mapDriveItem(item, this.cachedRootId),
        };
      });

    const nextLink = data["@odata.nextLink"];
    const deltaLink = data["@odata.deltaLink"];

    return {
      changes,
      nextCursor: nextLink ?? deltaLink ?? cursor,
      hasMore: Boolean(nextLink),
    };
  }
}
