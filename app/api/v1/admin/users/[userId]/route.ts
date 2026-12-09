import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { updateAdminUser } from "@/modules/admin/admin.service";

const updateUserSchema = z.object({
  role: z
    .enum(["user", "super_admin", "admin", "content_admin", "support_admin", "billing_admin"])
    .optional(),
  accountStatus: z.enum(["active", "suspended", "deletion_requested", "deleted"]).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ userId: string }> }) {
  try {
    const ctx = await requireAdminPermission("user_management", request);
    const { userId } = await context.params;
    const body: unknown = await request.json();
    const parsed = updateUserSchema.parse(body);

    const updated = await updateAdminUser({
      adminUserId: ctx.user.id,
      targetUserId: userId,
      role: parsed.role,
      accountStatus: parsed.accountStatus,
    });

    return apiOk(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
