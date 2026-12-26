import { z } from "zod";

export const PROVIDER_TYPES = [
  "s3",
  "cloudflare_r2",
  "google_drive",
  "dropbox",
  "onedrive",
  "box",
] as const;
export type ProviderType = (typeof PROVIDER_TYPES)[number];

export const S3_PRESETS = [
  "aws_s3",
  "cloudflare_r2",
  "backblaze_b2",
  "wasabi",
  "digitalocean_spaces",
  "custom_s3",
] as const;
export type S3Preset = (typeof S3_PRESETS)[number];

export const providerTypeSchema = z.enum(PROVIDER_TYPES);

function hasControlCharacters(val: string): boolean {
  for (let i = 0; i < val.length; i += 1) {
    const code = val.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export const safeNameSchema = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(255, "Name must be 255 characters or fewer")
  .refine((val) => val !== "." && val !== "..", {
    message: "Name cannot be '.' or '..'",
  })
  .refine((val) => !val.includes("/") && !val.includes("\\"), {
    message: "Name cannot contain path separators ('/' or '\\')",
  })
  .refine((val) => !hasControlCharacters(val), {
    message: "Name contains invalid control characters",
  });

export const s3CredentialsSchema = z.object({
  endpoint: z.string().trim().url("Endpoint must be a valid URL"),
  region: z.string().trim().min(1, "Region is required").max(64),
  bucket: z
    .string()
    .trim()
    .min(3, "Bucket name must be at least 3 characters")
    .max(63, "Bucket name must be 63 characters or fewer")
    .regex(/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/, "Invalid bucket name format"),
  accessKeyId: z.string().trim().min(1, "Access Key ID is required").max(256),
  secretAccessKey: z.string().trim().min(1, "Secret Access Key is required").max(512),
  forcePathStyle: z.boolean().optional().default(false),
  preset: z.enum(S3_PRESETS).optional().default("custom_s3"),
});

export const createConnectionSchema = z.discriminatedUnion("provider", [
  z.object({
    provider: z.literal("s3"),
    name: z.string().trim().min(1, "Connection name is required").max(100),
    config: s3CredentialsSchema,
  }),
]);

export const updateConnectionSchema = z.object({
  name: z.string().trim().min(1, "Connection name is required").max(100).optional(),
  storageBudgetBytes: z
    .number()
    .int()
    .positive("Storage budget must be greater than 0")
    .max(100 * 1024 ** 4, "Storage budget cannot exceed 100 TB")
    .nullable()
    .optional(),
  config: s3CredentialsSchema.partial().optional(),
});

export const createFolderSchema = z.object({
  connectionId: z.string().trim().min(1, "Connection ID is required"),
  parentId: z.string().trim().optional(),
  name: safeNameSchema,
});

export const renameItemSchema = z.object({
  connectionId: z.string().trim().min(1, "Connection ID is required"),
  name: safeNameSchema,
});

export const fileOperationTargetSchema = z.object({
  connectionId: z.string().trim().min(1, "Connection ID is required"),
});

export const uploadInitSchema = z.object({
  connectionId: z.string().trim().min(1, "Connection ID is required"),
  parentId: z.string().trim().optional(),
  fileName: safeNameSchema,
  mimeType: z.string().trim().max(255).optional().default("application/octet-stream"),
  size: z
    .number()
    .int()
    .nonnegative("File size cannot be negative")
    .max(5 * 1024 * 1024 * 1024, "Maximum single upload size is 5 GB"),
  multipart: z.boolean().optional().default(false),
});

export const uploadCompleteSchema = z.object({
  uploadSessionId: z.string().trim().min(1, "Upload session ID is required"),
  parts: z
    .array(
      z.object({
        partNumber: z.number().int().positive(),
        etag: z.string().trim().min(1),
      }),
    )
    .optional(),
});

export const createTransferSchema = z.object({
  sourceConnectionId: z.string().trim().min(1, "Source connection ID is required"),
  destinationConnectionId: z.string().trim().min(1, "Destination connection ID is required"),
  sourceFileId: z.string().trim().min(1, "Source file ID is required"),
  destinationParentId: z.string().trim().optional(),
  destinationName: safeNameSchema.optional(),
  operation: z.enum(["copy", "move"]),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  connectionId: z.string().trim().optional(),
  provider: providerTypeSchema.optional(),
  type: z
    .enum(["all", "folder", "image", "pdf", "text", "audio", "video", "other"])
    .optional()
    .default("all"),
  minSize: z.coerce.number().int().nonnegative().optional(),
  maxSize: z.coerce.number().int().nonnegative().optional(),
  modifiedAfter: z.string().datetime().optional(),
  modifiedBefore: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const favoriteToggleSchema = z.object({
  connectionId: z.string().trim().min(1),
  providerFileId: z.string().trim().min(1),
  name: safeNameSchema,
  isFolder: z.boolean(),
  mimeType: z.string().trim().optional(),
  size: z.number().int().nonnegative().optional(),
  parentId: z.string().trim().optional(),
});

export const userPreferencesSchema = z.object({
  defaultExplorerView: z.enum(["grid", "list"]).optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  itemsPerPage: z.number().int().min(10).max(100).optional(),
  autoSyncEnabled: z.boolean().optional(),
});
