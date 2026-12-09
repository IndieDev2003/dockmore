import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/handler";
import {
  createOAuthStatePayload,
  getOAuthStateCookieName,
  OAUTH_STATE_MAX_AGE_SECONDS,
} from "@/lib/auth/oauth-state";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import type { OAuthStorageProvider } from "@/modules/connections/connection.service";
import { buildBoxAuthorizeUrl } from "@/providers/box/box.adapter";
import { buildDropboxAuthorizeUrl } from "@/providers/dropbox/dropbox.adapter";
import { buildGoogleAuthorizeUrl } from "@/providers/google-drive/google-drive.adapter";
import { buildOneDriveAuthorizeUrl } from "@/providers/onedrive/onedrive.adapter";

function resolveOAuthProvider(param: string): OAuthStorageProvider {
  const normalized = param.trim().toLowerCase();
  if (normalized === "google" || normalized === "google_drive") {
    return "google_drive";
  }
  if (normalized === "dropbox" || normalized === "onedrive" || normalized === "box") {
    return normalized;
  }
  throw new ValidationError(
    `Unsupported OAuth storage provider: ${param}`,
    undefined,
    "UNSUPPORTED_PROVIDER",
  );
}

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  try {
    const { provider: providerParam } = await context.params;
    const provider = resolveOAuthProvider(providerParam);
    const ctx = await requireTenantContext(request);
    const url = new URL(request.url);
    const customName = url.searchParams.get("name")?.trim() || undefined;

    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? url.origin;
    const callbackPath = `/api/v1/connections/oauth/${providerParam}/callback`;
    const dynamicRedirectUri = `${appUrl}${callbackPath}`;

    const { state, codeChallenge, encryptedCookie } = createOAuthStatePayload({
      providerKey: provider,
      userId: ctx.user.id,
      workspaceId: ctx.workspaceIdStr,
      customName,
    });

    let authorizeUrl: string;
    switch (provider) {
      case "google_drive":
        authorizeUrl = buildGoogleAuthorizeUrl({
          state,
          codeChallenge,
          redirectUri: process.env.GOOGLE_REDIRECT_URI?.trim() || dynamicRedirectUri,
        });
        break;
      case "dropbox":
        authorizeUrl = buildDropboxAuthorizeUrl({
          state,
          codeChallenge,
          redirectUri: process.env.DROPBOX_REDIRECT_URI?.trim() || dynamicRedirectUri,
        });
        break;
      case "onedrive":
        authorizeUrl = buildOneDriveAuthorizeUrl({
          state,
          codeChallenge,
          redirectUri: process.env.MICROSOFT_REDIRECT_URI?.trim() || dynamicRedirectUri,
        });
        break;
      case "box":
        authorizeUrl = buildBoxAuthorizeUrl({
          state,
          codeChallenge,
          redirectUri: process.env.BOX_REDIRECT_URI?.trim() || dynamicRedirectUri,
        });
        break;
    }

    const response = NextResponse.redirect(authorizeUrl);
    response.cookies.set(getOAuthStateCookieName(provider), encryptedCookie, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: callbackPath,
      maxAge: OAUTH_STATE_MAX_AGE_SECONDS,
    });

    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
