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

const DROPBOX_AUTH_URL = "https://www.dropbox.com/oauth2/authorize";
const DROPBOX_API_BASE = "https://api.dropboxapi.com";
const DROPBOX_CONTENT_BASE = "https://content.dropboxapi.com";
const DROPBOX_CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB chunks for upload sessions

export const DROPBOX_SCOPES = [
  "account_info.read",
  "files.metadata.read",
  "files.metadata.write",
  "files.content.read",
  "files.content.write",
];

export const DROPBOX_CAPABILITIES: ProviderCapabilities = {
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

export interface DropboxCredentials {
  accessToken?: string;
  refreshToken: string;
  expiryDate?: number;
  scope?: string;
  tokenType?: string;
  email?: string;
  accountId?: string;
}

export interface DropboxOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

interface DropboxEntry {
  ".tag": "file" | "folder" | "deleted";
  id?: string;
  name: string;
  path_lower?: string;
  path_display?: string;
  size?: number;
  client_modified?: string;
  server_modified?: string;
  rev?: string;
  content_hash?: string;
}

function encodeDropboxApiArg(value: Record<string, unknown>): string {
  // HTTP headers require ASCII/ISO-8859-1; escape non-ASCII chars as \uXXXX.
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (ch) => {
    return `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`;
  });
}

export function normalizeDropboxPath(input?: string): string {
  if (!input || input === "/" || input === ".") {
    return "";
  }
  const normalized = input.trim().replace(/\\/g, "/");
  if (normalized === "" || normalized === "/") {
    return "";
  }
  const withoutTrailing = normalized.replace(/\/+$/, "");
  const segments = withoutTrailing.split("/").filter((s) => s.length > 0);
  if (segments.some((s) => s === "." || s === "..")) {
    throw new ValidationError("Invalid Dropbox path");
  }
  if (segments.length === 0) {
    return "";
  }
  return `/${segments.join("/")}`;
}

export function joinDropboxPath(parentId: string | undefined, name: string): string {
  const cleanName = name.trim();
  if (!cleanName || cleanName.includes("/") || cleanName.includes("\\")) {
    throw new ValidationError("Invalid item name");
  }
  if (cleanName === "." || cleanName === "..") {
    throw new ValidationError("Invalid item name");
  }
  const parent = normalizeDropboxPath(parentId);
  return parent ? `${parent}/${cleanName}` : `/${cleanName}`;
}

function extractDropboxParent(pathLower?: string): string | undefined {
  if (!pathLower) return undefined;
  const idx = pathLower.lastIndexOf("/");
  if (idx <= 0) return undefined;
  return pathLower.slice(0, idx);
}

function extractDropboxName(pathValue: string): string {
  const idx = pathValue.lastIndexOf("/");
  return idx >= 0 ? pathValue.slice(idx + 1) : pathValue;
}

