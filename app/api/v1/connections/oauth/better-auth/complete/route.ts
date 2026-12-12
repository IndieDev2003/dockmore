import { NextResponse } from "next/server";
import { isOAuthStorageProviderSlug } from "@/lib/auth/storage-oauth-providers";
import { syncBetterAuthStorageConnection } from "@/lib/auth/storage-oauth-sync";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

function redirectToConnections(baseUrl: string, params: Record<string, string>) {
  const target = new URL("/connections", baseUrl);
  for (const [key, value] of Object.entries(params)) {
    target.searchParams.set(key, value);
  }
  return NextResponse.redirect(target);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? url.origin;
  const rawProvider = url.searchParams.get("provider")?.trim().toLowerCase() ?? "";
  const customName = url.searchParams.get("name")?.trim() || undefined;

  if (!isOAuthStorageProviderSlug(rawProvider)) {
    return redirectToConnections(appUrl, { oauthError: "unsupported_provider" });
  }

  try {
    const ctx = await requireTenantContext(request);
    const connection = await syncBetterAuthStorageConnection({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      provider: rawProvider,
      customName,
    });

    return redirectToConnections(appUrl, { connected: connection.id });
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

    if (error instanceof AppError) {
      logger.warn("Better Auth storage OAuth completion rejected", {
        provider: rawProvider,
        code: error.code,
        message: error.message,
      });
      return redirectToConnections(appUrl, {
        oauthError: error.code.toLowerCase(),
      });
    }

    logger.error("Better Auth storage OAuth completion failed", {
      provider: rawProvider,
      error,
    });
    return redirectToConnections(appUrl, { oauthError: "callback_failed" });
  }
}
