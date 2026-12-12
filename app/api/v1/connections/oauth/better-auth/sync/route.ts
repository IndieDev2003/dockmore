import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { OAUTH_STORAGE_PROVIDER_SLUGS } from "@/lib/auth/storage-oauth-providers";
import { syncBetterAuthStorageConnection } from "@/lib/auth/storage-oauth-sync";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";

const syncStorageOAuthSchema = z.object({
  provider: z.enum(OAUTH_STORAGE_PROVIDER_SLUGS),
  betterAuthAccountId: z.string().min(1).optional(),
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

    const parsed = syncStorageOAuthSchema.parse(rawBody);

    const connection = await syncBetterAuthStorageConnection({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      provider: parsed.provider,
      betterAuthAccountId: parsed.betterAuthAccountId,
      customName: parsed.name,
    });

    return apiOk({ connection });
  } catch (error) {
    return handleApiError(error);
  }
}