function normalizeDropboxEntry(entry: DropboxEntry): ProviderFile {
  const pathLower = entry.path_lower ?? `/${entry.name.toLowerCase()}`;
  const isFolder = entry[".tag"] === "folder";
  return {
    providerFileId: pathLower,
    parentId: extractDropboxParent(pathLower),
    name: entry.name || extractDropboxName(pathLower),
    size: isFolder ? undefined : entry.size,
    isFolder,
    createdAt: entry.client_modified ? new Date(entry.client_modified) : undefined,
    modifiedAt: entry.server_modified ? new Date(entry.server_modified) : undefined,
    etag: entry.rev,
    checksum: entry.content_hash,
    trashed: entry[".tag"] === "deleted",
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

export function getDropboxOAuthConfig(redirectUriOverride?: string): DropboxOAuthConfig {
  const clientId = process.env.DROPBOX_CLIENT_ID?.trim();
  const clientSecret = process.env.DROPBOX_CLIENT_SECRET?.trim();
  const redirectUri =
    redirectUriOverride?.trim() ||
    process.env.DROPBOX_REDIRECT_URI?.trim() ||
    `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/v1/connections/oauth/dropbox/callback`;

  if (!clientId || !clientSecret) {
    throw new ValidationError(
      "Dropbox OAuth is not configured on this server (missing DROPBOX_CLIENT_ID / DROPBOX_CLIENT_SECRET)",
      undefined,
      "OAUTH_NOT_CONFIGURED",
    );
  }

  return { clientId, clientSecret, redirectUri };
}

export function buildDropboxAuthorizeUrl(params: {
  state: string;
  codeChallenge: string;
  redirectUri?: string;
}): string {
  const { clientId, redirectUri } = getDropboxOAuthConfig(params.redirectUri);
  const url = new URL(DROPBOX_AUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("token_access_type", "offline");
  url.searchParams.set("scope", DROPBOX_SCOPES.join(" "));
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function exchangeDropboxCodeForTokens(params: {
  code: string;
  codeVerifier: string;
  redirectUri?: string;
}): Promise<DropboxCredentials> {
  const { clientId, clientSecret, redirectUri } = getDropboxOAuthConfig(params.redirectUri);
  const body = new URLSearchParams({
    code: params.code,
    grant_type: "authorization_code",
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    code_verifier: params.codeVerifier,
  });

  const tokenRes = await fetch(`${DROPBOX_API_BASE}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
    account_id?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new ProviderError(
      tokenData.error_description || "Failed to exchange Dropbox OAuth authorization code",
      { code: "DROPBOX_OAUTH_EXCHANGE_FAILED", statusCode: 502 },
    );
  }

  if (!tokenData.refresh_token) {
    throw new ProviderError(
      "Dropbox did not return a refresh token. Ensure token_access_type=offline is enabled and reconnect.",
      { code: "DROPBOX_NO_REFRESH_TOKEN", statusCode: 400 },
    );
  }

  const accountRes = await fetch(`${DROPBOX_API_BASE}/2/users/get_current_account`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  let email: string | undefined;
  let accountId = tokenData.account_id;
  if (accountRes.ok) {
    const accountData = (await accountRes.json().catch(() => ({}))) as {
      email?: string;
      account_id?: string;
    };
    email = accountData.email;
    accountId = accountData.account_id ?? accountId;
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

export async function revokeDropboxToken(accessToken: string): Promise<void> {
  if (!accessToken) return;
  await fetch(`${DROPBOX_API_BASE}/2/auth/token/revoke`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  }).catch(() => undefined);
}

export interface DropboxAdapterOptions {
  onTokensRefreshed?: (updated: DropboxCredentials) => Promise<void> | void;
}

export class DropboxAdapter implements StorageProviderAdapter {
  public readonly provider = "dropbox" as const;
  public readonly capabilities: ProviderCapabilities = DROPBOX_CAPABILITIES;

  private credentials: DropboxCredentials;
  private readonly options: DropboxAdapterOptions;
  private refreshPromise: Promise<string> | null = null;

  constructor(credentials: DropboxCredentials, options: DropboxAdapterOptions = {}) {
    if (!credentials.refreshToken) {
      throw new ValidationError("Dropbox connection is missing refresh token");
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
      const { clientId, clientSecret } = getDropboxOAuthConfig();
      const body = new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: this.credentials.refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      });

      const res = await fetch(`${DROPBOX_API_BASE}/oauth2/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });

      const data = (await res.json().catch(() => ({}))) as {
        access_token?: string;
        expires_in?: number;
        token_type?: string;
        error?: string;
        error_description?: string;
      };

      if (!res.ok || !data.access_token) {
        const statusCode = res.status === 400 || res.status === 401 ? 401 : 502;
        throw new ProviderError(
          data.error_description ||
            "Dropbox token refresh failed. Reauthorization may be required.",
          { code: "DROPBOX_TOKEN_REFRESH_FAILED", statusCode },
        );
      }

      const updated: DropboxCredentials = {
        ...this.credentials,
        accessToken: data.access_token,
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

  private async callRpc<T>(path: string, body?: unknown, retried = false): Promise<T> {
    const token = await this.ensureAccessToken(false);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const res = await fetch(`${DROPBOX_API_BASE}${path}`, {
      method: "POST",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (res.status === 401 && !retried) {
      await this.ensureAccessToken(true);
      return this.callRpc<T>(path, body, true);
    }

    const text = await res.text();
    const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};

    if (!res.ok) {
      this.throwMappedError(res.status, data, `Dropbox API error (${path})`);
    }

    return data as T;
  }

  private async callContentUpload<T>(
    path: string,
    apiArg: Record<string, unknown>,
    payload: Buffer,
    retried = false,
  ): Promise<T> {
    const token = await this.ensureAccessToken(false);
    const res = await fetch(`${DROPBOX_CONTENT_BASE}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Dropbox-API-Arg": encodeDropboxApiArg(apiArg),
        "Content-Type": "application/octet-stream",
      },
      body: new Uint8Array(payload),
    });

    if (res.status === 401 && !retried) {
      await this.ensureAccessToken(true);
      return this.callContentUpload<T>(path, apiArg, payload, true);
    }

    const text = await res.text();
    const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};

    if (!res.ok) {
      this.throwMappedError(res.status, data, `Dropbox upload error (${path})`);
    }

    return data as T;
  }

  private throwMappedError(
    status: number,
    payload: Record<string, unknown>,
    fallback: string,
  ): never {
    const summary = typeof payload.error_summary === "string" ? payload.error_summary : undefined;
    const message = summary ? `${fallback}: ${summary}` : fallback;

    if (status === 404 || summary?.includes("not_found")) {
      throw new NotFoundError("Requested Dropbox file or folder was not found");
    }
    if (status === 400 && !summary?.includes("not_found")) {
      throw new ValidationError(message);
    }
    if (status === 401 || status === 403) {
      throw new ProviderError("Dropbox authorization expired or missing permissions", {
        code: "DROPBOX_AUTH_FAILED",
        statusCode: 401,
      });
    }
    if (status === 409) {
      if (summary?.includes("conflict")) {
        throw new ValidationError("An item with that name already exists in Dropbox");
      }
      throw new ProviderError(message, { code: "DROPBOX_CONFLICT", statusCode: 409 });
    }
    throw new ProviderError(message, {
      code: "DROPBOX_API_ERROR",
      statusCode: status >= 400 ? status : 502,
    });
  }

  async testConnection(): Promise<ConnectionTestResult> {
    const account = await this.callRpc<{ email?: string; account_id?: string }>(
      "/2/users/get_current_account",
    );
    const quota = await this.getQuota();
    const email = account.email ?? this.credentials.email ?? "Dropbox";
    return {
      ok: true,
      message: `Connected to Dropbox (${email})`,
      accountLabel: email,
      quota,
    };
  }

  async listFiles(options?: ListFilesOptions): Promise<ListFilesResult> {
    const limit = Math.min(Math.max(options?.pageSize ?? 100, 1), 2000);
    const data = options?.pageToken
      ? await this.callRpc<{ entries?: DropboxEntry[]; cursor?: string; has_more?: boolean }>(
          "/2/files/list_folder/continue",
          { cursor: options.pageToken },
        )
      : await this.callRpc<{ entries?: DropboxEntry[]; cursor?: string; has_more?: boolean }>(
          "/2/files/list_folder",
          {
            path: normalizeDropboxPath(options?.parentId),
            recursive: Boolean(options?.recursive),
            limit,
            include_deleted: false,
          },
        );

    const items = (data.entries ?? [])
      .filter((entry) => entry[".tag"] === "file" || entry[".tag"] === "folder")
      .filter((entry) => !(options?.recursive && normalizeDropboxPath(entry.path_lower) === ""))
      .map(normalizeDropboxEntry);

    return {
      items,
      nextPageToken: data.has_more && data.cursor ? data.cursor : undefined,
    };
  }

  async getMetadata(providerFileId: string): Promise<ProviderFile> {
    const path = normalizeDropboxPath(providerFileId);
    if (!path) {
      return {
        providerFileId: "",
        name: "Dropbox Root",
        isFolder: true,
      };
    }
    const entry = await this.callRpc<DropboxEntry>("/2/files/get_metadata", { path });
    return normalizeDropboxEntry(entry);
  }

  async createFolder(name: string, parentId?: string): Promise<ProviderFile> {
    const path = joinDropboxPath(parentId, name);
    const res = await this.callRpc<{ metadata: DropboxEntry }>("/2/files/create_folder_v2", {
      path,
      autorename: false,
    });
    return normalizeDropboxEntry({ ...res.metadata, ".tag": "folder" });
  }

  async renameItem(providerFileId: string, newName: string): Promise<ProviderFile> {
    const fromPath = normalizeDropboxPath(providerFileId);
    if (!fromPath) {
      throw new ValidationError("Cannot rename Dropbox root folder");
    }
    const parentPath = extractDropboxParent(fromPath);
    const toPath = joinDropboxPath(parentPath, newName);
    const res = await this.callRpc<{ metadata: DropboxEntry }>("/2/files/move_v2", {
      from_path: fromPath,
      to_path: toPath,
      autorename: false,
    });
    return normalizeDropboxEntry(res.metadata);
  }

  async deleteItem(providerFileId: string): Promise<void> {
    const path = normalizeDropboxPath(providerFileId);
    if (!path) {
      throw new ValidationError("Cannot delete Dropbox root folder");
    }
    await this.callRpc("/2/files/delete_v2", { path });
  }

  async initUpload(_options: UploadInitOptions): Promise<UploadInitResult> {
    // Keep OAuth credentials strictly server-side: Dropbox uploads stream through DockMore's authenticated API.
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
    const targetPath = joinDropboxPath(options.parentId, options.fileName);
    const buffer = await readStreamToBuffer(options.stream);

    if (buffer.length <= DROPBOX_CHUNK_SIZE) {
      const entry = await this.callContentUpload<DropboxEntry>(
        "/2/files/upload",
        { path: targetPath, mode: "overwrite", autorename: false },
        buffer,
      );
      options.onProgress?.(buffer.length);
      return normalizeDropboxEntry({ ...entry, ".tag": "file" });
    }

    const startRes = await this.callContentUpload<{ session_id: string }>(
      "/2/files/upload_session/start",
      { close: false },
      buffer.subarray(0, DROPBOX_CHUNK_SIZE),
    );
    let offset = DROPBOX_CHUNK_SIZE;
    options.onProgress?.(offset);

    while (buffer.length - offset > DROPBOX_CHUNK_SIZE) {
      const chunk = buffer.subarray(offset, offset + DROPBOX_CHUNK_SIZE);
      await this.callContentUpload<void>(
        "/2/files/upload_session/append_v2",
        {
          cursor: { session_id: startRes.session_id, offset },
          close: false,
        },
        chunk,
      );
      offset += chunk.length;
      options.onProgress?.(offset);
    }

    const finalChunk = buffer.subarray(offset);
    const finished = await this.callContentUpload<DropboxEntry>(
      "/2/files/upload_session/finish",
      {
        cursor: { session_id: startRes.session_id, offset },
        commit: { path: targetPath, mode: "overwrite", autorename: false },
      },
      finalChunk,
    );
    options.onProgress?.(buffer.length);
    return normalizeDropboxEntry({ ...finished, ".tag": "file" });
  }

  async getDownloadAccess(providerFileId: string): Promise<DownloadAccessResult> {
    const streamResult = await this.downloadStream(providerFileId);
    return {
      mode: "stream",
      streamResult,
    };
  }

  async downloadStream(providerFileId: string, retried = false): Promise<DownloadStreamResult> {
    const path = normalizeDropboxPath(providerFileId);
    if (!path) {
      throw new ValidationError("Cannot download Dropbox root folder");
    }

    const token = await this.ensureAccessToken(false);
    const res = await fetch(`${DROPBOX_CONTENT_BASE}/2/files/download`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Dropbox-API-Arg": encodeDropboxApiArg({ path }),
      },
    });

    if (res.status === 401 && !retried) {
      await this.ensureAccessToken(true);
      return this.downloadStream(providerFileId, true);
    }

    if (!res.ok) {
      const errText = await res.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = errText ? (JSON.parse(errText) as Record<string, unknown>) : {};
      } catch {
        parsed = { error_summary: errText };
      }
      this.throwMappedError(res.status, parsed, "Failed to download file from Dropbox");
    }

    if (!res.body) {
      throw new ProviderError("Dropbox download response contained no stream body", {
        code: "DROPBOX_EMPTY_BODY",
        statusCode: 502,
      });
    }

    let meta: DropboxEntry | undefined;
    const rawResultHeader = res.headers.get("dropbox-api-result");
    if (rawResultHeader) {
      try {
        meta = JSON.parse(rawResultHeader) as DropboxEntry;
      } catch {
        meta = undefined;
      }
    }

    return {
      stream: Readable.fromWeb(res.body as unknown as NodeReadableStream),
      name: meta?.name ?? extractDropboxName(path),
      mimeType: "application/octet-stream",
      size: meta?.size,
      etag: meta?.rev,
    };
  }

  async nativeCopy(
    sourceFileId: string,
    destinationParentId: string | undefined,
    destinationName: string,
  ): Promise<ProviderFile> {
    const fromPath = normalizeDropboxPath(sourceFileId);
    if (!fromPath) {
      throw new ValidationError("Cannot copy Dropbox root folder");
    }
    const toPath = joinDropboxPath(destinationParentId, destinationName);
    const res = await this.callRpc<{ metadata: DropboxEntry }>("/2/files/copy_v2", {
      from_path: fromPath,
      to_path: toPath,
      autorename: false,
    });
    return normalizeDropboxEntry(res.metadata);
  }

  async searchFiles(query: string, pageSize = 50): Promise<ProviderFile[]> {
    const res = await this.callRpc<{
      matches?: Array<{ metadata?: { metadata?: DropboxEntry } }>;
    }>("/2/files/search_v2", {
      query,
      options: { max_results: Math.min(Math.max(pageSize, 1), 100) },
    });

    return (res.matches ?? [])
      .map((m) => m.metadata?.metadata)
      .filter((entry): entry is DropboxEntry => Boolean(entry && entry[".tag"] !== "deleted"))
      .map(normalizeDropboxEntry);
  }

  async getQuota(): Promise<QuotaInfo> {
    try {
      const res = await this.callRpc<{
        used?: number;
        allocation?: { allocated?: number };
      }>("/2/users/get_space_usage");

      const usedBytes = typeof res.used === "number" ? res.used : undefined;
      const totalBytes =
        typeof res.allocation?.allocated === "number" ? res.allocation.allocated : undefined;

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
    const res = await this.callRpc<{ cursor?: string }>("/2/files/list_folder/get_latest_cursor", {
      path: "",
      recursive: true,
      include_deleted: true,
    });
    if (!res.cursor) {
      throw new ProviderError("Dropbox did not return a sync cursor");
    }
    return res.cursor;
  }

  async listChanges(cursor: string): Promise<ChangesPageResult> {
    const res = await this.callRpc<{
      entries?: DropboxEntry[];
      cursor?: string;
      has_more?: boolean;
    }>("/2/files/list_folder/continue", { cursor });

    const changes = (res.entries ?? [])
      .filter((entry) => Boolean(entry.path_lower))
      .map((entry) => {
        const fileId = entry.path_lower as string;
        const removed = entry[".tag"] === "deleted";
        return {
          providerFileId: fileId,
          removed,
          file: removed ? undefined : normalizeDropboxEntry(entry),
        };
      });

    return {
      changes,
      nextCursor: res.cursor ?? cursor,
      hasMore: Boolean(res.has_more),
    };
  }
}
