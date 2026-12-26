import mongoose from "mongoose";
import { decryptCredentials, encryptCredentials } from "@/lib/crypto/encryption";
import { connectDB } from "@/lib/db/mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { validateExternalS3Endpoint } from "@/lib/security/ssrf";
import { getProviderLabel } from "@/lib/utils/format";
import type { ProviderType, S3Preset } from "@/lib/validation/schemas";
import { FileCacheModel } from "@/models/file-cache.model";
import {
  type ConnectionAuthType,
  type ConnectionStatus,
  type ProviderCapabilitiesDoc,
  type StorageConnectionDocument,
  StorageConnectionModel,
} from "@/models/storage-connection.model";
import { TransferJobModel } from "@/models/transfer-job.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { checkUsageLimit } from "@/modules/entitlements/entitlement.service";
import { createNotification } from "@/modules/notifications/notification.service";
import { revokeBoxToken } from "@/providers/box/box.adapter";
import type {
  ConnectionTestResult,
  StorageProviderAdapter,
} from "@/providers/contracts/storage-provider";
import { revokeDropboxToken } from "@/providers/dropbox/dropbox.adapter";
import {
  type GoogleDriveCredentials,
  revokeGoogleRefreshToken,
} from "@/providers/google-drive/google-drive.adapter";
import { createProviderAdapter, getDefaultCapabilities } from "@/providers/registry";

