import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { getMultipartPartUrl } from "@/modules/uploads/upload.service";

const partSchema = z.object({
  partNumber: z.coerce.number().int().min(1).max(10_000),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = partSchema.parse(body);

    const result = await getMultipartPartUrl({
      workspaceId: ctx.workspaceId,
      uploadSessionId: id,
      partNumber: parsed.partNumber,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
