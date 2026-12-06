import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { providerTypeSchema } from "@/lib/validation/schemas";
import {
  listAllIndexedFiles,
  listConnectionFiles,
} from "@/modules/files/file.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "files:list", ctx.workspaceIdStr);
    const { searchParams } = new URL(request.url);
    const connectionId = searchParams.get("connectionId")?.trim();

    if (connectionId) {
      const parentId = searchParams.get("parentId")?.trim() || undefined;
      const pageToken = searchParams.get("pageToken")?.trim() || undefined;
      const pageSize = Number.parseInt(searchParams.get("pageSize") ?? "100", 10);

      const data = await listConnectionFiles({
        userId: ctx.user.id,
        workspaceId: ctx.workspaceId,
        connectionId,
        parentId,
        pageToken,
        pageSize: Number.isNaN(pageSize) ? 100 : pageSize,
      });
      return apiOk(data);
    }

    const providerRaw = searchParams.get("provider")?.trim();
    const provider = providerRaw ? providerTypeSchema.parse(providerRaw) : undefined;
    const typeRaw = searchParams.get("type");
    const type = typeRaw === "folder" || typeRaw === "file" ? typeRaw : "all";
    const sortByRaw = searchParams.get("sortBy");
    const sortBy =
      sortByRaw === "name" || sortByRaw === "size" || sortByRaw === "modifiedAt"
        ? sortByRaw
        : "modifiedAt";
    const sortDir = searchParams.get("sortDir") === "asc" ? "asc" : "desc";
    const page = Number.parseInt(searchParams.get("page") ?? "1", 10);
    const pageSize = Number.parseInt(searchParams.get("pageSize") ?? "50", 10);

    const data = await listAllIndexedFiles({
      workspaceId: ctx.workspaceId,
      provider,
      type,
      sortBy,
      sortDir,
      page: Number.isNaN(page) ? 1 : page,
      pageSize: Number.isNaN(pageSize) ? 50 : pageSize,
    });

    return apiOk(data);
  } catch (error) {
    return handleApiError(error);
  }
}