export interface PublicStorageConnection {
  id: string;
  workspaceId: string;
  provider: ProviderType;
  name: string;
  status: ConnectionStatus;
  authType: ConnectionAuthType;
  providerConfig: Record<string, unknown>;
  capabilities: ProviderCapabilitiesDoc;
  lastVerifiedAt?: string;
  lastSyncedAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export function buildConnectionAad(workspaceId: string, connectionId: string): string {
  return `dockmore:connection:${workspaceId}:${connectionId}`;
}

function decryptConnectionPayload(
  encrypted: string,
  workspaceIdStr: string,
  userId: string,
  connectionId: string,
): Record<string, unknown> {
  const workspaceAad = buildConnectionAad(workspaceIdStr, connectionId);
  try {
    return decryptCredentials<Record<string, unknown>>(encrypted, workspaceAad);
  } catch {
    // Backwards-compatible read for connections encrypted prior to workspace AAD migration
    return decryptCredentials<Record<string, unknown>>(
      encrypted,
      `dockmore:connection:${userId}:${connectionId}`,
    );
  }
}

export function serializeConnection(doc: {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  provider: ProviderType;
  name: string;
  status: ConnectionStatus;
  authType: ConnectionAuthType;
  providerConfig?: Record<string, unknown>;
  capabilities: ProviderCapabilitiesDoc;
  lastVerifiedAt?: Date;
  lastSyncedAt?: Date;
  lastError?: string;
  createdAt: Date;
  updatedAt: Date;
}): PublicStorageConnection {
  // Explicitly omit credentialsEncrypted so encrypted or raw secrets are never serialized.
  return {
    id: doc._id.toString(),
    workspaceId: doc.workspaceId.toString(),
    provider: doc.provider,
    name: doc.name,
    status: doc.status,
    authType: doc.authType,
    providerConfig: doc.providerConfig ?? {},
    capabilities: doc.capabilities,
    lastVerifiedAt: doc.lastVerifiedAt?.toISOString(),
    lastSyncedAt: doc.lastSyncedAt?.toISOString(),
    lastError: doc.lastError,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function parseObjectId(id: string, label = "Connection ID"): mongoose.Types.ObjectId {
  if (!mongoose.isValidObjectId(id)) {
    throw new ValidationError(`Invalid ${label}`);
  }
  return new mongoose.Types.ObjectId(id);
}

export async function listUserConnections(
  workspaceId: mongoose.Types.ObjectId,
): Promise<PublicStorageConnection[]> {
  await connectDB();
  const docs = await StorageConnectionModel.find({
    workspaceId,
    status: { $ne: "disconnected" },
  })
    .sort({ createdAt: -1 })
    .lean();

  return docs.map(serializeConnection);
}

export async function getUserConnection(
  workspaceId: mongoose.Types.ObjectId,
  connectionId: string,
): Promise<PublicStorageConnection> {
  await connectDB();
  const objId = parseObjectId(connectionId);
  const doc = await StorageConnectionModel.findOne({ _id: objId, workspaceId }).lean();
  if (!doc) {
    throw new NotFoundError("Storage connection not found");
  }
  return serializeConnection(doc);
}

export async function resolveOwnedConnectionAdapter(
  workspaceId: mongoose.Types.ObjectId,
  connectionId: string,
): Promise<{
  connection: StorageConnectionDocument;
  adapter: StorageProviderAdapter;
}> {
  await connectDB();
  const objId = parseObjectId(connectionId);
  const connection = await StorageConnectionModel.findOne({
    _id: objId,
    workspaceId,
    status: { $ne: "disconnected" },
  }).select("+credentialsEncrypted");

  if (!connection) {
    throw new NotFoundError("Storage connection not found");
  }

  const workspaceIdStr = workspaceId.toString();
  const aad = buildConnectionAad(workspaceIdStr, connection._id.toString());
  const credentials = decryptConnectionPayload(
    connection.credentialsEncrypted,
    workspaceIdStr,
    connection.userId,
    connection._id.toString(),
  );

  // Re-validate custom S3 endpoints against SSRF rules before outbound calls
  if (connection.provider === "s3" && typeof connection.providerConfig?.endpoint === "string") {
    await validateExternalS3Endpoint(connection.providerConfig.endpoint, { resolveDns: true });
  }

  const adapter = createProviderAdapter({
    provider: connection.provider,
    credentials,
    providerConfig: connection.providerConfig ?? {},
    onTokensRefreshed: async (updated: Record<string, unknown>) => {
      try {
        const merged = { ...credentials, ...updated };
        const reEncrypted = encryptCredentials(merged, aad);
        await StorageConnectionModel.updateOne(
          { _id: connection._id, workspaceId },
          {
            $set: {
              credentialsEncrypted: reEncrypted,
              credentialKeyVersion: process.env.CREDENTIAL_KEY_VERSION || "v1",
              status: "active",
              lastError: undefined,
            },
          },
        );
        const betterAuthAccountId = connection.providerConfig?.betterAuthAccountId;
        if (typeof betterAuthAccountId === "string" && betterAuthAccountId.length > 0) {
          const { updateBetterAuthStorageTokens } = await import("@/lib/auth/storage-oauth-sync");
          await updateBetterAuthStorageTokens({
            betterAuthAccountId,
            accessToken: typeof updated.accessToken === "string" ? updated.accessToken : undefined,
            refreshToken:
              typeof updated.refreshToken === "string" ? updated.refreshToken : undefined,
            expiryDate: typeof updated.expiryDate === "number" ? updated.expiryDate : undefined,
          });
        }
      } catch (error) {
        logger.error("Failed to persist refreshed OAuth tokens", {
          provider: connection.provider,
          connectionId: connection._id.toString(),
          error,
        });
      }
    },
  });

  return { connection, adapter };
}

export async function createS3Connection(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  name: string;
  config: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    forcePathStyle?: boolean;
    preset?: S3Preset;
  };
}): Promise<{ connection: PublicStorageConnection; testResult: ConnectionTestResult }> {
  await connectDB();

  // Enforce plan connection limit server-side before creating
  await checkUsageLimit(params.workspaceId, "connections", 1, params.userId);

  // SSRF validation before making any outbound connection
  await validateExternalS3Endpoint(params.config.endpoint, { resolveDns: true });

  const providerConfig = {
    endpoint: params.config.endpoint.trim(),
    region: params.config.region.trim(),
    bucket: params.config.bucket.trim(),
    forcePathStyle: Boolean(params.config.forcePathStyle),
    preset: params.config.preset ?? "custom_s3",
  };

  const secretPayload = {
    accessKeyId: params.config.accessKeyId.trim(),
    secretAccessKey: params.config.secretAccessKey.trim(),
  };

  // Verify credentials against the live S3 endpoint before saving
  const adapter = createProviderAdapter({
    provider: "s3",
    credentials: secretPayload,
    providerConfig,
  });
  const testResult = await adapter.testConnection();

  const newId = new mongoose.Types.ObjectId();
  const aad = buildConnectionAad(params.workspaceId.toString(), newId.toString());
  const credentialsEncrypted = encryptCredentials(secretPayload, aad);

  const created = await StorageConnectionModel.create({
    _id: newId,
    userId: params.userId,
    workspaceId: params.workspaceId,
    provider: "s3",
    name: params.name.trim(),
    status: "active",
    authType: "credentials",
    credentialsEncrypted,
    credentialKeyVersion: process.env.CREDENTIAL_KEY_VERSION || "v1",
    providerConfig,
    capabilities: getDefaultCapabilities("s3"),
    lastVerifiedAt: new Date(),
  });

  await Promise.all([
    recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: created._id,
      action: "connection.create",
      resourceType: "connection",
      resourceId: created._id.toString(),
      resourceName: created.name,
      status: "success",
      details: { provider: "s3", preset: providerConfig.preset, bucket: providerConfig.bucket },
    }),
    createNotification({
      ownerId: params.userId,
      workspaceId: params.workspaceId,
      type: "connection_created",
      title: `Connected ${created.name}`,
      message: `Bucket "${providerConfig.bucket}" verified and ready for management.`,
      severity: "success",
      actionUrl: `/explorer?connectionId=${encodeURIComponent(created._id.toString())}`,
    }),
  ]);

  return {
    connection: serializeConnection(created),
    testResult,
  };
}

