import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { cancelWorkspaceSubscription } from "@/modules/billing/billing.service";

const cancelSchema = z
  .object({
    immediate: z.boolean().optional().default(false),
  })
  .optional();

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    let immediate = false;
    try {
      const raw: unknown = await request.json();
      const parsed = cancelSchema.parse(raw);
      immediate = Boolean(parsed?.immediate);
    } catch {
      // Optional request body
    }

    const result = await cancelWorkspaceSubscription({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      immediate,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
