import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { decryptCredentials } from "@/lib/crypto/encryption";
import { logger } from "@/lib/logger";
import { createOrUpdateGoogleDriveConnection } from "@/modules/connections/connection.service";
import { exchangeGoogleCodeForTokens } from "@/providers/google-drive/google-drive.adapter";

const OAUTH_STATE_COOKIE = "dockmore_google_oauth_state";
const OAUTH_STATE_MAX_AGE_MS = 10 * 60 * 1000;

function redirectWithStatus(baseUrl: string, params: Record<string, string>) {
  const target = new URL("/connections", baseUrl);
  for (const [k, v] of Object.entries(params)) {
    target.searchParams.set(k, v);
  }
  const res = NextResponse.redirect(target);
  res.cookies.delete({
    name: OAUTH_STATE_COOKIE,
    path: "/api/v1/connections/google/callback",
  });
  return res;
}

export async function GET(request: Request) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;

  try {
    const ctx = await requireTenantContext(request);
    const url = new URL(request.url);
    const oauthError = url.searchParams.get("error");
    if (oauthError) {
      return redirectWithStatus(appUrl, { oauthError });
    }

    const code = url.searchParams.get("code");
    const returnedState = url.searchParams.get("state");
    if (!code || !returnedState) {
      return redirectWithStatus(appUrl, { oauthError: "missing_code_or_state" });
    }

    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(OAUTH_STATE_COOKIE)?.value;
    if (!rawCookie) {
      return redirectWithStatus(appUrl, { oauthError: "missing_oauth_state" });
    }

    const stored = decryptCredentials<{
      state: string;
      codeVerifier: string;
      customName?: string;
      workspaceId?: string;
      issuedAt: number;
    }>(rawCookie, `dockmore:oauth:google:${ctx.user.id}`);

    const a = Buffer.from(stored.state, "utf8");
    const b = Buffer.from(returnedState, "utf8");
    const stateValid = a.length === b.length && crypto.timingSafeEqual(a, b);
    const expired = Date.now() - stored.issuedAt > OAUTH_STATE_MAX_AGE_MS;

    if (!stateValid || expired) {
      return redirectWithStatus(appUrl, { oauthError: "invalid_or_expired_state" });
    }

    const credentials = await exchangeGoogleCodeForTokens({
      code,
      codeVerifier: stored.codeVerifier,
    });

    const connection = await createOrUpdateGoogleDriveConnection({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      credentials,
      customName: stored.customName,
    });

    return redirectWithStatus(appUrl, { connected: connection.id });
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
    logger.error("Google Drive OAuth callback failed", { error });
    return redirectWithStatus(appUrl, { oauthError: "callback_failed" });
  }
}
