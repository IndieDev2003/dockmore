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

const BOX_AUTH_URL = "https://account.box.com/api/oauth2/authorize";
const BOX_TOKEN_URL = "https://api.box.com/oauth2/token";
const BOX_REVOKE_URL = "https://api.box.com/oauth2/revoke";
const BOX_API_BASE = "https://api.box.com/2.0";
const BOX_UPLOAD_BASE = "https://upload.box.com/api/2.0";
const BOX_SIMPLE_UPLOAD_LIMIT = 20 * 1024 * 1024; // 20 MB simple multipart cap
const BOX_ITEM_FIELDS = "id,type,name,size,created_at,modified_at,etag,sha1,parent,item_status";

export const BOX_CAPABILITIES: ProviderCapabilities = {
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

export interface BoxCredentials {
  accessToken?: string;
  refreshToken: string;
  expiryDate?: number;
  scope?: string;
  tokenType?: string;
  email?: string;
  accountId?: string;
}

export interface BoxOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

interface BoxItem {
  id: string;
  type: "file" | "folder" | "web_link";
  name?: string;
  size?: number;
  created_at?: string;
  modified_at?: string;
  etag?: string;
  sha1?: string;
  item_status?: string;
  parent?: { id?: string; type?: string } | null;
}

export function encodeBoxId(type: "file" | "folder", rawId: string): string {
  return `${type}:${rawId}`;
}

export function parseBoxId(input?: string): { type: "file" | "folder"; rawId: string } {
  if (!input || input === "/" || input === "." || input === "0" || input === "folder:0") {
    return { type: "folder", rawId: "0" };
  }

  const trimmed = input.trim();
  const match = /^(file|folder):([a-zA-Z0-9_-]+)$/.exec(trimmed);
  if (match) {
    return { type: match[1] as "file" | "folder", rawId: match[2] };
  }

  if (/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return { type: "file", rawId: trimmed };
  }

  throw new ValidationError("Invalid Box item ID format");
}

function parseBoxFolderId(parentId?: string): string {
  if (!parentId || parentId === "/" || parentId === "." || parentId === "0") {
    return "0";
  }
  const parsed = parseBoxId(parentId);
  if (parsed.type !== "folder") {
    throw new ValidationError("Target parent must be a Box folder");
  }
  return parsed.rawId;
}

function mapBoxItem(item: BoxItem): ProviderFile {
  const isFolder = item.type === "folder";
  const parentRawId = item.parent?.id;
  const parentId =
    !parentRawId || parentRawId === "0" ? undefined : encodeBoxId("folder", parentRawId);

  return {
    providerFileId: encodeBoxId(isFolder ? "folder" : "file", item.id),
    parentId,
    name: item.name ?? "Untitled",
    size: isFolder ? undefined : item.size,
    isFolder,
    createdAt: item.created_at ? new Date(item.created_at) : undefined,
    modifiedAt: item.modified_at ? new Date(item.modified_at) : undefined,
    etag: item.etag,
    checksum: item.sha1,
    trashed: item.item_status !== undefined && item.item_status !== "active",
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

export function getBoxOAuthConfig(redirectUriOverride?: string): BoxOAuthConfig {
  const clientId = process.env.BOX_CLIENT_ID?.trim();
  const clientSecret = process.env.BOX_CLIENT_SECRET?.trim();
  const redirectUri =
    redirectUriOverride?.trim() ||
    process.env.BOX_REDIRECT_URI?.trim() ||
    `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/v1/connections/oauth/box/callback`;

  if (!clientId || !clientSecret) {
    throw new ValidationError(
      "Box OAuth is not configured on this server (missing BOX_CLIENT_ID / BOX_CLIENT_SECRET)",
      undefined,
      "OAUTH_NOT_CONFIGURED",
    );
  }

  return { clientId, clientSecret, redirectUri };
}

export function buildBoxAuthorizeUrl(params: {
  state: string;
  codeChallenge: string;
  redirectUri?: string;
}): string {
  const { clientId, redirectUri } = getBoxOAuthConfig(params.redirectUri);
  const url = new URL(BOX_AUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function exchangeBoxCodeForTokens(params: {
  code: string;
  codeVerifier: string;
  redirectUri?: string;
}): Promise<BoxCredentials> {
  const { clientId, clientSecret, redirectUri } = getBoxOAuthConfig(params.redirectUri);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    code_verifier: params.codeVerifier,
  });

  const tokenRes = await fetch(BOX_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    token_type?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new ProviderError(
      tokenData.error_description || "Failed to exchange Box OAuth authorization code",
      { code: "BOX_OAUTH_EXCHANGE_FAILED", statusCode: 502 },
    );
  }

  if (!tokenData.refresh_token) {
    throw new ProviderError("Box did not return a refresh token. Please reconnect.", {
      code: "BOX_NO_REFRESH_TOKEN",
      statusCode: 400,
    });
  }

  let email: string | undefined;
  let accountId: string | undefined;
  const userRes = await fetch(`${BOX_API_BASE}/users/me?fields=id,name,login`, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (userRes.ok) {
    const user = (await userRes.json().catch(() => ({}))) as { id?: string; login?: string };
    accountId = user.id;
    email = user.login;
  }

  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    expiryDate: tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : undefined,
    tokenType: tokenData.token_type,
    email,
    accountId,
  };
}

export async function revokeBoxToken(token: string): Promise<void> {
  const clientId = process.env.BOX_CLIENT_ID?.trim();
  const clientSecret = process.env.BOX_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !token) return;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    token,
  });
  await fetch(BOX_REVOKE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  }).catch(() => undefined);
}

