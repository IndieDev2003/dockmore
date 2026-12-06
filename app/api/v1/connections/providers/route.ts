import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { getProviderCatalog } from "@/providers/registry";

export async function GET(request: Request) {
  try {
    await requireTenantContext(request);
    const providers = getProviderCatalog();
    return apiOk({ providers });
  } catch (error) {
    return handleApiError(error);
  }
}
