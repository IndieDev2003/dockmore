import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { runConnectionSync } from "@/modules/indexing/indexing.service";

const syncRequestSchema = z.object({
  connectionId: z.string().trim().min(1),
  forceFull: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "sync:run", ctx.workspaceIdStr, {
      limit: 20,
      windowSeconds: 60,
    });
    const body: unknown = await request.json();
    const parsed = syncRequestSchema.parse(body);

    const result = await runConnectionSync({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId: parsed.connectionId,
      mode: "manual",
      forceFull: parsed.forceFull,
    });

    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
