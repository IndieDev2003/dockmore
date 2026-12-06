import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { createTransferSchema } from "@/lib/validation/schemas";
import type { TransferStatus } from "@/models/transfer-job.model";
import {
  createTransferJob,
  listUserTransfers,
} from "@/modules/transfers/transfer.service";

const ALLOWED_STATUSES = new Set<TransferStatus>([
  "queued",
  "preparing",
  "transferring",
  "verifying",
  "completed",
  "failed",
  "cancelled",
]);

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "transfers:list", ctx.workspaceIdStr);
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status")?.trim() as TransferStatus | undefined;
    const status = statusParam && ALLOWED_STATUSES.has(statusParam) ? statusParam : undefined;
    const page = Number.parseInt(searchParams.get("page") ?? "1", 10);
    const pageSize = Number.parseInt(searchParams.get("pageSize") ?? "50", 10);

    const result = await listUserTransfers({
      workspaceId: ctx.workspaceId,
      status,
      page: Number.isNaN(page) ? 1 : page,
      pageSize: Number.isNaN(pageSize) ? 50 : pageSize,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "transfers:create", ctx.workspaceIdStr, {
      limit: 30,
      windowSeconds: 60,
    });
    const body: unknown = await request.json();
    const parsed = createTransferSchema.parse(body);

    const headerKey = request.headers.get("idempotency-key")?.trim() || undefined;
    const result = await createTransferJob({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      ...parsed,
      idempotencyKey: parsed.idempotencyKey ?? headerKey,
    });

    return apiOk(result, result.deduplicated ? 200 : 202);
  } catch (error) {
    return handleApiError(error);
  }
}
