import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import {
  CLOUDFLARE_R2_BUCKET_NAME_REGEX,
  createCloudflareR2Bucket,
  listCloudflareR2Buckets,
} from "@/modules/cloudflare/cloudflare-r2.service";

const createBucketSchema = z.object({
  accountId: z.string().trim().min(8, "Cloudflare account ID is required"),
  name: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      CLOUDFLARE_R2_BUCKET_NAME_REGEX,
      "Bucket name must be 3-63 characters using lowercase letters, numbers, and hyphens",
    ),
  locationHint: z.enum(["wnam", "enam", "weur", "eeur", "apac", "oc"]).optional(),
  storageClass: z.enum(["Standard", "InfrequentAccess"]).optional(),
  jurisdiction: z.enum(["default", "eu", "fedramp"]).optional(),
});

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const url = new URL(request.url);
    const accountId = url.searchParams.get("accountId")?.trim();
    if (!accountId) {
      throw new ValidationError("Query parameter 'accountId' is required");
    }
    const includeUsage = url.searchParams.get("includeUsage") === "true";
    const result = await listCloudflareR2Buckets(ctx.user.id, accountId, { includeUsage });
    const response = apiOk(result);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ValidationError("Invalid JSON request body");
    }

    const parsed = createBucketSchema.parse(rawBody);
    const created = await createCloudflareR2Bucket({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      accountId: parsed.accountId,
      name: parsed.name,
      locationHint: parsed.locationHint,
      storageClass: parsed.storageClass,
      jurisdiction: parsed.jurisdiction,
    });

    return apiOk(created, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