export type OAuthStorageProvider = "google_drive" | "dropbox" | "onedrive" | "box";

export interface OAuthConnectionCredentials {
  accessToken?: string;
  refreshToken: string;
  expiryDate?: number;
  scope?: string;
  tokenType?: string;
  email?: string;
  accountId?: string;
  [key: string]: unknown;
}

export async function createOrUpdateOAuthConnection(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  provider: OAuthStorageProvider;
  credentials: OAuthConnectionCredentials;
  customName?: string;
  betterAuthAccountId?: string;
}): Promise<PublicStorageConnection> {
  await connectDB();

  const providerLabel = getProviderLabel(params.provider);
  const accountIdentifier =
    params.credentials.email || params.credentials.accountId || providerLabel;
  const displayName = params.customName?.trim() || `${providerLabel} (${accountIdentifier})`;

  const lookupConditions: Array<Record<string, unknown>> = [];
  if (params.betterAuthAccountId) {
    lookupConditions.push({ "providerConfig.betterAuthAccountId": params.betterAuthAccountId });
  }
  if (params.credentials.email) {
    lookupConditions.push({ "providerConfig.email": params.credentials.email });
  }
  if (params.credentials.accountId) {
    lookupConditions.push({ "providerConfig.accountId": params.credentials.accountId });
  }
  if (lookupConditions.length === 0) {
    lookupConditions.push({ "providerConfig.email": accountIdentifier });
  }

  const existing = await StorageConnectionModel.findOne({
    workspaceId: params.workspaceId,
    provider: params.provider,
    status: { $ne: "disconnected" },
    $or: lookupConditions,
  });

  if (existing) {
    const aad = buildConnectionAad(params.workspaceId.toString(), existing._id.toString());
    existing.credentialsEncrypted = encryptCredentials(
      params.credentials as Record<string, unknown>,
      aad,
    );
    existing.credentialKeyVersion = process.env.CREDENTIAL_KEY_VERSION || "v1";
    existing.status = "active";
    existing.lastVerifiedAt = new Date();
    existing.lastError = undefined;
    existing.providerConfig = {
      ...(existing.providerConfig ?? {}),
      email: params.credentials.email ?? accountIdentifier,
      accountId: params.credentials.accountId,
      scope: params.credentials.scope,
      oauthSource: params.betterAuthAccountId ? "better_auth" : "direct_oauth",
      ...(params.betterAuthAccountId ? { betterAuthAccountId: params.betterAuthAccountId } : {}),
    };
    await existing.save();

    await recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: existing._id,
      action: "connection.reconnect",
      resourceType: "connection",
      resourceId: existing._id.toString(),
      resourceName: existing.name,
      status: "success",
      details: { provider: params.provider },
    });

    return serializeConnection(existing);
  }

  // Enforce plan connection limit before adding a new OAuth storage connection
  await checkUsageLimit(params.workspaceId, "connections", 1, params.userId);

  const newId = new mongoose.Types.ObjectId();
  const aad = buildConnectionAad(params.workspaceId.toString(), newId.toString());
  const credentialsEncrypted = encryptCredentials(
    params.credentials as Record<string, unknown>,
    aad,
  );

  const created = await StorageConnectionModel.create({
    _id: newId,
    userId: params.userId,
    workspaceId: params.workspaceId,
    provider: params.provider,
    name: displayName,
    status: "active",
    authType: "oauth",
    credentialsEncrypted,
    credentialKeyVersion: process.env.CREDENTIAL_KEY_VERSION || "v1",
    providerConfig: {
      email: params.credentials.email ?? accountIdentifier,
      accountId: params.credentials.accountId,
      scope: params.credentials.scope,
      oauthSource: params.betterAuthAccountId ? "better_auth" : "direct_oauth",
      ...(params.betterAuthAccountId ? { betterAuthAccountId: params.betterAuthAccountId } : {}),
    },
    capabilities: getDefaultCapabilities(params.provider),
    lastVerifiedAt: new Date(),
  });

  await Promise.all([
    recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: created._id,
      action: "connection.create",
      resourceType: "connection",
      resourceId: created._id.toString(),
      resourceName: created.name,
      status: "success",
      details: { provider: params.provider },
    }),
    createNotification({
      ownerId: params.userId,
      workspaceId: params.workspaceId,
      type: "connection_created",
      title: `Connected ${created.name}`,
      message: `${providerLabel} authorized via OAuth 2.0.`,
      severity: "success",
      actionUrl: `/explorer?connectionId=${encodeURIComponent(created._id.toString())}`,
    }),
  ]);

  return serializeConnection(created);
}

