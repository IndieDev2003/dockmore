import { PassThrough, Readable } from "node:stream";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NotFoundError, ProviderError, ValidationError } from "@/lib/errors";
import type { S3Preset } from "@/lib/validation/schemas";
import type {
  CompletedPart,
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

export interface S3AdapterConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
  preset?: S3Preset;
}

const PRESIGNED_URL_TTL_SECONDS = 300; // 5 minutes
const MULTIPART_CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB (S3 min part size is 5 MB)

export const S3_CAPABILITIES: ProviderCapabilities = {
  supportsFolders: true,
  supportsMultipartUpload: true,
  supportsResumableUpload: true,
  supportsNativeCopy: true,
  supportsMove: true,
  supportsSearch: false,
  supportsWebhooks: false,
  supportsSharing: false,
  supportsQuota: false,
};

export function normalizeS3Prefix(parentId?: string): string {
  if (!parentId || parentId === "/" || parentId === ".") {
    return "";
  }
  const cleaned = parentId.replace(/^\/+/, "").replace(/\/+$/, "");
  if (cleaned.split("/").some((segment) => segment === "..")) {
    throw new ValidationError("Invalid folder path");
  }
  return cleaned ? `${cleaned}/` : "";
}

export function normalizeS3Key(key: string): string {
  const cleaned = key.replace(/^\/+/, "");
  if (!cleaned || cleaned.split("/").some((segment) => segment === "..")) {
    throw new ValidationError("Invalid object key");
  }
  return cleaned;
}

export function extractNameFromKey(key: string): string {
  const trimmed = key.endsWith("/") ? key.slice(0, -1) : key;
  const idx = trimmed.lastIndexOf("/");
  return idx >= 0 ? trimmed.slice(idx + 1) : trimmed;
}

export function extractParentFromKey(key: string): string | undefined {
  const trimmed = key.endsWith("/") ? key.slice(0, -1) : key;
  const idx = trimmed.lastIndexOf("/");
  return idx > 0 ? `${trimmed.slice(0, idx)}/` : undefined;
}

