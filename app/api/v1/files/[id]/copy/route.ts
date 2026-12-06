import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { safeNameSchema } from "@/lib/validation/schemas";
import { createTransferJob } from "@/modules/transfers/transfer.service";

const fileTransferBodySchema = z.object({
  sourceConnectionId: z.string().trim().min(1),
  destinationConnectionId: z.string().trim().min(1),
  destinationParentId: z.string().trim().optional(),
  destinationName: safeNameSchema.optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const sourceFileId = decodeURIComponent(id);
    const body: unknown = await request.json();
    const parsed = fileTransferBodySchema.parse(body);

    const result = await createTransferJob({
      userId: user.id,
      sourceConnectionId: parsed.sourceConnectionId,
      destinationConnectionId: parsed.destinationConnectionId,
      sourceFileId,
      destinationParentId: parsed.destinationParentId,
      destinationName: parsed.destinationName,
      operation: "copy",
      idempotencyKey:
        parsed.idempotencyKey ?? request.headers.get("idempotency-key")?.trim() ?? undefined,
    });

    return apiOk(result, result.deduplicated ? 200 : 202);
  } catch (error) {
    return handleApiError(error);
  }
}
