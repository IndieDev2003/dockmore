import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { encryptCredentials } from "@/lib/crypto/encryption";
import {
  buildGoogleAuthorizeUrl,
  generatePkcePair,
} from "@/providers/google-drive/google-drive.adapter";

const OAUTH_STATE_COOKIE = "dockmore_google_oauth_state";

export async function GET(request: Request) {
  try {
    const { user } = await requireSession(request);
    const url = new URL(request.url);
    const customName = url.searchParams.get("name")?.trim() || undefined;

    const state = crypto.randomBytes(24).toString("base64url");
    const { codeVerifier, codeChallenge } = generatePkcePair();

    const authorizeUrl = buildGoogleAuthorizeUrl({ state, codeChallenge });

    // Store encrypted state + PKCE verifier bound to userId in an HttpOnly cookie
    const encryptedStatePayload = encryptCredentials(
      {
        state,
        codeVerifier,
        customName,
        issuedAt: Date.now(),
      },
      `dockmore:oauth:google:${user.id}`,
    );

    const response = NextResponse.redirect(authorizeUrl);
    response.cookies.set(OAUTH_STATE_COOKIE, encryptedStatePayload, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/v1/connections/google/callback",
      maxAge: 10 * 60, // 10 minutes
    });

    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
