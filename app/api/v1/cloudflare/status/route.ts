import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import {
  disconnectCloudflareOAuth,
  getCloudflareOAuthStatus,
} from "@/modules/cloudflare/cloudflare-r2.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const status = await getCloudflareOAuthStatus(ctx.user.id);
    const response = apiOk(status);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const result = await disconnectCloudflareOAuth(ctx.user.id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
