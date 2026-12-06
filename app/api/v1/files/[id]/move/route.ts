import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { safeNameSchema } from "@/lib/validation/schemas";
import { createTransferJob } from "@/modules/transfers/transfer.service";

const fileTransferBodySchema = z.object({
  sourceConnectionId: z.string().trim().min(1),
  destinationConnectionId: z.string().trim().min(1),
  destinationParentId: z.string().trim().optional(),
  destinationName: safeNameSchema.optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "transfers:create", ctx.workspaceIdStr, {
      limit: 30,
      windowSeconds: 60,
    });
    const { id } = await context.params;
    const sourceFileId = decodeURIComponent(id);
    const body: unknown = await request.json();
    const parsed = fileTransferBodySchema.parse(body);

    const result = await createTransferJob({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      sourceConnectionId: parsed.sourceConnectionId,
      destinationConnectionId: parsed.destinationConnectionId,
      sourceFileId,
      destinationParentId: parsed.destinationParentId,
      destinationName: parsed.destinationName,
      operation: "move",
      idempotencyKey:
        parsed.idempotencyKey ?? request.headers.get("idempotency-key")?.trim() ?? undefined,
    });

    return apiOk(result, result.deduplicated ? 200 : 202);
  } catch (error) {
    return handleApiError(error);
  }
}
