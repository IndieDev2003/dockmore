import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { favoriteToggleSchema } from "@/lib/validation/schemas";
import { listFavorites, toggleFavorite } from "@/modules/favorites/favorites.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const items = await listFavorites(ctx.workspaceId);
    return apiOk({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const body: unknown = await request.json();
    const parsed = favoriteToggleSchema.parse(body);

    const result = await toggleFavorite({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      ...parsed,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