export interface BoxAdapterOptions {
  onTokensRefreshed?: (updated: BoxCredentials) => Promise<void> | void;
}

export class BoxAdapter implements StorageProviderAdapter {
  public readonly provider = "box" as const;
  public readonly capabilities: ProviderCapabilities = BOX_CAPABILITIES;

  private credentials: BoxCredentials;
  private readonly options: BoxAdapterOptions;
  private refreshPromise: Promise<string> | null = null;

  constructor(credentials: BoxCredentials, options: BoxAdapterOptions = {}) {
    if (!credentials.refreshToken) {
      throw new ValidationError("Box connection is missing refresh token");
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

    // Box issues single-use rotating refresh tokens: serialize refreshes with one lock.
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = (async () => {
      const { clientId, clientSecret } = getBoxOAuthConfig();
      const body = new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: this.credentials.refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      });

      const res = await fetch(BOX_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });

      const data = (await res.json().catch(() => ({}))) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        token_type?: string;
        error_description?: string;
      };

      if (!res.ok || !data.access_token) {
        const statusCode = res.status === 400 || res.status === 401 ? 401 : 502;
        throw new ProviderError(
          data.error_description || "Box token refresh failed. Reauthorization may be required.",
          { code: "BOX_TOKEN_REFRESH_FAILED", statusCode },
        );
      }

      const updated: BoxCredentials = {
        ...this.credentials,
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? this.credentials.refreshToken,
        expiryDate: data.expires_in ? Date.now() + data.expires_in * 1000 : undefined,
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
    fullUrl: string,
    init: RequestInit = {},
    retried = false,
  ): Promise<Response> {
    const token = await this.ensureAccessToken(false);
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);

    const res = await fetch(fullUrl, {
      ...init,
      headers,
    });

    if (res.status === 401 && !retried) {
      await this.ensureAccessToken(true);
      return this.request(fullUrl, init, true);
    }

