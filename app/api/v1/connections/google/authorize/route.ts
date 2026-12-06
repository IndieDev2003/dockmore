import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { encryptCredentials } from "@/lib/crypto/encryption";
import {
  buildGoogleAuthorizeUrl,
  generatePkcePair,
} from "@/providers/google-drive/google-drive.adapter";

const OAUTH_STATE_COOKIE = "dockmore_google_oauth_state";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const url = new URL(request.url);
    const customName = url.searchParams.get("name")?.trim() || undefined;

    const state = crypto.randomBytes(24).toString("base64url");
    const { codeVerifier, codeChallenge } = generatePkcePair();

    const authorizeUrl = buildGoogleAuthorizeUrl({ state, codeChallenge });

    const encryptedStatePayload = encryptCredentials(
      {
        state,
        codeVerifier,
        customName,
        workspaceId: ctx.workspaceIdStr,
        issuedAt: Date.now(),
      },
      `dockmore:oauth:google:${ctx.user.id}`,
    );

    const response = NextResponse.redirect(authorizeUrl);
    response.cookies.set(OAUTH_STATE_COOKIE, encryptedStatePayload, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/v1/connections/google/callback",
      maxAge: 10 * 60,
    });

    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
