import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { searchQuerySchema } from "@/lib/validation/schemas";
import { searchIndexedFiles } from "@/modules/search/search.service";

export async function GET(request: Request) {
  try {
    const { user } = await requireSession(request);
    const { searchParams } = new URL(request.url);
    const rawParams = Object.fromEntries(searchParams.entries());
    const parsed = searchQuerySchema.parse(rawParams);

    const result = await searchIndexedFiles({
      userId: user.id,
      ...parsed,
    });

    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