export async function createOrUpdateCloudflareR2OAuthConnection(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  accountId: string;
  bucket: string;
  jurisdiction?: string;
  endpoint: string;
  name?: string;
  betterAuthAccountId: string;
  credentials: {
    accessToken?: string;
    refreshToken?: string;
    expiryDate?: number;
    scope?: string;
    email?: string;
  };
}): Promise<{ connection: PublicStorageConnection; testResult: ConnectionTestResult }> {
  await connectDB();

  const jurisdiction = params.jurisdiction || "default";
  const providerConfig: Record<string, unknown> = {
    accountId: params.accountId,
    bucket: params.bucket,
    jurisdiction,
    endpoint: params.endpoint,
    region: "auto",
    email: params.credentials.email,
    scope: params.credentials.scope,
    oauthSource: "better_auth",
    betterAuthAccountId: params.betterAuthAccountId,
  };

  const adapter = createProviderAdapter({
    provider: "cloudflare_r2",
    credentials: params.credentials,
    providerConfig,
  });
  const testResult = await adapter.testConnection();

  const existing = await StorageConnectionModel.findOne({
    workspaceId: params.workspaceId,
    provider: "cloudflare_r2",
    "providerConfig.accountId": params.accountId,
    "providerConfig.bucket": params.bucket,
    status: { $ne: "disconnected" },
  });

  if (existing) {
    const aad = buildConnectionAad(params.workspaceId.toString(), existing._id.toString());
    existing.credentialsEncrypted = encryptCredentials(params.credentials, aad);
    existing.credentialKeyVersion = process.env.CREDENTIAL_KEY_VERSION || "v1";
    existing.providerConfig = {
      ...(existing.providerConfig ?? {}),
      ...providerConfig,
    };
    existing.capabilities = getDefaultCapabilities("cloudflare_r2");
    existing.status = "active";
    existing.lastVerifiedAt = new Date();
    existing.lastError = undefined;
    if (params.name?.trim()) {
      existing.name = params.name.trim();
    }
    await existing.save();

    await recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: existing._id,
      action: "connection.reconnect",
      resourceType: "connection",
      resourceId: existing._id.toString(),
      resourceName: existing.name,
      status: "success",
      details: { provider: "cloudflare_r2", bucket: params.bucket },
    });

    return { connection: serializeConnection(existing), testResult };
  }

  // Enforce plan connection limit before adding a new connection.
  await checkUsageLimit(params.workspaceId, "connections", 1, params.userId);

  const newId = new mongoose.Types.ObjectId();
  const aad = buildConnectionAad(params.workspaceId.toString(), newId.toString());
  const credentialsEncrypted = encryptCredentials(params.credentials, aad);
  const displayName = params.name?.trim() || `Cloudflare R2 (${params.bucket})`;

  const created = await StorageConnectionModel.create({
    _id: newId,
    userId: params.userId,
    workspaceId: params.workspaceId,
    provider: "cloudflare_r2",
    name: displayName,
    status: "active",
    authType: "oauth",
    credentialsEncrypted,
    credentialKeyVersion: process.env.CREDENTIAL_KEY_VERSION || "v1",
    providerConfig,
    capabilities: getDefaultCapabilities("cloudflare_r2"),
    lastVerifiedAt: new Date(),
  });

  await Promise.all([
    recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: created._id,
      action: "connection.create",
      resourceType: "connection",
      resourceId: created._id.toString(),
      resourceName: created.name,
      status: "success",
      details: { provider: "cloudflare_r2", bucket: params.bucket, accountId: params.accountId },
    }),
    createNotification({
      ownerId: params.userId,
      workspaceId: params.workspaceId,
      type: "connection_created",
      title: `Connected ${created.name}`,
      message: `R2 bucket "${params.bucket}" connected via Cloudflare OAuth and ready in Dashboard & Explorer.`,
      severity: "success",
      actionUrl: `/explorer?connectionId=${encodeURIComponent(created._id.toString())}`,
    }),
  ]);

  return { connection: serializeConnection(created), testResult };
}

