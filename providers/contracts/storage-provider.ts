import type { Readable } from "node:stream";
import type { ProviderType } from "@/lib/validation/schemas";

export interface ProviderCapabilities {
  supportsFolders: boolean;
  supportsMultipartUpload: boolean;
  supportsResumableUpload: boolean;
  supportsNativeCopy: boolean;
  supportsMove: boolean;
  supportsSearch: boolean;
  supportsWebhooks: boolean;
  supportsSharing: boolean;
  supportsQuota: boolean;
}

export interface ProviderFile {
  providerFileId: string;
  parentId?: string;
  name: string;
  mimeType?: string;
  size?: number;
  isFolder: boolean;
  createdAt?: Date;
  modifiedAt?: Date;
  webUrl?: string;
  thumbnailUrl?: string;
  etag?: string;
  checksum?: string;
  trashed?: boolean;
}

export interface ListFilesOptions {
  parentId?: string;
  pageToken?: string;
  pageSize?: number;
  recursive?: boolean;
}

export interface ListFilesResult {
  items: ProviderFile[];
  nextPageToken?: string;
}

export interface QuotaInfo {
  available: boolean;
  usedBytes?: number;
  totalBytes?: number;
  freeBytes?: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  accountLabel?: string;
  quota?: QuotaInfo;
}

export interface UploadInitOptions {
  parentId?: string;
  fileName: string;
  mimeType: string;
  size: number;
  multipart?: boolean;
}

export interface UploadInitResult {
  strategy: "presigned" | "multipart" | "server";
  providerFileId: string;
  uploadUrl?: string;
  multipartUploadId?: string;
  partSizeBytes?: number;
  totalParts?: number;
  expiresAt: Date;
}

export interface CompletedPart {
  partNumber: number;
  etag: string;
}

export interface DownloadStreamResult {
  stream: Readable;
  name: string;
  mimeType: string;
  size?: number;
  etag?: string;
}

export interface DownloadAccessResult {
  mode: "presigned_url" | "stream";
  url?: string;
  expiresAt?: Date;
  streamResult?: DownloadStreamResult;
}

export interface ChangesPageResult {
  changes: Array<{
    providerFileId: string;
    removed: boolean;
    file?: ProviderFile;
  }>;
  nextCursor?: string;
  hasMore: boolean;
}

export interface StorageProviderAdapter {
  readonly provider: ProviderType;
  readonly capabilities: ProviderCapabilities;

  testConnection(): Promise<ConnectionTestResult>;
  listFiles(options?: ListFilesOptions): Promise<ListFilesResult>;
  getMetadata(providerFileId: string): Promise<ProviderFile>;
  createFolder(name: string, parentId?: string): Promise<ProviderFile>;
  renameItem(providerFileId: string, newName: string): Promise<ProviderFile>;
  deleteItem(providerFileId: string): Promise<void>;

  initUpload(options: UploadInitOptions): Promise<UploadInitResult>;
  getMultipartPartUrl?(
    providerFileId: string,
    uploadId: string,
    partNumber: number,
  ): Promise<{ url: string; expiresAt: Date }>;
  completeMultipartUpload?(
    providerFileId: string,
    uploadId: string,
    parts: CompletedPart[],
  ): Promise<ProviderFile>;
  abortMultipartUpload?(providerFileId: string, uploadId: string): Promise<void>;

  uploadStream(options: {
    parentId?: string;
    fileName: string;
    mimeType: string;
    size?: number;
    stream: Readable | Buffer;
    onProgress?: (transferredBytes: number) => void;
  }): Promise<ProviderFile>;

  getDownloadAccess(providerFileId: string, inline?: boolean): Promise<DownloadAccessResult>;
  downloadStream(providerFileId: string): Promise<DownloadStreamResult>;

  nativeCopy?(
    sourceFileId: string,
    destinationParentId: string | undefined,
    destinationName: string,
  ): Promise<ProviderFile>;

  searchFiles?(query: string, pageSize?: number): Promise<ProviderFile[]>;
  getQuota(): Promise<QuotaInfo>;

  getStartSyncCursor?(): Promise<string>;
  listChanges?(cursor: string): Promise<ChangesPageResult>;
}
