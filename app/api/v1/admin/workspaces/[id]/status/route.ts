import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminContext } from "@/lib/authorization/tenant";
import { setAdminWorkspaceStatus } from "@/modules/admin/admin.service";

const statusSchema = z.object({
  status: z.enum(["active", "suspended"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireAdminContext(request);
    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = statusSchema.parse(body);

    const updated = await setAdminWorkspaceStatus({
      adminUserId: ctx.user.id,
      workspaceId: id,
      status: parsed.status,
    });
    return apiOk(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
