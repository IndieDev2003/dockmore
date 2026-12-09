import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getOAuthStateCookieName, verifyOAuthStatePayload } from "@/lib/auth/oauth-state";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  createOrUpdateOAuthConnection,
  type OAuthConnectionCredentials,
  type OAuthStorageProvider,
} from "@/modules/connections/connection.service";
import { exchangeBoxCodeForTokens } from "@/providers/box/box.adapter";
import { exchangeDropboxCodeForTokens } from "@/providers/dropbox/dropbox.adapter";
import { exchangeGoogleCodeForTokens } from "@/providers/google-drive/google-drive.adapter";
import { exchangeOneDriveCodeForTokens } from "@/providers/onedrive/onedrive.adapter";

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

function redirectWithStatus(
  baseUrl: string,
  cookieName: string,
  cookiePath: string,
  params: Record<string, string>,
) {
  const target = new URL("/connections", baseUrl);
  for (const [k, v] of Object.entries(params)) {
    target.searchParams.set(k, v);
  }
  const res = NextResponse.redirect(target);
  res.cookies.delete({
    name: cookieName,
    path: cookiePath,
  });
  return res;
}

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider: providerParam } = await context.params;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
  const callbackPath = `/api/v1/connections/oauth/${providerParam}/callback`;

  let provider: OAuthStorageProvider;
  try {
    provider = resolveOAuthProvider(providerParam);
  } catch {
    return NextResponse.redirect(new URL("/connections?oauthError=unsupported_provider", appUrl));
  }

  const cookieName = getOAuthStateCookieName(provider);

  try {
    const ctx = await requireTenantContext(request);
    const url = new URL(request.url);
    const oauthError = url.searchParams.get("error");
    if (oauthError) {
      return redirectWithStatus(appUrl, cookieName, callbackPath, { oauthError });
    }

    const code = url.searchParams.get("code");
    const returnedState = url.searchParams.get("state");
    if (!code || !returnedState) {
      return redirectWithStatus(appUrl, cookieName, callbackPath, {
        oauthError: "missing_code_or_state",
      });
    }

    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(cookieName)?.value;
    if (!rawCookie) {
      return redirectWithStatus(appUrl, cookieName, callbackPath, {
        oauthError: "missing_oauth_state",
      });
    }

    const verified = verifyOAuthStatePayload({
      providerKey: provider,
      userId: ctx.user.id,
      encryptedCookie: rawCookie,
      returnedState,
    });

    if (!verified.valid) {
      return redirectWithStatus(appUrl, cookieName, callbackPath, {
        oauthError: "invalid_or_expired_state",
      });
    }

    const dynamicRedirectUri = `${appUrl}${callbackPath}`;
    let credentials: OAuthConnectionCredentials;

    switch (provider) {
      case "google_drive":
        credentials = (await exchangeGoogleCodeForTokens({
          code,
          codeVerifier: verified.codeVerifier,
          redirectUri: process.env.GOOGLE_REDIRECT_URI?.trim() || dynamicRedirectUri,
        })) as unknown as OAuthConnectionCredentials;
        break;
      case "dropbox":
        credentials = (await exchangeDropboxCodeForTokens({
          code,
          codeVerifier: verified.codeVerifier,
          redirectUri: process.env.DROPBOX_REDIRECT_URI?.trim() || dynamicRedirectUri,
        })) as unknown as OAuthConnectionCredentials;
        break;
      case "onedrive":
        credentials = (await exchangeOneDriveCodeForTokens({
          code,
          codeVerifier: verified.codeVerifier,
          redirectUri: process.env.MICROSOFT_REDIRECT_URI?.trim() || dynamicRedirectUri,
        })) as unknown as OAuthConnectionCredentials;
        break;
      case "box":
        credentials = (await exchangeBoxCodeForTokens({
          code,
          codeVerifier: verified.codeVerifier,
          redirectUri: process.env.BOX_REDIRECT_URI?.trim() || dynamicRedirectUri,
        })) as unknown as OAuthConnectionCredentials;
        break;
    }

    const connection = await createOrUpdateOAuthConnection({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      provider,
      credentials,
      customName: verified.customName,
    });

    return redirectWithStatus(appUrl, cookieName, callbackPath, { connected: connection.id });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      typeof (error as { digest?: unknown }).digest === "string" &&
      ((error as { digest: string }).digest.startsWith("NEXT_") ||
        (error as { digest: string }).digest === "DYNAMIC_SERVER_USAGE" ||
        (error as { digest: string }).digest === "HANGING_PROMISE_REJECTION")
    ) {
      throw error;
    }
    logger.error("OAuth callback failed", { provider, error });
    return redirectWithStatus(appUrl, cookieName, callbackPath, {
      oauthError: "callback_failed",
    });
  }
}
