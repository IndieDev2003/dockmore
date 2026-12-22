import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { verifyCheckoutPaymentForWorkspace } from "@/modules/billing/billing.service";

const verifyCheckoutSchema = z.object({
  provider: z.enum(["payu", "stripe"]).default("payu"),
  paymentId: z.string().trim().max(128).default(""),
  subscriptionId: z.string().trim().min(1).max(128),
  signature: z.string().trim().max(256).default(""),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "billing:verify", ctx.workspaceIdStr, {
      limit: 20,
      windowSeconds: 60,
    });
    const body: unknown = await request.json();
    const parsed = verifyCheckoutSchema.parse(body);

    const result = await verifyCheckoutPaymentForWorkspace({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      provider: parsed.provider,
      paymentId: parsed.paymentId,
      subscriptionId: parsed.subscriptionId,
      signature: parsed.signature,
    });

    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
