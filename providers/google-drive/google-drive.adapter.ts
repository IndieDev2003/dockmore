import crypto from "node:crypto";
import { Readable } from "node:stream";
import { drive, type drive_v3 } from "@googleapis/drive";
import { OAuth2Client } from "google-auth-library";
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

const GOOGLE_FOLDER_MIME = "application/vnd.google-apps.folder";
const DRIVE_FILE_FIELDS =
  "id,name,mimeType,size,parents,createdTime,modifiedTime,webViewLink,thumbnailLink,md5Checksum,trashed";

export const GOOGLE_DRIVE_SCOPES = [
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/userinfo.email",
];

export const GOOGLE_DRIVE_CAPABILITIES: ProviderCapabilities = {
  supportsFolders: true,
  supportsMultipartUpload: false,
  supportsResumableUpload: true,
  supportsNativeCopy: true,
  supportsMove: true,
  supportsSearch: true,
  supportsWebhooks: true,
  supportsSharing: true,
  supportsQuota: true,
};

export interface GoogleDriveCredentials {
  accessToken?: string;
  refreshToken: string;
  expiryDate?: number;
  scope?: string;
  tokenType?: string;
  email?: string;
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function getGoogleOAuthConfig(): GoogleOAuthConfig {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/v1/connections/google/callback`;

  if (!clientId || !clientSecret) {
    throw new ValidationError(
      "Google Drive OAuth is not configured on this server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)",
      undefined,
      "OAUTH_NOT_CONFIGURED",
    );
  }

  return { clientId, clientSecret, redirectUri };
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function buildGoogleAuthorizeUrl(params: { state: string; codeChallenge: string }): string {
  const { clientId, clientSecret, redirectUri } = getGoogleOAuthConfig();
  const oauth2 = new OAuth2Client(clientId, clientSecret, redirectUri);
  return oauth2.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: GOOGLE_DRIVE_SCOPES,
    state: params.state,
    code_challenge: params.codeChallenge,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    code_challenge_method: "S256" as never,
    include_granted_scopes: true,
  });
}

export async function exchangeGoogleCodeForTokens(params: {
  code: string;
  codeVerifier: string;
}): Promise<GoogleDriveCredentials> {
  const { clientId, clientSecret, redirectUri } = getGoogleOAuthConfig();
  const oauth2 = new OAuth2Client(clientId, clientSecret, redirectUri);

  try {
    const { tokens } = await oauth2.getToken({
      code: params.code,
      codeVerifier: params.codeVerifier,
    });

    if (!tokens.refresh_token) {
      throw new ProviderError(
        "Google did not return a refresh token. Please revoke existing access and reconnect.",
        { code: "GOOGLE_NO_REFRESH_TOKEN", statusCode: 400 },
      );
    }

    oauth2.setCredentials(tokens);
    const driveClient = drive({ version: "v3", auth: oauth2 });
    const about = await driveClient.about.get({ fields: "user(emailAddress,displayName)" });

    return {
      accessToken: tokens.access_token ?? undefined,
      refreshToken: tokens.refresh_token,
      expiryDate: tokens.expiry_date ?? undefined,
      scope: tokens.scope ?? undefined,
      tokenType: tokens.token_type ?? undefined,
      email: about.data.user?.emailAddress ?? undefined,
    };
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError("Failed to exchange Google OAuth authorization code", {
      code: "GOOGLE_OAUTH_EXCHANGE_FAILED",
      statusCode: 502,
      cause: error,
    });
  }
}

export async function revokeGoogleRefreshToken(token: string): Promise<void> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return;

  const oauth2 = new OAuth2Client(clientId, clientSecret);
  await oauth2.revokeToken(token).catch(() => undefined);
}

function normalizeDriveFile(file: drive_v3.Schema$File): ProviderFile {
  const isFolder = file.mimeType === GOOGLE_FOLDER_MIME;
  const parentId = file.parents?.[0];
  return {
    providerFileId: file.id ?? "",
    parentId: parentId === "root" ? undefined : parentId,
    name: file.name ?? "Untitled",
    mimeType: file.mimeType ?? undefined,
    size: file.size ? Number.parseInt(file.size, 10) : undefined,
    isFolder,
    createdAt: file.createdTime ? new Date(file.createdTime) : undefined,
    modifiedAt: file.modifiedTime ? new Date(file.modifiedTime) : undefined,
    webUrl: file.webViewLink ?? undefined,
    thumbnailUrl: file.thumbnailLink ?? undefined,
    checksum: file.md5Checksum ?? undefined,
    trashed: Boolean(file.trashed),
  };
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function mapDriveError(error: unknown, fallback: string): never {
  if (
    error instanceof NotFoundError ||
    error instanceof ValidationError ||
    error instanceof ProviderError
  ) {
    throw error;
  }

  const errObj = error as { code?: number; status?: number; response?: { status?: number } };
  const status = errObj?.status ?? errObj?.code ?? errObj?.response?.status;

  if (status === 404) {
    throw new NotFoundError("File or folder not found in Google Drive", "GDRIVE_NOT_FOUND");
  }
  if (status === 401) {
    throw new ProviderError("Google Drive authorization expired; please reconnect", {
      code: "GDRIVE_UNAUTHORIZED",
      statusCode: 401,
      cause: error,
    });
  }
  if (status === 403) {
    throw new ProviderError("Google Drive permission denied or quota exceeded", {
      code: "GDRIVE_FORBIDDEN",
      statusCode: 403,
      cause: error,
    });
  }
  if (status === 429) {
    throw new ProviderError("Google Drive API rate limit exceeded", {
      code: "GDRIVE_RATE_LIMITED",
      statusCode: 429,
      cause: error,
    });
  }

  throw new ProviderError(fallback, {
    code: "GDRIVE_PROVIDER_ERROR",
    statusCode: 502,
    cause: error,
  });
}

export class GoogleDriveAdapter implements StorageProviderAdapter {
  public readonly provider = "google_drive" as const;
  public readonly capabilities: ProviderCapabilities = GOOGLE_DRIVE_CAPABILITIES;

  private readonly driveClient: drive_v3.Drive;

  constructor(
    credentials: GoogleDriveCredentials,
    options?: {
      onTokensRefreshed?: (updated: GoogleDriveCredentials) => Promise<void> | void;
      driveClientOverride?: drive_v3.Drive;
    },
  ) {
    if (options?.driveClientOverride) {
      this.driveClient = options.driveClientOverride;
      return;
    }

    const { clientId, clientSecret, redirectUri } = getGoogleOAuthConfig();
    const oauth2 = new OAuth2Client(clientId, clientSecret, redirectUri);
    oauth2.setCredentials({
      access_token: credentials.accessToken,
      refresh_token: credentials.refreshToken,
      expiry_date: credentials.expiryDate,
      scope: credentials.scope,
      token_type: credentials.tokenType,
    });

    if (options?.onTokensRefreshed) {
      oauth2.on("tokens", (newTokens) => {
        void options.onTokensRefreshed?.({
          ...credentials,
          accessToken: newTokens.access_token ?? credentials.accessToken,
          refreshToken: newTokens.refresh_token ?? credentials.refreshToken,
          expiryDate: newTokens.expiry_date ?? credentials.expiryDate,
          scope: newTokens.scope ?? credentials.scope,
          tokenType: newTokens.token_type ?? credentials.tokenType,
        });
      });
    }

    this.driveClient = drive({ version: "v3", auth: oauth2 });
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      const response = await this.driveClient.about.get({
        fields: "user(emailAddress,displayName),storageQuota(limit,usage,usageInDrive)",
      });

      const quotaRaw = response.data.storageQuota;
      const usedBytes = quotaRaw?.usage ? Number.parseInt(quotaRaw.usage, 10) : undefined;
      const totalBytes = quotaRaw?.limit ? Number.parseInt(quotaRaw.limit, 10) : undefined;

      const quota: QuotaInfo = {
        available: usedBytes !== undefined,
        usedBytes,
        totalBytes,
        freeBytes:
          totalBytes !== undefined && usedBytes !== undefined
            ? Math.max(0, totalBytes - usedBytes)
            : undefined,
      };

      const email = response.data.user?.emailAddress ?? "Google Drive";
      return {
        ok: true,
        message: `Connected to Google Drive (${email})`,
        accountLabel: email,
        quota,
      };
    } catch (error) {
      mapDriveError(error, "Failed to connect to Google Drive");
    }
  }

  async listFiles(options?: ListFilesOptions): Promise<ListFilesResult> {
    const pageSize = Math.min(Math.max(options?.pageSize ?? 100, 1), 1000);
    const clauses = ["trashed = false"];

    if (!options?.recursive) {
      const parent = options?.parentId ? escapeDriveQueryValue(options.parentId) : "root";
      clauses.push(`'${parent}' in parents`);
    }

    try {
      const response = await this.driveClient.files.list({
        q: clauses.join(" and "),
        pageSize,
        pageToken: options?.pageToken || undefined,
        fields: `nextPageToken,files(${DRIVE_FILE_FIELDS})`,
        orderBy: "folder,name",
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });

      const items = (response.data.files ?? [])
        .filter((f) => Boolean(f.id))
        .map(normalizeDriveFile);

      return {
        items,
        nextPageToken: response.data.nextPageToken ?? undefined,
      };
    } catch (error) {
      mapDriveError(error, "Failed to list Google Drive files");
    }
  }

  async getMetadata(providerFileId: string): Promise<ProviderFile> {
    try {
      const response = await this.driveClient.files.get({
        fileId: providerFileId,
        fields: DRIVE_FILE_FIELDS,
        supportsAllDrives: true,
      });
      return normalizeDriveFile(response.data);
    } catch (error) {
      mapDriveError(error, "Failed to fetch Google Drive file metadata");
    }
  }

  async createFolder(name: string, parentId?: string): Promise<ProviderFile> {
    try {
      const response = await this.driveClient.files.create({
        requestBody: {
          name,
          mimeType: GOOGLE_FOLDER_MIME,
          parents: parentId ? [parentId] : undefined,
        },
        fields: DRIVE_FILE_FIELDS,
        supportsAllDrives: true,
      });
      return normalizeDriveFile(response.data);
    } catch (error) {
      mapDriveError(error, "Failed to create folder in Google Drive");
    }
  }

  async renameItem(providerFileId: string, newName: string): Promise<ProviderFile> {
    try {
      const response = await this.driveClient.files.update({
        fileId: providerFileId,
        requestBody: { name: newName },
        fields: DRIVE_FILE_FIELDS,
        supportsAllDrives: true,
      });
      return normalizeDriveFile(response.data);
    } catch (error) {
      mapDriveError(error, "Failed to rename Google Drive item");
    }
  }

  async deleteItem(providerFileId: string): Promise<void> {
    try {
      await this.driveClient.files.delete({
        fileId: providerFileId,
        supportsAllDrives: true,
      });
    } catch (error) {
      mapDriveError(error, "Failed to delete Google Drive item");
    }
  }

  async initUpload(options: UploadInitOptions): Promise<UploadInitResult> {
    // Keep OAuth credentials strictly on the server: Google Drive uploads stream through DockMore's authenticated upload endpoint.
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
    try {
      const bodyStream = Buffer.isBuffer(options.stream)
        ? Readable.from(options.stream)
        : options.stream;

      let transferred = 0;
      bodyStream.on("data", (chunk: Buffer | string) => {
        transferred += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
        options.onProgress?.(transferred);
      });

      const response = await this.driveClient.files.create({
        requestBody: {
          name: options.fileName,
          parents: options.parentId ? [options.parentId] : undefined,
        },
        media: {
          mimeType: options.mimeType,
          body: bodyStream,
        },
        fields: DRIVE_FILE_FIELDS,
        supportsAllDrives: true,
      });

      return normalizeDriveFile(response.data);
    } catch (error) {
      mapDriveError(error, "Failed to upload file to Google Drive");
    }
  }

  async getDownloadAccess(providerFileId: string): Promise<DownloadAccessResult> {
    const streamResult = await this.downloadStream(providerFileId);
    return {
      mode: "stream",
      streamResult,
    };
  }

  async downloadStream(providerFileId: string): Promise<DownloadStreamResult> {
    try {
      const meta = await this.getMetadata(providerFileId);
      if (meta.isFolder) {
        throw new ValidationError("Cannot download a folder directly");
      }

      // Google Docs/Sheets/Slides require export rather than raw media download
      const isGoogleWorkspaceDoc = meta.mimeType?.startsWith("application/vnd.google-apps.");
      if (isGoogleWorkspaceDoc) {
        const exportMime =
          meta.mimeType === "application/vnd.google-apps.spreadsheet"
            ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            : meta.mimeType === "application/vnd.google-apps.presentation"
              ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
              : "application/pdf";

        const exported = await this.driveClient.files.export(
          { fileId: providerFileId, mimeType: exportMime },
          { responseType: "stream" },
        );

        return {
          stream: exported.data as unknown as Readable,
          name: `${meta.name}.${exportMime === "application/pdf" ? "pdf" : "bin"}`,
          mimeType: exportMime,
        };
      }

      const response = await this.driveClient.files.get(
        { fileId: providerFileId, alt: "media", supportsAllDrives: true },
        { responseType: "stream" },
      );

      return {
        stream: response.data as unknown as Readable,
        name: meta.name,
        mimeType: meta.mimeType || "application/octet-stream",
        size: meta.size,
        etag: meta.checksum,
      };
    } catch (error) {
      mapDriveError(error, "Failed to download file from Google Drive");
    }
  }

  async nativeCopy(
    sourceFileId: string,
    destinationParentId: string | undefined,
    destinationName: string,
  ): Promise<ProviderFile> {
    try {
      const response = await this.driveClient.files.copy({
        fileId: sourceFileId,
        requestBody: {
          name: destinationName,
          parents: destinationParentId ? [destinationParentId] : undefined,
        },
        fields: DRIVE_FILE_FIELDS,
        supportsAllDrives: true,
      });
      return normalizeDriveFile(response.data);
    } catch (error) {
      mapDriveError(error, "Failed to copy file in Google Drive");
    }
  }

  async searchFiles(query: string, pageSize = 50): Promise<ProviderFile[]> {
    try {
      const escaped = escapeDriveQueryValue(query);
      const response = await this.driveClient.files.list({
        q: `name contains '${escaped}' and trashed = false`,
        pageSize: Math.min(Math.max(pageSize, 1), 100),
        fields: `files(${DRIVE_FILE_FIELDS})`,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });

      return (response.data.files ?? []).filter((f) => Boolean(f.id)).map(normalizeDriveFile);
    } catch (error) {
      mapDriveError(error, "Failed to search Google Drive files");
    }
  }

  async getQuota(): Promise<QuotaInfo> {
    try {
      const response = await this.driveClient.about.get({
        fields: "storageQuota(limit,usage)",
      });
      const quotaRaw = response.data.storageQuota;
      const usedBytes = quotaRaw?.usage ? Number.parseInt(quotaRaw.usage, 10) : undefined;
      const totalBytes = quotaRaw?.limit ? Number.parseInt(quotaRaw.limit, 10) : undefined;

      return {
        available: usedBytes !== undefined,
        usedBytes,
        totalBytes,
        freeBytes:
          totalBytes !== undefined && usedBytes !== undefined
            ? Math.max(0, totalBytes - usedBytes)
            : undefined,
      };
    } catch {
      return { available: false };
    }
  }

  async getStartSyncCursor(): Promise<string> {
    try {
      const res = await this.driveClient.changes.getStartPageToken({
        supportsAllDrives: true,
      });
      if (!res.data.startPageToken) {
        throw new ProviderError("Google Drive did not return a start page token");
      }
      return res.data.startPageToken;
    } catch (error) {
      mapDriveError(error, "Failed to get Google Drive sync cursor");
    }
  }

  async listChanges(cursor: string): Promise<ChangesPageResult> {
    try {
      const res = await this.driveClient.changes.list({
        pageToken: cursor,
        includeItemsFromAllDrives: true,
        supportsAllDrives: true,
        fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${DRIVE_FILE_FIELDS}))`,
      });

      const changes = (res.data.changes ?? [])
        .filter((c) => Boolean(c.fileId))
        .map((c) => ({
          providerFileId: c.fileId as string,
          removed: Boolean(c.removed) || Boolean(c.file?.trashed),
          file: c.file && !c.removed ? normalizeDriveFile(c.file) : undefined,
        }));

      return {
        changes,
        nextCursor: res.data.nextPageToken ?? res.data.newStartPageToken ?? cursor,
        hasMore: Boolean(res.data.nextPageToken),
      };
    } catch (error) {
      mapDriveError(error, "Failed to list Google Drive changes");
    }
  }
}
