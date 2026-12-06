import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { bulkDeleteItems } from "@/modules/files/file.service";

const bulkDeleteSchema = z.object({
  items: z
    .array(
      z.object({
        connectionId: z.string().trim().min(1),
        providerFileId: z.string().trim().min(1),
      }),
    )
    .min(1)
    .max(100),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "files:bulk-delete", ctx.workspaceIdStr, {
      limit: 20,
      windowSeconds: 60,
    });
    const body: unknown = await request.json();
    const parsed = bulkDeleteSchema.parse(body);

    const report = await bulkDeleteItems({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      items: parsed.items,
    });
    return apiOk(report);
  } catch (error) {
    return handleApiError(error);
  }
}
