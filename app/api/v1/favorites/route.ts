import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { favoriteToggleSchema } from "@/lib/validation/schemas";
import { listFavorites, toggleFavorite } from "@/modules/favorites/favorites.service";

export async function GET(request: Request) {
  try {
    const { user } = await requireSession(request);
    const items = await listFavorites(user.id);
    return apiOk({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireSession(request);
    const body: unknown = await request.json();
    const parsed = favoriteToggleSchema.parse(body);

    const result = await toggleFavorite({
      userId: user.id,
      ...parsed,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
