import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { searchQuerySchema } from "@/lib/validation/schemas";
import { searchIndexedFiles } from "@/modules/search/search.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "search", ctx.workspaceIdStr);
    const { searchParams } = new URL(request.url);
    const rawParams = Object.fromEntries(searchParams.entries());
    const parsed = searchQuerySchema.parse(rawParams);

    const result = await searchIndexedFiles({
      workspaceId: ctx.workspaceId,
      ...parsed,
    });

    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
