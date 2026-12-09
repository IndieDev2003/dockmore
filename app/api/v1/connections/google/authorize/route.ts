import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/handler";
import { createOAuthStatePayload, OAUTH_STATE_MAX_AGE_SECONDS } from "@/lib/auth/oauth-state";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { buildGoogleAuthorizeUrl } from "@/providers/google-drive/google-drive.adapter";

const OAUTH_STATE_COOKIE = "dockmore_google_oauth_state";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const url = new URL(request.url);
    const customName = url.searchParams.get("name")?.trim() || undefined;

    const { codeChallenge, state, encryptedCookie } = createOAuthStatePayload({
      providerKey: "google",
      userId: ctx.user.id,
      workspaceId: ctx.workspaceIdStr,
      customName,
    });

    const authorizeUrl = buildGoogleAuthorizeUrl({ state, codeChallenge });

    const response = NextResponse.redirect(authorizeUrl);
    response.cookies.set(OAUTH_STATE_COOKIE, encryptedCookie, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/v1/connections/google/callback",
      maxAge: OAUTH_STATE_MAX_AGE_SECONDS,
    });

    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
