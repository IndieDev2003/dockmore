import mongoose from "mongoose";
import { decryptCredentials, encryptCredentials } from "@/lib/crypto/encryption";
import { connectDB } from "@/lib/db/mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { validateExternalS3Endpoint } from "@/lib/security/ssrf";
import type { ProviderType } from "@/lib/validation/schemas";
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
import type {
  ConnectionTestResult,
  StorageProviderAdapter,
} from "@/providers/contracts/storage-provider";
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
    onGoogleTokensRefreshed: async (updated: GoogleDriveCredentials) => {
      try {
        const reEncrypted = encryptCredentials(
          updated as unknown as Record<string, unknown>,
          aad,
        );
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
      } catch (error) {
        logger.error("Failed to persist refreshed Google OAuth tokens", {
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
    preset?: "aws_s3" | "cloudflare_r2" | "custom_s3";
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

export async function createOrUpdateGoogleDriveConnection(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  credentials: GoogleDriveCredentials;
  customName?: string;
}): Promise<PublicStorageConnection> {
  await connectDB();

  const accountEmail = params.credentials.email ?? "Google Drive";
  const displayName = params.customName?.trim() || `Google Drive (${accountEmail})`;

  const existing = await StorageConnectionModel.findOne({
    workspaceId: params.workspaceId,
    provider: "google_drive",
    "providerConfig.email": accountEmail,
    status: { $ne: "disconnected" },
  });

  if (existing) {
    const aad = buildConnectionAad(params.workspaceId.toString(), existing._id.toString());
    existing.credentialsEncrypted = encryptCredentials(
      params.credentials as unknown as Record<string, unknown>,
      aad,
    );
    existing.credentialKeyVersion = process.env.CREDENTIAL_KEY_VERSION || "v1";
    existing.status = "active";
    existing.lastVerifiedAt = new Date();
    existing.lastError = undefined;
    existing.providerConfig = {
      ...(existing.providerConfig ?? {}),
      email: accountEmail,
      scope: params.credentials.scope,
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
      details: { provider: "google_drive" },
    });

    return serializeConnection(existing);
  }

  // Enforce plan connection limit before adding a new Google Drive connection
  await checkUsageLimit(params.workspaceId, "connections", 1, params.userId);

  const newId = new mongoose.Types.ObjectId();
  const aad = buildConnectionAad(params.workspaceId.toString(), newId.toString());
  const credentialsEncrypted = encryptCredentials(
    params.credentials as unknown as Record<string, unknown>,
    aad,
  );

  const created = await StorageConnectionModel.create({
    _id: newId,
    userId: params.userId,
    workspaceId: params.workspaceId,
    provider: "google_drive",
    name: displayName,
    status: "active",
    authType: "oauth",
    credentialsEncrypted,
    credentialKeyVersion: process.env.CREDENTIAL_KEY_VERSION || "v1",
    providerConfig: {
      email: accountEmail,
      scope: params.credentials.scope,
    },
    capabilities: getDefaultCapabilities("google_drive"),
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
      details: { provider: "google_drive" },
    }),
    createNotification({
      ownerId: params.userId,
      workspaceId: params.workspaceId,
      type: "connection_created",
      title: `Connected ${created.name}`,
      message: "Google Drive authorized via OAuth 2.0.",
      severity: "success",
      actionUrl: `/explorer?connectionId=${encodeURIComponent(created._id.toString())}`,
    }),
  ]);

  return serializeConnection(created);
}

export async function updateUserConnection(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  name?: string;
  config?: {
    endpoint?: string;
    region?: string;
    bucket?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    forcePathStyle?: boolean;
    preset?: "aws_s3" | "cloudflare_r2" | "custom_s3";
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

  // Revoke OAuth refresh token where supported (best effort)
  if (connection.provider === "google_drive" && connection.credentialsEncrypted) {
    try {
      const creds = decryptConnectionPayload(
        connection.credentialsEncrypted,
        workspaceId.toString(),
        connection.userId,
        connection._id.toString(),
      ) as unknown as GoogleDriveCredentials;
      if (creds.refreshToken) {
        await revokeGoogleRefreshToken(creds.refreshToken);
      }
    } catch {
      // Ignore decryption/revocation issues during disconnect
    }
  }

  await Promise.all([
    StorageConnectionModel.deleteOne({ _id: connection._id, workspaceId }),
    FileCacheModel.deleteMany({ connectionId: connection._id, workspaceId }),
  ]);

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