function encodeCopySource(bucket: string, key: string): string {
  const encodedKey = key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${encodeURIComponent(bucket)}/${encodedKey}`;
}

function inferMimeType(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    pdf: "application/pdf",
    txt: "text/plain",
    md: "text/markdown",
    json: "application/json",
    csv: "text/csv",
    html: "text/html",
    css: "text/css",
    js: "application/javascript",
    ts: "application/typescript",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    mp4: "video/mp4",
    webm: "video/webm",
    zip: "application/zip",
  };
  return map[ext] ?? "application/octet-stream";
}

function mapS3Error(error: unknown, fallbackMessage: string): never {
  if (
    error instanceof NotFoundError ||
    error instanceof ValidationError ||
    error instanceof ProviderError
  ) {
    throw error;
  }

  const errObj = error as {
    name?: string;
    message?: string;
    $metadata?: { httpStatusCode?: number };
    Code?: string;
  };
  const status = errObj?.$metadata?.httpStatusCode;
  const code = errObj?.Code ?? errObj?.name ?? "S3_ERROR";

  if (status === 404 || code === "NoSuchKey" || code === "NotFound") {
    throw new NotFoundError("Object or bucket not found in S3 storage", "S3_NOT_FOUND");
  }

  if (
    status === 403 ||
    code === "AccessDenied" ||
    code === "InvalidAccessKeyId" ||
    code === "SignatureDoesNotMatch"
  ) {
    throw new ProviderError("S3 authentication or permission denied", {
      code: "S3_ACCESS_DENIED",
      statusCode: 403,
      cause: error,
    });
  }

  if (status === 429 || code === "SlowDown" || code === "Throttling") {
    throw new ProviderError("S3 provider rate limit exceeded", {
      code: "S3_RATE_LIMITED",
      statusCode: 429,
      cause: error,
    });
  }

  throw new ProviderError(fallbackMessage, {
    code: "S3_PROVIDER_ERROR",
    statusCode: status && status >= 400 && status < 600 ? status : 502,
    cause: error,
  });
}

export class S3StorageAdapter implements StorageProviderAdapter {
  public readonly provider = "s3" as const;
  public readonly capabilities: ProviderCapabilities = S3_CAPABILITIES;

  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: S3AdapterConfig, clientOverride?: S3Client) {
    this.bucket = config.bucket;
    this.client =
      clientOverride ??
      new S3Client({
        endpoint: config.endpoint,
        region: config.region || "auto",
        forcePathStyle: config.forcePathStyle ?? config.preset === "custom_s3",
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
        maxAttempts: 3,
      });
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return {
        ok: true,
        message: `Connected to bucket "${this.bucket}"`,
        accountLabel: this.bucket,
        quota: { available: false },
      };
    } catch (headErr) {
      // Some S3-compatible providers restrict HeadBucket but allow ListObjectsV2
      try {
        await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, MaxKeys: 1 }));
        return {
          ok: true,
          message: `Connected to bucket "${this.bucket}"`,
          accountLabel: this.bucket,
          quota: { available: false },
        };
      } catch (listErr) {
        mapS3Error(listErr ?? headErr, `Failed to access S3 bucket "${this.bucket}"`);
      }
    }
  }

  async listFiles(options?: ListFilesOptions): Promise<ListFilesResult> {
    const prefix = normalizeS3Prefix(options?.parentId);
    const maxKeys = Math.min(Math.max(options?.pageSize ?? 100, 1), 1000);
    const recursive = options?.recursive ?? false;

    try {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix || undefined,
          Delimiter: recursive ? undefined : "/",
          MaxKeys: maxKeys,
          ContinuationToken: options?.pageToken || undefined,
        }),
      );

      const items: ProviderFile[] = [];
      const seenFolders = new Set<string>();

      for (const commonPrefix of response.CommonPrefixes ?? []) {
        const folderKey = commonPrefix.Prefix;
        if (!folderKey || folderKey === prefix) continue;
        seenFolders.add(folderKey);
        items.push({
          providerFileId: folderKey,
          parentId: extractParentFromKey(folderKey),
          name: extractNameFromKey(folderKey),
          isFolder: true,
          mimeType: "inode/directory",
          trashed: false,
        });
      }

      for (const obj of response.Contents ?? []) {
        if (!obj.Key || obj.Key === prefix) continue;

        if (obj.Key.endsWith("/")) {
          if (seenFolders.has(obj.Key)) continue;
          seenFolders.add(obj.Key);
          items.push({
            providerFileId: obj.Key,
            parentId: extractParentFromKey(obj.Key),
            name: extractNameFromKey(obj.Key),
            isFolder: true,
            mimeType: "inode/directory",
            modifiedAt: obj.LastModified,
            etag: obj.ETag?.replace(/"/g, ""),
            trashed: false,
          });
          continue;
        }

        const name = extractNameFromKey(obj.Key);
        items.push({
          providerFileId: obj.Key,
          parentId: extractParentFromKey(obj.Key),
          name,
          mimeType: inferMimeType(name),
          size: obj.Size ?? 0,
          isFolder: false,
          modifiedAt: obj.LastModified,
          etag: obj.ETag?.replace(/"/g, ""),
          trashed: false,
        });
      }

      return {
        items,
        nextPageToken: response.IsTruncated ? response.NextContinuationToken : undefined,
      };
    } catch (error) {
      mapS3Error(error, "Failed to list S3 objects");
    }
  }

  async getMetadata(providerFileId: string): Promise<ProviderFile> {
    const key = normalizeS3Key(providerFileId);
    const isFolder = key.endsWith("/");

    try {
      const head = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );

      const name = extractNameFromKey(key);
      return {
        providerFileId: key,
        parentId: extractParentFromKey(key),
        name,
        mimeType: isFolder ? "inode/directory" : head.ContentType || inferMimeType(name),
        size: isFolder ? undefined : (head.ContentLength ?? 0),
        isFolder,
        modifiedAt: head.LastModified,
        etag: head.ETag?.replace(/"/g, ""),
        checksum: head.ChecksumSHA256 ?? head.ETag?.replace(/"/g, ""),
        trashed: false,
      };
    } catch (error) {
      if (isFolder) {
        // Virtual folders in S3 may not have an explicit placeholder object.
        const probe = await this.client.send(
          new ListObjectsV2Command({
            Bucket: this.bucket,
            Prefix: key,
            MaxKeys: 1,
          }),
        );
        if ((probe.KeyCount ?? 0) > 0) {
          return {
            providerFileId: key,
            parentId: extractParentFromKey(key),
            name: extractNameFromKey(key),
            mimeType: "inode/directory",
            isFolder: true,
            trashed: false,
          };
        }
      }
      mapS3Error(error, "Failed to fetch S3 object metadata");
    }
  }

  async createFolder(name: string, parentId?: string): Promise<ProviderFile> {
    const prefix = normalizeS3Prefix(parentId);
    const folderKey = `${prefix}${name}/`;

    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: folderKey,
          Body: new Uint8Array(0),
          ContentType: "application/x-directory",
        }),
      );

      return {
        providerFileId: folderKey,
        parentId: prefix || undefined,
        name,
        mimeType: "inode/directory",
        isFolder: true,
        modifiedAt: new Date(),
        trashed: false,
      };
    } catch (error) {
      mapS3Error(error, "Failed to create folder in S3");
    }
  }

  async renameItem(providerFileId: string, newName: string): Promise<ProviderFile> {
    const sourceKey = normalizeS3Key(providerFileId);
    const parentPrefix = extractParentFromKey(sourceKey) ?? "";
    const isFolder = sourceKey.endsWith("/");
    const targetKey = isFolder ? `${parentPrefix}${newName}/` : `${parentPrefix}${newName}`;

    if (sourceKey === targetKey) {
      return this.getMetadata(sourceKey);
    }

    try {
      if (!isFolder) {
        await this.client.send(
          new CopyObjectCommand({
            Bucket: this.bucket,
            Key: targetKey,
            CopySource: encodeCopySource(this.bucket, sourceKey),
          }),
        );
        // Verify destination exists before deleting source
        const metadata = await this.getMetadata(targetKey);
        await this.client.send(
          new DeleteObjectCommand({
            Bucket: this.bucket,
            Key: sourceKey,
          }),
        );
        return metadata;
      }

      // Folder rename: copy all children under the prefix, then remove old keys
      let continuationToken: string | undefined;
      const keysToDelete: string[] = [];
      do {
        const listed = await this.client.send(
          new ListObjectsV2Command({
            Bucket: this.bucket,
            Prefix: sourceKey,
            ContinuationToken: continuationToken,
          }),
        );

        for (const obj of listed.Contents ?? []) {
          if (!obj.Key) continue;
          const relative = obj.Key.slice(sourceKey.length);
          const newChildKey = `${targetKey}${relative}`;
          await this.client.send(
            new CopyObjectCommand({
              Bucket: this.bucket,
              Key: newChildKey,
              CopySource: encodeCopySource(this.bucket, obj.Key),
            }),
          );
          keysToDelete.push(obj.Key);
        }

        continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
      } while (continuationToken);

      if (keysToDelete.length === 0) {
        await this.createFolder(newName, parentPrefix || undefined);
      } else {
        for (let i = 0; i < keysToDelete.length; i += 1000) {
          const batch = keysToDelete.slice(i, i + 1000);
          await this.client.send(
            new DeleteObjectsCommand({
              Bucket: this.bucket,
              Delete: {
                Objects: batch.map((Key) => ({ Key })),
                Quiet: true,
              },
            }),
          );
        }
      }

      return {
        providerFileId: targetKey,
        parentId: parentPrefix || undefined,
        name: newName,
        mimeType: "inode/directory",
        isFolder: true,
        modifiedAt: new Date(),
        trashed: false,
      };
    } catch (error) {
      mapS3Error(error, "Failed to rename S3 item");
    }
  }

  async deleteItem(providerFileId: string): Promise<void> {
    const key = normalizeS3Key(providerFileId);
    const isFolder = key.endsWith("/");

    try {
      if (!isFolder) {
        await this.client.send(
          new DeleteObjectCommand({
            Bucket: this.bucket,
            Key: key,
          }),
        );
        return;
      }

      let continuationToken: string | undefined;
      do {
        const listed = await this.client.send(
          new ListObjectsV2Command({
            Bucket: this.bucket,
            Prefix: key,
            ContinuationToken: continuationToken,
          }),
        );

        const keys = (listed.Contents ?? [])
          .map((item) => item.Key)
          .filter((k): k is string => Boolean(k));

        if (keys.length > 0) {
          await this.client.send(
            new DeleteObjectsCommand({
              Bucket: this.bucket,
              Delete: {
                Objects: keys.map((Key) => ({ Key })),
                Quiet: true,
              },
            }),
          );
        }

        continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
      } while (continuationToken);
    } catch (error) {
      mapS3Error(error, "Failed to delete S3 item");
    }
  }

  async initUpload(options: UploadInitOptions): Promise<UploadInitResult> {
    const prefix = normalizeS3Prefix(options.parentId);
    const key = `${prefix}${options.fileName}`;
    const expiresAt = new Date(Date.now() + PRESIGNED_URL_TTL_SECONDS * 1000);
    const useMultipart = Boolean(options.multipart) || options.size > 50 * 1024 * 1024;

    try {
      if (useMultipart) {
        const created = await this.client.send(
          new CreateMultipartUploadCommand({
            Bucket: this.bucket,
            Key: key,
            ContentType: options.mimeType,
          }),
        );
        if (!created.UploadId) {
          throw new ProviderError("S3 did not return a multipart UploadId");
        }
        const totalParts = Math.max(1, Math.ceil(options.size / MULTIPART_CHUNK_SIZE));
        return {
          strategy: "multipart",
          providerFileId: key,
          multipartUploadId: created.UploadId,
          partSizeBytes: MULTIPART_CHUNK_SIZE,
          totalParts,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1h session window
        };
      }

      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: options.mimeType,
      });
      const uploadUrl = await getSignedUrl(this.client, command, {
        expiresIn: PRESIGNED_URL_TTL_SECONDS,
      });

      return {
        strategy: "presigned",
        providerFileId: key,
        uploadUrl,
        expiresAt,
      };
    } catch (error) {
      mapS3Error(error, "Failed to initialize S3 upload");
    }
  }

  async getMultipartPartUrl(
    providerFileId: string,
    uploadId: string,
    partNumber: number,
  ): Promise<{ url: string; expiresAt: Date }> {
    const key = normalizeS3Key(providerFileId);
    try {
      const command = new UploadPartCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        PartNumber: partNumber,
      });
      const url = await getSignedUrl(this.client, command, {
        expiresIn: PRESIGNED_URL_TTL_SECONDS,
      });
      return {
        url,
        expiresAt: new Date(Date.now() + PRESIGNED_URL_TTL_SECONDS * 1000),
      };
    } catch (error) {
      mapS3Error(error, "Failed to generate multipart upload URL");
    }
  }

  async completeMultipartUpload(
    providerFileId: string,
    uploadId: string,
    parts: CompletedPart[],
  ): Promise<ProviderFile> {
    const key = normalizeS3Key(providerFileId);
    try {
      const sortedParts = [...parts]
        .sort((a, b) => a.partNumber - b.partNumber)
        .map((part) => ({
          PartNumber: part.partNumber,
          ETag: part.etag,
        }));

      await this.client.send(
        new CompleteMultipartUploadCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
          MultipartUpload: { Parts: sortedParts },
        }),
      );

      return this.getMetadata(key);
    } catch (error) {
      mapS3Error(error, "Failed to complete S3 multipart upload");
    }
  }

  async abortMultipartUpload(providerFileId: string, uploadId: string): Promise<void> {
    const key = normalizeS3Key(providerFileId);
    try {
      await this.client.send(
        new AbortMultipartUploadCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
        }),
      );
    } catch (error) {
      mapS3Error(error, "Failed to abort S3 multipart upload");
    }
  }

  async uploadStream(options: {
    parentId?: string;
    fileName: string;
    mimeType: string;
    size?: number;
    stream: Readable | Buffer;
    onProgress?: (transferredBytes: number) => void;
  }): Promise<ProviderFile> {
    const prefix = normalizeS3Prefix(options.parentId);
    const key = `${prefix}${options.fileName}`;

    try {
      if (Buffer.isBuffer(options.stream)) {
        await this.client.send(
          new PutObjectCommand({
            Bucket: this.bucket,
            Key: key,
            Body: options.stream,
            ContentType: options.mimeType,
            ContentLength: options.stream.length,
          }),
        );
        options.onProgress?.(options.stream.length);
        return this.getMetadata(key);
      }

      // Stream into multipart chunks to avoid buffering large files in memory
      const shouldMultipart = options.size === undefined || options.size > MULTIPART_CHUNK_SIZE;
      if (!shouldMultipart && options.size !== undefined) {
        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of options.stream) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          chunks.push(buf);
          total += buf.length;
          options.onProgress?.(total);
        }
        const body = Buffer.concat(chunks);
        await this.client.send(
          new PutObjectCommand({
            Bucket: this.bucket,
            Key: key,
            Body: body,
            ContentType: options.mimeType,
            ContentLength: body.length,
          }),
        );
        return this.getMetadata(key);
      }

      const created = await this.client.send(
        new CreateMultipartUploadCommand({
          Bucket: this.bucket,
          Key: key,
          ContentType: options.mimeType,
        }),
      );
      const uploadId = created.UploadId;
      if (!uploadId) {
        throw new ProviderError("Failed to start S3 multipart upload for stream");
      }

      const uploadedParts: CompletedPart[] = [];
      let partNumber = 1;
      let totalTransferred = 0;
      let bufferedChunks: Buffer[] = [];
      let bufferedSize = 0;

      const flushPart = async () => {
        if (bufferedSize === 0) return;
        const partBuffer = Buffer.concat(bufferedChunks);
        bufferedChunks = [];
        bufferedSize = 0;

        const uploaded = await this.client.send(
          new UploadPartCommand({
            Bucket: this.bucket,
            Key: key,
            UploadId: uploadId,
            PartNumber: partNumber,
            Body: partBuffer,
            ContentLength: partBuffer.length,
          }),
        );

        uploadedParts.push({
          partNumber,
          etag: uploaded.ETag ?? "",
        });
        partNumber += 1;
        totalTransferred += partBuffer.length;
        options.onProgress?.(totalTransferred);
      };

      try {
        for await (const chunk of options.stream) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          bufferedChunks.push(buf);
          bufferedSize += buf.length;
          if (bufferedSize >= MULTIPART_CHUNK_SIZE) {
            await flushPart();
          }
        }

        if (bufferedSize > 0) {
          await flushPart();
        }

        if (uploadedParts.length === 0) {
          // Empty 0-byte file: abort multipart and write empty object
          await this.client.send(
            new AbortMultipartUploadCommand({
              Bucket: this.bucket,
              Key: key,
              UploadId: uploadId,
            }),
          );
          await this.client.send(
            new PutObjectCommand({
              Bucket: this.bucket,
              Key: key,
              Body: new Uint8Array(0),
              ContentType: options.mimeType,
            }),
          );
        } else {
          await this.completeMultipartUpload(key, uploadId, uploadedParts);
        }

        return this.getMetadata(key);
      } catch (streamError) {
        await this.client
          .send(
            new AbortMultipartUploadCommand({
              Bucket: this.bucket,
              Key: key,
              UploadId: uploadId,
            }),
          )
          .catch(() => undefined);
        throw streamError;
      }
    } catch (error) {
      mapS3Error(error, "Failed to upload stream to S3");
    }
  }

  async getDownloadAccess(providerFileId: string, inline = false): Promise<DownloadAccessResult> {
    const key = normalizeS3Key(providerFileId);
    const fileName = extractNameFromKey(key).replace(/["\r\n]/g, "_");
    const disposition = inline
      ? `inline; filename="${fileName}"`
      : `attachment; filename="${fileName}"`;

    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: disposition,
      });
      const url = await getSignedUrl(this.client, command, {
        expiresIn: PRESIGNED_URL_TTL_SECONDS,
      });

      return {
        mode: "presigned_url",
        url,
        expiresAt: new Date(Date.now() + PRESIGNED_URL_TTL_SECONDS * 1000),
      };
    } catch (error) {
      mapS3Error(error, "Failed to generate S3 download URL");
    }
  }

  async downloadStream(providerFileId: string): Promise<DownloadStreamResult> {
    const key = normalizeS3Key(providerFileId);
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );

      if (!response.Body) {
        throw new ProviderError("S3 response did not include a readable body");
      }

      let stream: Readable;
      if (response.Body instanceof Readable) {
        stream = response.Body;
      } else if (
        typeof (response.Body as { transformToWebStream?: unknown }).transformToWebStream ===
        "function"
      ) {
        const webStream = (
          response.Body as { transformToWebStream: () => ReadableStream }
        ).transformToWebStream();
        stream = Readable.fromWeb(webStream as Parameters<typeof Readable.fromWeb>[0]);
      } else {
        const pass = new PassThrough();
        const bytes = await response.Body.transformToByteArray();
        pass.end(Buffer.from(bytes));
        stream = pass;
      }

      const name = extractNameFromKey(key);
      return {
        stream,
        name,
        mimeType: response.ContentType || inferMimeType(name),
        size: response.ContentLength,
        etag: response.ETag?.replace(/"/g, ""),
      };
    } catch (error) {
      mapS3Error(error, "Failed to download S3 object");
    }
  }

  async nativeCopy(
    sourceFileId: string,
    destinationParentId: string | undefined,
    destinationName: string,
  ): Promise<ProviderFile> {
    const sourceKey = normalizeS3Key(sourceFileId);
    const destPrefix = normalizeS3Prefix(destinationParentId);
    const destKey = `${destPrefix}${destinationName}`;

    try {
      await this.client.send(
        new CopyObjectCommand({
          Bucket: this.bucket,
          Key: destKey,
          CopySource: encodeCopySource(this.bucket, sourceKey),
        }),
      );
      return this.getMetadata(destKey);
    } catch (error) {
      mapS3Error(error, "Failed to copy S3 object");
    }
  }

  async getQuota(): Promise<QuotaInfo> {
    // Standard S3 / R2 APIs do not expose account or bucket storage quotas.
    return { available: false };
  }
}
