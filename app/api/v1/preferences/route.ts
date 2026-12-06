import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { userPreferencesSchema } from "@/lib/validation/schemas";
import {
  getUserPreferences,
  updateUserPreferences,
} from "@/modules/preferences/preferences.service";

export async function GET(request: Request) {
  try {
    const { user } = await requireSession(request);
    const preferences = await getUserPreferences(user.id);
    return apiOk({ preferences });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { user } = await requireSession(request);
    const body: unknown = await request.json();
    const parsed = userPreferencesSchema.parse(body);
    const preferences = await updateUserPreferences(user.id, parsed);
    return apiOk({ preferences });
  } catch (error) {
    return handleApiError(error);
  }
}
