import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { resolveOwnedConnectionAdapter } from "@/modules/connections/connection.service";
import type { QuotaInfo } from "@/providers/contracts/storage-provider";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "connections:quota", ctx.workspaceIdStr, {
      limit: 60,
      windowSeconds: 60,
    });
    const { id } = await context.params;
    const { connection, adapter } = await resolveOwnedConnectionAdapter(ctx.workspaceId, id);

    let quota: QuotaInfo = { available: false };
    if (connection.capabilities?.supportsQuota && connection.status === "active") {
      try {
        quota = await adapter.getQuota();
      } catch {
        quota = { available: false };
      }
    }

    const storageBudgetBytes =
      typeof connection.providerConfig?.storageBudgetBytes === "number" &&
      Number.isFinite(connection.providerConfig.storageBudgetBytes) &&
      connection.providerConfig.storageBudgetBytes > 0
        ? connection.providerConfig.storageBudgetBytes
        : null;

    const response = apiOk({
      connectionId: connection._id.toString(),
      provider: connection.provider,
      bucket:
        typeof connection.providerConfig?.bucket === "string"
          ? connection.providerConfig.bucket
          : null,
      accountId:
        typeof connection.providerConfig?.accountId === "string"
          ? connection.providerConfig.accountId
          : null,
      storageBudgetBytes,
      quota,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
