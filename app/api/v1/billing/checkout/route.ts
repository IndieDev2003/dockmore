import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { createCheckoutSessionForWorkspace } from "@/modules/billing/billing.service";

const checkoutSchema = z.object({
  planCode: z.enum(["pro", "power"]),
  billingInterval: z.enum(["monthly", "yearly"]),
  provider: z.enum(["stripe", "razorpay"]).optional(),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "billing:checkout", ctx.workspaceIdStr, {
      limit: 15,
      windowSeconds: 60,
    });
    const body: unknown = await request.json();
    const parsed = checkoutSchema.parse(body);

    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
    const session = await createCheckoutSessionForWorkspace({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      email: ctx.user.email,
      name: ctx.user.name,
      planCode: parsed.planCode,
      billingInterval: parsed.billingInterval,
      returnUrl: `${appUrl.replace(/\/+$/, "")}/billing`,
      provider: parsed.provider,
    });

    return apiOk(session);
  } catch (error) {
    console.log("Error in billing checkout route:", error);
    return handleApiError(error);
  }
}
