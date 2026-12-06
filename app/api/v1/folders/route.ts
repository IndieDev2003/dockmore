import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { createFolderSchema } from "@/lib/validation/schemas";
import { createFolder } from "@/modules/files/file.service";

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "folders:create", ctx.workspaceIdStr, {
      limit: 40,
      windowSeconds: 60,
    });
    const body: unknown = await request.json();
    const parsed = createFolderSchema.parse(body);

    const folder = await createFolder({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId: parsed.connectionId,
      parentId: parsed.parentId,
      name: parsed.name,
    });

    return apiOk({ folder }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
