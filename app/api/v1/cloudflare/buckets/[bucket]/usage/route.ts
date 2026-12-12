import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import { getCloudflareR2BucketUsage } from "@/modules/cloudflare/cloudflare-r2.service";

export async function GET(request: Request, context: { params: Promise<{ bucket: string }> }) {
  try {
    const ctx = await requireTenantContext(request);
    const { bucket } = await context.params;
    const url = new URL(request.url);
    const accountId = url.searchParams.get("accountId")?.trim();
    if (!accountId) {
      throw new ValidationError("Query parameter 'accountId' is required");
    }
    const usage = await getCloudflareR2BucketUsage(
      ctx.user.id,
      accountId,
      decodeURIComponent(bucket),
    );
    const response = apiOk({ usage });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
