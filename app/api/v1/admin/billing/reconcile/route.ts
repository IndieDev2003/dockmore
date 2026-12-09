import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { runBillingReconciliationAudit } from "@/modules/billing/billing.service";

export async function POST(request: Request) {
  try {
    const ctx = await requireAdminPermission("billing_management", request);
    await enforceApiRateLimit(request, "admin-billing-reconcile", ctx.user.id, {
      limit: 10,
      windowSeconds: 300,
    });

    const result = await runBillingReconciliationAudit({
      adminUserId: ctx.user.id,
      reason: "manual",
    });

    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
