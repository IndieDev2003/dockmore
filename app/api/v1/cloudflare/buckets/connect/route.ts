import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import {
  CLOUDFLARE_R2_BUCKET_NAME_REGEX,
  connectCloudflareR2BucketViaOAuth,
} from "@/modules/cloudflare/cloudflare-r2.service";

const connectBucketSchema = z.object({
  accountId: z.string().trim().min(8, "Cloudflare account ID is required"),
  bucket: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      CLOUDFLARE_R2_BUCKET_NAME_REGEX,
      "Bucket name must be 3-63 characters using lowercase letters, numbers, and hyphens",
    ),
  jurisdiction: z.enum(["default", "eu", "fedramp"]).optional(),
  name: z.string().trim().min(1).max(100).optional(),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ValidationError("Invalid JSON request body");
    }

    const parsed = connectBucketSchema.parse(rawBody);
    const result = await connectCloudflareR2BucketViaOAuth({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      accountId: parsed.accountId,
      bucket: parsed.bucket,
      jurisdiction: parsed.jurisdiction,
      name: parsed.name,
    });

    return apiOk(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
