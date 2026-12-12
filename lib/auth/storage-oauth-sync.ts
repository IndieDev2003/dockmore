import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import type mongoose from "mongoose";
import { type AuthInstance, getAuth } from "@/lib/auth/auth";
import { fetchStorageProviderAccountEmail } from "@/lib/auth/storage-oauth";
import {
  type OAuthStorageProviderSlug,
  toBetterAuthStorageProviderId,
} from "@/lib/auth/storage-oauth-providers";
import { connectDB } from "@/lib/db/mongoose";
import { ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import {
  createOrUpdateOAuthConnection,
  type PublicStorageConnection,
} from "@/modules/connections/connection.service";

type AuthRuntimeContext = Awaited<AuthInstance["$context"]>;

function isEncryptedBetterAuthToken(value: string): boolean {
  if (value.startsWith("$ba$")) {
    return true;
  }
  return value.length % 2 === 0 && /^[0-9a-f]+$/i.test(value);
}

async function decryptBetterAuthToken(
  token: string | null | undefined,
  authCtx: AuthRuntimeContext,
): Promise<string | undefined> {
  if (!token) {
    return undefined;
  }
  if (!authCtx.options.account?.encryptOAuthTokens || !isEncryptedBetterAuthToken(token)) {
    return token;
  }
  return symmetricDecrypt({
    key: authCtx.secretConfig,
    data: token,
  });
}

async function encryptBetterAuthToken(
  token: string | undefined,
  authCtx: AuthRuntimeContext,
): Promise<string | undefined> {
  if (!token) {
    return undefined;
  }
  if (!authCtx.options.account?.encryptOAuthTokens) {
    return token;
  }
  return symmetricEncrypt({
    key: authCtx.secretConfig,
    data: token,
  });
}

export async function syncBetterAuthStorageConnection(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  provider: OAuthStorageProviderSlug;
  betterAuthAccountId?: string;
  customName?: string;
}): Promise<PublicStorageConnection> {
  const auth = await getAuth();
  const authCtx = await auth.$context;
  const targetProviderId = toBetterAuthStorageProviderId(params.provider);

  const accounts = await authCtx.internalAdapter.findAccounts(params.userId);
  const matching = accounts.filter((acc) => acc.providerId === targetProviderId);

  const account = params.betterAuthAccountId
    ? matching.find((acc) => acc.id === params.betterAuthAccountId)
    : [...matching].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )[0];

  if (!account) {
    throw new ValidationError(
      "No authorized storage account found in Better Auth.",
      undefined,
      "BETTER_AUTH_ACCOUNT_NOT_FOUND",
    );
  }

  const accessToken = await decryptBetterAuthToken(account.accessToken, authCtx);
  const refreshToken = await decryptBetterAuthToken(account.refreshToken, authCtx);

  if (!refreshToken) {
    throw new ValidationError(
      "Provider did not return a refresh token. Please revoke access and reconnect.",
      undefined,
      "MISSING_REFRESH_TOKEN",
    );
  }

  const profile = accessToken
    ? await fetchStorageProviderAccountEmail(params.provider, accessToken)
    : {};

  try {
    return await createOrUpdateOAuthConnection({
      userId: params.userId,
      workspaceId: params.workspaceId,
      provider: params.provider,
      credentials: {
        accessToken,
        refreshToken,
        expiryDate: account.accessTokenExpiresAt
          ? new Date(account.accessTokenExpiresAt).getTime()
          : undefined,
        scope: account.scope ?? undefined,
        email: profile.email,
        accountId: profile.accountId ?? account.accountId,
      },
      customName: params.customName,
      betterAuthAccountId: account.id,
    });
  } catch (error) {
    // Clean up orphaned Better Auth account row if creating the StorageConnection failed (e.g. plan limit)
    try {
      await connectDB();
      const existingRef = await StorageConnectionModel.exists({
        workspaceId: params.workspaceId,
        status: { $ne: "disconnected" },
        "providerConfig.betterAuthAccountId": account.id,
      });
      if (!existingRef) {
        await authCtx.internalAdapter.deleteAccount(account.id);
      }
    } catch (cleanupError) {
      logger.warn("Failed to clean up orphaned Better Auth storage account", {
        betterAuthAccountId: account.id,
        cleanupError,
      });
    }
    throw error;
  }
}

export async function updateBetterAuthStorageTokens(params: {
  betterAuthAccountId: string;
  accessToken?: string;
  refreshToken?: string;
  expiryDate?: number;
}): Promise<void> {
  try {
    const auth = await getAuth();
    const authCtx = await auth.$context;

    const encryptedAccessToken = await encryptBetterAuthToken(params.accessToken, authCtx);
    const encryptedRefreshToken = await encryptBetterAuthToken(params.refreshToken, authCtx);

    const updatePayload: Record<string, unknown> = {};
    if (encryptedAccessToken !== undefined) {
      updatePayload.accessToken = encryptedAccessToken;
    }
    if (encryptedRefreshToken !== undefined) {
      updatePayload.refreshToken = encryptedRefreshToken;
    }
    if (typeof params.expiryDate === "number" && Number.isFinite(params.expiryDate)) {
      updatePayload.accessTokenExpiresAt = new Date(params.expiryDate);
    }

    if (Object.keys(updatePayload).length === 0) {
      return;
    }

    await authCtx.internalAdapter.updateAccount(params.betterAuthAccountId, updatePayload);
  } catch (error) {
    logger.warn("Failed to sync refreshed storage tokens back to Better Auth", {
      betterAuthAccountId: params.betterAuthAccountId,
      error,
    });
  }
}

export async function deleteBetterAuthStorageAccount(betterAuthAccountId: string): Promise<void> {
  try {
    const auth = await getAuth();
    const authCtx = await auth.$context;
    await authCtx.internalAdapter.deleteAccount(betterAuthAccountId);
  } catch (error) {
    logger.warn("Failed to delete Better Auth storage account on disconnect", {
      betterAuthAccountId,
      error,
    });
  }
}