    return res;
  }

  private async callJson<T>(
    fullUrl: string,
    init: RequestInit = {},
    fallbackError = "Box API request failed",
  ): Promise<T> {
    const res = await this.request(fullUrl, init);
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
    const message = typeof payload.message === "string" ? payload.message : fallback;
    const code = typeof payload.code === "string" ? payload.code : undefined;

    if (status === 404 || code === "not_found" || code === "trashed") {
      throw new NotFoundError("Requested Box file or folder was not found");
    }
    if (status === 400 || status === 409) {
      throw new ValidationError(message);
    }
    if (status === 401 || status === 403) {
      throw new ProviderError("Box authorization expired or missing permissions", {
        code: "BOX_AUTH_FAILED",
        statusCode: 401,
      });
    }
    throw new ProviderError(message, {
      code: "BOX_API_ERROR",
      statusCode: status >= 400 ? status : 502,
    });
  }

  async testConnection(): Promise<ConnectionTestResult> {
    const user = await this.callJson<{
      id?: string;
      name?: string;
      login?: string;
      space_amount?: number;
      space_used?: number;
    }>(`${BOX_API_BASE}/users/me?fields=id,name,login,space_amount,space_used`, { method: "GET" });

    const label = user.login || user.name || this.credentials.email || "Box";
    const usedBytes = typeof user.space_used === "number" ? user.space_used : undefined;
    const totalBytes =
      typeof user.space_amount === "number" && user.space_amount > 0
        ? user.space_amount
        : undefined;

    return {
      ok: true,
      message: `Connected to Box (${label})`,
      accountLabel: label,
      quota: {
        available: usedBytes !== undefined,
        usedBytes,
        totalBytes,
        freeBytes:
          usedBytes !== undefined && totalBytes !== undefined
            ? Math.max(0, totalBytes - usedBytes)
            : undefined,
      },
    };
  }

  async listFiles(options?: ListFilesOptions): Promise<ListFilesResult> {
    const limit = Math.min(Math.max(options?.pageSize ?? 100, 1), 1000);
    const rootRawId = parseBoxFolderId(options?.parentId);

    if (options?.recursive && !options?.pageToken) {
      const collected: ProviderFile[] = [];
      const folderQueue: string[] = [rootRawId];

      while (folderQueue.length > 0) {
        const currentFolderId = folderQueue.shift();
        if (!currentFolderId) continue;

        let offset = 0;
        while (true) {
          const data = await this.callJson<{
            entries?: BoxItem[];
            total_count?: number;
          }>(
            `${BOX_API_BASE}/folders/${encodeURIComponent(currentFolderId)}/items?fields=${BOX_ITEM_FIELDS}&limit=1000&offset=${offset}`,
            { method: "GET" },
            "Failed to list Box folder items",
          );

          const entries = (data.entries ?? []).filter(
            (e) => e.type === "file" || e.type === "folder",
          );
          for (const entry of entries) {
            collected.push(mapBoxItem(entry));
            if (entry.type === "folder") {
              folderQueue.push(entry.id);
            }
          }

          offset += entries.length;
          if (entries.length === 0 || offset >= (data.total_count ?? offset)) {
            break;
          }
        }
      }

      return { items: collected };
    }

    const offset = options?.pageToken ? Number.parseInt(options.pageToken, 10) || 0 : 0;
    const data = await this.callJson<{
      entries?: BoxItem[];
      total_count?: number;
    }>(
      `${BOX_API_BASE}/folders/${encodeURIComponent(rootRawId)}/items?fields=${BOX_ITEM_FIELDS}&limit=${limit}&offset=${offset}`,
      { method: "GET" },
      "Failed to list Box folder items",
    );

    const items = (data.entries ?? [])
      .filter((e) => e.type === "file" || e.type === "folder")
      .map(mapBoxItem);

    const nextOffset = offset + (data.entries?.length ?? 0);
    const hasMore =
      typeof data.total_count === "number" &&
      nextOffset < data.total_count &&
      (data.entries?.length ?? 0) > 0;

    return {
      items,
      nextPageToken: hasMore ? String(nextOffset) : undefined,
    };
  }

  async getMetadata(providerFileId: string): Promise<ProviderFile> {
    const parsed = parseBoxId(providerFileId);
    const resource = parsed.type === "folder" ? "folders" : "files";
    const item = await this.callJson<BoxItem>(
      `${BOX_API_BASE}/${resource}/${encodeURIComponent(parsed.rawId)}?fields=${BOX_ITEM_FIELDS}`,
      { method: "GET" },
      "Failed to fetch Box item metadata",
    );
    return mapBoxItem(item);
  }

  async createFolder(name: string, parentId?: string): Promise<ProviderFile> {
    const parentRawId = parseBoxFolderId(parentId);
    const folder = await this.callJson<BoxItem>(
      `${BOX_API_BASE}/folders?fields=${BOX_ITEM_FIELDS}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          parent: { id: parentRawId },
        }),
      },
      "Failed to create folder in Box",
    );
    return mapBoxItem({ ...folder, type: "folder" });
  }

  async renameItem(providerFileId: string, newName: string): Promise<ProviderFile> {
    const parsed = parseBoxId(providerFileId);
    if (parsed.type === "folder" && parsed.rawId === "0") {
      throw new ValidationError("Cannot rename Box root folder");
    }
    const resource = parsed.type === "folder" ? "folders" : "files";
    const updated = await this.callJson<BoxItem>(
      `${BOX_API_BASE}/${resource}/${encodeURIComponent(parsed.rawId)}?fields=${BOX_ITEM_FIELDS}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      },
      "Failed to rename Box item",
    );
    return mapBoxItem(updated);
  }

  async deleteItem(providerFileId: string): Promise<void> {
    const parsed = parseBoxId(providerFileId);
    if (parsed.type === "folder" && parsed.rawId === "0") {
      throw new ValidationError("Cannot delete Box root folder");
    }
    const url =
      parsed.type === "folder"
        ? `${BOX_API_BASE}/folders/${encodeURIComponent(parsed.rawId)}?recursive=true`
        : `${BOX_API_BASE}/files/${encodeURIComponent(parsed.rawId)}`;

    const res = await this.request(url, { method: "DELETE" });
    if (!res.ok) {
      const text = await res.text();
      const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      this.throwMappedError(res.status, data, "Failed to delete Box item");
    }
  }

  async initUpload(_options: UploadInitOptions): Promise<UploadInitResult> {
    // Keep OAuth credentials strictly server-side: Box uploads stream through DockMore's authenticated API.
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
    const parentRawId = parseBoxFolderId(options.parentId);
    const cleanName = options.fileName.trim();
    if (!cleanName || cleanName.includes("/") || cleanName.includes("\\")) {
      throw new ValidationError("Invalid file name");
    }

    const buffer = await readStreamToBuffer(options.stream);

    if (buffer.length <= BOX_SIMPLE_UPLOAD_LIMIT) {
      const form = new FormData();
      form.append(
        "attributes",
        JSON.stringify({
          name: cleanName,
          parent: { id: parentRawId },
        }),
      );
      form.append(
        "file",
        new Blob([new Uint8Array(buffer)], {
          type: options.mimeType || "application/octet-stream",
        }),
        cleanName,
      );

      const data = await this.callJson<{ entries?: BoxItem[] }>(
        `${BOX_UPLOAD_BASE}/files/content?fields=${BOX_ITEM_FIELDS}`,
        { method: "POST", body: form },
        "Failed to upload file to Box",
      );

      const entry = data.entries?.[0];
      if (!entry) {
        throw new ProviderError("Box upload succeeded without returning file metadata");
      }
      options.onProgress?.(buffer.length);
      return mapBoxItem(entry);
    }

    const session = await this.callJson<{
      id: string;
      part_size: number;
      session_endpoints: { upload_part: string; commit: string };
    }>(
      `${BOX_UPLOAD_BASE}/files/upload_sessions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder_id: parentRawId,
          file_size: buffer.length,
          file_name: cleanName,
        }),
      },
      "Failed to create Box chunked upload session",
    );

    const partSize = session.part_size || 8 * 1024 * 1024;
    const total = buffer.length;
    const uploadedParts: Array<{ part_id: string; offset: number; size: number; sha1: string }> =
      [];

    for (let offset = 0; offset < total; offset += partSize) {
      const endExclusive = Math.min(offset + partSize, total);
      const chunk = buffer.subarray(offset, endExclusive);
      const partSha1 = crypto.createHash("sha1").update(chunk).digest("base64");

      const partRes = await this.callJson<{
        part: { part_id: string; offset: number; size: number; sha1: string };
      }>(
        session.session_endpoints.upload_part,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Range": `bytes ${offset}-${endExclusive - 1}/${total}`,
            Digest: `sha=${partSha1}`,
          },
          body: new Uint8Array(chunk),
        },
        "Failed to upload Box file chunk",
      );

      uploadedParts.push(partRes.part);
      options.onProgress?.(endExclusive);
    }

    const totalSha1 = crypto.createHash("sha1").update(buffer).digest("base64");
    const committed = await this.callJson<{ entries?: BoxItem[] }>(
      session.session_endpoints.commit,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Digest: `sha=${totalSha1}`,
        },
        body: JSON.stringify({ parts: uploadedParts }),
      },
      "Failed to commit Box chunked upload",
    );

    const entry = committed.entries?.[0];
    if (!entry) {
      throw new ProviderError("Box upload commit returned no file entry");
    }
    return mapBoxItem(entry);
  }

  async getDownloadAccess(providerFileId: string): Promise<DownloadAccessResult> {
    const streamResult = await this.downloadStream(providerFileId);
    return {
      mode: "stream",
      streamResult,
    };
  }

  async downloadStream(providerFileId: string): Promise<DownloadStreamResult> {
    const parsed = parseBoxId(providerFileId);
    if (parsed.type === "folder") {
      throw new ValidationError("Cannot download a folder directly");
    }

    const meta = await this.getMetadata(providerFileId);
    const res = await this.request(
      `${BOX_API_BASE}/files/${encodeURIComponent(parsed.rawId)}/content`,
      {
        method: "GET",
        redirect: "follow",
      },
    );

    if (!res.ok) {
      const text = await res.text();
      let parsedErr: Record<string, unknown> = {};
      try {
        parsedErr = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        parsedErr = {};
      }
      this.throwMappedError(res.status, parsedErr, "Failed to download file from Box");
    }

    if (!res.body) {
      throw new ProviderError("Box download response contained no stream body", {
        code: "BOX_EMPTY_BODY",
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
    const parsed = parseBoxId(sourceFileId);
    if (parsed.type === "folder" && parsed.rawId === "0") {
      throw new ValidationError("Cannot copy Box root folder");
    }
    const targetParentRawId = parseBoxFolderId(destinationParentId);
    const resource = parsed.type === "folder" ? "folders" : "files";

    const copied = await this.callJson<BoxItem>(
      `${BOX_API_BASE}/${resource}/${encodeURIComponent(parsed.rawId)}/copy?fields=${BOX_ITEM_FIELDS}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parent: { id: targetParentRawId },
          name: destinationName.trim(),
        }),
      },
      "Failed to copy item in Box",
    );
    return mapBoxItem(copied);
  }

  async searchFiles(query: string, pageSize = 50): Promise<ProviderFile[]> {
    const limit = Math.min(Math.max(pageSize, 1), 200);
    const data = await this.callJson<{ entries?: BoxItem[] }>(
      `${BOX_API_BASE}/search?query=${encodeURIComponent(query)}&limit=${limit}&fields=${BOX_ITEM_FIELDS}`,
      { method: "GET" },
      "Failed to search Box files",
    );

    return (data.entries ?? [])
      .filter((e) => e.type === "file" || e.type === "folder")
      .map(mapBoxItem);
  }

  async getQuota(): Promise<QuotaInfo> {
    try {
      const user = await this.callJson<{
        space_amount?: number;
        space_used?: number;
      }>(`${BOX_API_BASE}/users/me?fields=space_amount,space_used`, { method: "GET" });

      const usedBytes = typeof user.space_used === "number" ? user.space_used : undefined;
      // Box returns -1 for unlimited enterprise accounts; omit totalBytes rather than fabricating capacity.
      const totalBytes =
        typeof user.space_amount === "number" && user.space_amount > 0
          ? user.space_amount
          : undefined;

      return {
        available: usedBytes !== undefined,
        usedBytes,
        totalBytes,
        freeBytes:
          usedBytes !== undefined && totalBytes !== undefined
            ? Math.max(0, totalBytes - usedBytes)
            : undefined,
      };
    } catch {
      return { available: false };
    }
  }

  async getStartSyncCursor(): Promise<string> {
    const res = await this.callJson<{ next_stream_position?: string | number }>(
      `${BOX_API_BASE}/events?stream_type=changes&stream_position=now`,
      { method: "GET" },
      "Failed to get Box event stream cursor",
    );
    if (res.next_stream_position === undefined || res.next_stream_position === null) {
      throw new ProviderError("Box did not return a next_stream_position cursor");
    }
    return String(res.next_stream_position);
  }

  async listChanges(cursor: string): Promise<ChangesPageResult> {
    const res = await this.callJson<{
      next_stream_position?: string | number;
      chunk_size?: number;
      entries?: Array<{
        event_id?: string;
        event_type?: string;
        source?: BoxItem | null;
      }>;
    }>(
      `${BOX_API_BASE}/events?stream_type=changes&stream_position=${encodeURIComponent(cursor)}&limit=500`,
      { method: "GET" },
      "Failed to list Box event stream changes",
    );

    const deletedEvents = new Set(["ITEM_TRASH", "ITEM_DELETE"]);
    const latestByItem = new Map<
      string,
      { providerFileId: string; removed: boolean; file?: ProviderFile }
    >();

    for (const evt of res.entries ?? []) {
      const src = evt.source;
      if (!src?.id || (src.type !== "file" && src.type !== "folder")) {
        continue;
      }
      const id = encodeBoxId(src.type, src.id);
      const removed = Boolean(
        (evt.event_type && deletedEvents.has(evt.event_type)) ||
          (src.item_status !== undefined && src.item_status !== "active"),
      );
      latestByItem.set(id, {
        providerFileId: id,
        removed,
        file: removed ? undefined : mapBoxItem(src),
      });
    }

    const nextCursor =
      res.next_stream_position !== undefined && res.next_stream_position !== null
        ? String(res.next_stream_position)
        : cursor;

    return {
      changes: Array.from(latestByItem.values()),
      nextCursor,
      hasMore: Boolean((res.chunk_size ?? 0) >= 500 && nextCursor !== cursor),
    };
  }
}
