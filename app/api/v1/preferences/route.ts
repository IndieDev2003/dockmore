import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { userPreferencesSchema } from "@/lib/validation/schemas";
import {
  getUserPreferences,
  updateUserPreferences,
} from "@/modules/preferences/preferences.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const preferences = await getUserPreferences(ctx.user.id);
    return apiOk({ preferences });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const body: unknown = await request.json();
    const parsed = userPreferencesSchema.parse(body);
    const preferences = await updateUserPreferences(ctx.user.id, parsed);
    return apiOk({ preferences });
  } catch (error) {
    return handleApiError(error);
  }
}
