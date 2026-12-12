import { apiOk, handleApiError } from "@/lib/api/handler";
import { getEnabledAuthOAuthProviders } from "@/lib/auth/oauth-config";

export async function GET(request: Request) {
  try {
    // Read request headers so Next.js evaluates runtime OAuth env config per request.
    void request.headers.get("accept");
    const providers = getEnabledAuthOAuthProviders();
    const response = apiOk({ providers });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