export async function createOrUpdateGoogleDriveConnection(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  credentials: GoogleDriveCredentials;
  customName?: string;
}): Promise<PublicStorageConnection> {
  return createOrUpdateOAuthConnection({
    userId: params.userId,
    workspaceId: params.workspaceId,
    provider: "google_drive",
    credentials: params.credentials as unknown as OAuthConnectionCredentials,
    customName: params.customName,
  });
}

export async function updateUserConnection(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  name?: string;
  storageBudgetBytes?: number | null;
  config?: {
    endpoint?: string;
    region?: string;
    bucket?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    forcePathStyle?: boolean;
    preset?: S3Preset;
  };
}): Promise<PublicStorageConnection> {
  await connectDB();
  const objId = parseObjectId(params.connectionId);
  const connection = await StorageConnectionModel.findOne({
    _id: objId,
    workspaceId: params.workspaceId,
    status: { $ne: "disconnected" },
  }).select("+credentialsEncrypted");

  if (!connection) {
    throw new NotFoundError("Storage connection not found");
  }

  if (params.name !== undefined) {
    connection.name = params.name.trim();
  }

  if (params.storageBudgetBytes !== undefined) {
    const nextProviderConfig = { ...(connection.providerConfig ?? {}) };
    if (params.storageBudgetBytes === null) {
      delete nextProviderConfig.storageBudgetBytes;
    } else {
      nextProviderConfig.storageBudgetBytes = params.storageBudgetBytes;
    }
    connection.providerConfig = nextProviderConfig;
    connection.markModified("providerConfig");
  }

  if (params.config && connection.provider === "s3") {
    const workspaceIdStr = params.workspaceId.toString();
    const aad = buildConnectionAad(workspaceIdStr, connection._id.toString());
    const currentCreds = decryptConnectionPayload(
      connection.credentialsEncrypted,
      workspaceIdStr,
      connection.userId,
      connection._id.toString(),
    );

    const nextEndpoint =
      params.config.endpoint?.trim() ?? String(connection.providerConfig.endpoint ?? "");
    if (params.config.endpoint) {
      await validateExternalS3Endpoint(nextEndpoint, { resolveDns: true });
    }

    const nextConfig = {
      ...connection.providerConfig,
      endpoint: nextEndpoint,
      region: params.config.region?.trim() ?? connection.providerConfig.region,
      bucket: params.config.bucket?.trim() ?? connection.providerConfig.bucket,
      forcePathStyle: params.config.forcePathStyle ?? connection.providerConfig.forcePathStyle,
      preset: params.config.preset ?? connection.providerConfig.preset,
    };

    const nextCreds = {
      accessKeyId: params.config.accessKeyId?.trim() || currentCreds.accessKeyId,
      secretAccessKey: params.config.secretAccessKey?.trim() || currentCreds.secretAccessKey,
    };

    const adapter = createProviderAdapter({
      provider: "s3",
      credentials: nextCreds,
      providerConfig: nextConfig,
    });
    await adapter.testConnection();

    connection.providerConfig = nextConfig;
    connection.credentialsEncrypted = encryptCredentials(nextCreds, aad);
    connection.credentialKeyVersion = process.env.CREDENTIAL_KEY_VERSION || "v1";
    connection.status = "active";
    connection.lastVerifiedAt = new Date();
    connection.lastError = undefined;
  }

  await connection.save();

  await recordActivity({
    userId: params.userId,
    workspaceId: params.workspaceId,
    connectionId: connection._id,
    action: "connection.update",
    resourceType: "connection",
    resourceId: connection._id.toString(),
    resourceName: connection.name,
    status: "success",
  });

  return serializeConnection(connection);
}

