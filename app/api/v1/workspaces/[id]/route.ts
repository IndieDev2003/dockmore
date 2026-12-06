import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import {
  getUserWorkspace,
  updateUserWorkspace,
} from "@/modules/workspaces/workspace.service";

const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "Workspace name is required").max(100),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const workspace = await getUserWorkspace(ctx.user.id, id);
    return apiOk({ workspace });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = updateWorkspaceSchema.parse(body);
    const workspace = await updateUserWorkspace(ctx.user.id, id, { name: parsed.name });
    return apiOk({ workspace });
  } catch (error) {
    return handleApiError(error);
  }
}
