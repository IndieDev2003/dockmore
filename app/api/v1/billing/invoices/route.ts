import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { listWorkspaceInvoices } from "@/modules/billing/billing.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const invoices = await listWorkspaceInvoices(ctx.workspaceId);
    return apiOk({ invoices });
  } catch (error) {
    return handleApiError(error);
  }
}