export async function testUserConnection(
  userId: string,
  workspaceId: mongoose.Types.ObjectId,
  connectionId: string,
): Promise<{ connection: PublicStorageConnection; testResult: ConnectionTestResult }> {
  const { connection, adapter } = await resolveOwnedConnectionAdapter(workspaceId, connectionId);

  try {
    const testResult = await adapter.testConnection();
    connection.status = "active";
    connection.lastVerifiedAt = new Date();
    connection.lastError = undefined;
    await connection.save();

    return {
      connection: serializeConnection(connection),
      testResult,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Connection test failed";
    const isAuthExpired =
      typeof (error as { statusCode?: number })?.statusCode === "number" &&
      (error as { statusCode: number }).statusCode === 401;

    connection.status = isAuthExpired ? "reauthorization_required" : "error";
    connection.lastError = message;
    await connection.save();

    await Promise.all([
      recordActivity({
        userId,
        workspaceId,
        connectionId: connection._id,
        action: "connection.test",
        resourceType: "connection",
        resourceId: connection._id.toString(),
        resourceName: connection.name,
        status: "failure",
        details: { message },
      }),
      createNotification({
        ownerId: userId,
        workspaceId,
        type: isAuthExpired ? "connection_reauth_required" : "connection_failed",
        title: isAuthExpired
          ? `Reauthorization required: ${connection.name}`
          : `Connection check failed: ${connection.name}`,
        message,
        severity: isAuthExpired ? "warning" : "error",
        actionUrl: "/connections",
      }),
    ]);

    throw error;
  }
}

export async function disconnectUserConnection(
  userId: string,
  workspaceId: mongoose.Types.ObjectId,
  connectionId: string,
): Promise<{ disconnected: true; id: string }> {
  await connectDB();
  const objId = parseObjectId(connectionId);
  const connection = await StorageConnectionModel.findOne({
    _id: objId,
    workspaceId,
  }).select("+credentialsEncrypted");

  if (!connection) {
    throw new NotFoundError("Storage connection not found");
  }

  // Safely cancel pending/queued transfers referencing this connection; NEVER delete cloud files!
  await TransferJobModel.updateMany(
    {
      workspaceId,
      status: { $in: ["queued", "preparing"] },
      $or: [{ sourceConnectionId: connection._id }, { destinationConnectionId: connection._id }],
    },
    {
      $set: {
        status: "cancelled",
        error: "Storage connection was disconnected",
        completedAt: new Date(),
      },
    },
  );

  // Revoke OAuth token where the provider exposes a token revocation endpoint (best effort)
  if (connection.authType === "oauth" && connection.credentialsEncrypted) {
    try {
      const creds = decryptConnectionPayload(
        connection.credentialsEncrypted,
        workspaceId.toString(),
        connection.userId,
        connection._id.toString(),
      ) as { refreshToken?: string; accessToken?: string };

      if (connection.provider === "google_drive" && creds.refreshToken) {
        await revokeGoogleRefreshToken(creds.refreshToken);
      } else if (connection.provider === "dropbox" && creds.accessToken) {
        await revokeDropboxToken(creds.accessToken);
      } else if (connection.provider === "box" && (creds.refreshToken || creds.accessToken)) {
        await revokeBoxToken(creds.refreshToken || creds.accessToken || "");
      }
      // Microsoft OneDrive (Microsoft identity platform) does not expose a single-token revoke API;
      // deleting DockMore's encrypted credential record ends access from DockMore immediately.
    } catch {
      // Ignore decryption/revocation issues during disconnect
    }
  }

  await Promise.all([
    StorageConnectionModel.deleteOne({ _id: connection._id, workspaceId }),
    FileCacheModel.deleteMany({ connectionId: connection._id, workspaceId }),
  ]);

  const betterAuthAccountId = connection.providerConfig?.betterAuthAccountId;
  // Never delete the shared Better Auth Cloudflare R2 account when disconnecting a single bucket,
  // since other R2 buckets and the Cloudflare R2 Control Plane panel share it.
  if (
    connection.provider !== "cloudflare_r2" &&
    typeof betterAuthAccountId === "string" &&
    betterAuthAccountId.length > 0
  ) {
    try {
      const { deleteBetterAuthStorageAccount } = await import("@/lib/auth/storage-oauth-sync");
      await deleteBetterAuthStorageAccount(betterAuthAccountId);
    } catch {
      // Best-effort cleanup of linked Better Auth storage account
    }
  }

  await recordActivity({
    userId,
    workspaceId,
    connectionId: connection._id,
    action: "connection.disconnect",
    resourceType: "connection",
    resourceId: connection._id.toString(),
    resourceName: connection.name,
    status: "success",
    details: { provider: connection.provider, cloudFilesPreserved: true },
  });

  return { disconnected: true, id: connection._id.toString() };
}
