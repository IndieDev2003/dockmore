import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { getProviderCatalog } from "@/providers/registry";

export async function GET(request: Request) {
  try {
    await requireSession(request);
    const providers = getProviderCatalog();
    return apiOk({ providers });
  } catch (error) {
    return handleApiError(error);
  }
}
