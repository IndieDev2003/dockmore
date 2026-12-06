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
import { recordActivity } from "@/modules/activity/activity.service";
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

export function buildConnectionAad(userId: string, connectionId: string): string {
  return `dockmore:connection:${userId}:${connectionId}`;
}

export function serializeConnection(doc: {
  _id: mongoose.Types.ObjectId;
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

export async function listUserConnections(userId: string): Promise<PublicStorageConnection[]> {
  await connectDB();
  const docs = await StorageConnectionModel.find({
    userId,
    status: { $ne: "disconnected" },
  })
    .sort({ createdAt: -1 })
    .lean();

  return docs.map(serializeConnection);
}

export async function getUserConnection(
  userId: string,
  connectionId: string,
): Promise<PublicStorageConnection> {
  await connectDB();
  const objId = parseObjectId(connectionId);
  const doc = await StorageConnectionModel.findOne({ _id: objId, userId }).lean();
  if (!doc) {
    throw new NotFoundError("Storage connection not found");
  }
  return serializeConnection(doc);
}

export async function resolveOwnedConnectionAdapter(
  userId: string,
  connectionId: string,
): Promise<{
  connection: StorageConnectionDocument;
  adapter: StorageProviderAdapter;
}> {
  await connectDB();
  const objId = parseObjectId(connectionId);
  const connection = await StorageConnectionModel.findOne({
    _id: objId,
    userId,
    status: { $ne: "disconnected" },
  }).select("+credentialsEncrypted");

  if (!connection) {
    throw new NotFoundError("Storage connection not found");
  }

  const aad = buildConnectionAad(userId, connection._id.toString());
  const credentials = decryptCredentials<Record<string, unknown>>(
    connection.credentialsEncrypted,
    aad,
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
        const reEncrypted = encryptCredentials(updated as unknown as Record<string, unknown>, aad);
        await StorageConnectionModel.updateOne(
          { _id: connection._id, userId },
          {
            $set: {
              credentialsEncrypted: reEncrypted,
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
  const aad = buildConnectionAad(params.userId, newId.toString());
  const credentialsEncrypted = encryptCredentials(secretPayload, aad);

  const created = await StorageConnectionModel.create({
    _id: newId,
    userId: params.userId,
    provider: "s3",
    name: params.name.trim(),
    status: "active",
    authType: "credentials",
    credentialsEncrypted,
    providerConfig,
    capabilities: getDefaultCapabilities("s3"),
    lastVerifiedAt: new Date(),
  });

  await recordActivity({
    userId: params.userId,
    connectionId: created._id,
    action: "connection.create",
    resourceType: "connection",
    resourceId: created._id.toString(),
    resourceName: created.name,
    status: "success",
    details: { provider: "s3", preset: providerConfig.preset, bucket: providerConfig.bucket },
  });

  return {
    connection: serializeConnection(created),
    testResult,
  };
}

export async function createOrUpdateGoogleDriveConnection(params: {
  userId: string;
  credentials: GoogleDriveCredentials;
  customName?: string;
}): Promise<PublicStorageConnection> {
  await connectDB();

  const accountEmail = params.credentials.email ?? "Google Drive";
  const displayName = params.customName?.trim() || `Google Drive (${accountEmail})`;

  // Check if user already has a Google Drive connection for the same email to reconnect cleanly
  const existing = await StorageConnectionModel.findOne({
    userId: params.userId,
    provider: "google_drive",
    "providerConfig.email": accountEmail,
    status: { $ne: "disconnected" },
  });

  if (existing) {
    const aad = buildConnectionAad(params.userId, existing._id.toString());
    existing.credentialsEncrypted = encryptCredentials(
      params.credentials as unknown as Record<string, unknown>,
      aad,
    );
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

  const newId = new mongoose.Types.ObjectId();
  const aad = buildConnectionAad(params.userId, newId.toString());
  const credentialsEncrypted = encryptCredentials(
    params.credentials as unknown as Record<string, unknown>,
    aad,
  );

  const created = await StorageConnectionModel.create({
    _id: newId,
    userId: params.userId,
    provider: "google_drive",
    name: displayName,
    status: "active",
    authType: "oauth",
    credentialsEncrypted,
    providerConfig: {
      email: accountEmail,
      scope: params.credentials.scope,
    },
    capabilities: getDefaultCapabilities("google_drive"),
    lastVerifiedAt: new Date(),
  });

  await recordActivity({
    userId: params.userId,
    connectionId: created._id,
    action: "connection.create",
    resourceType: "connection",
    resourceId: created._id.toString(),
    resourceName: created.name,
    status: "success",
    details: { provider: "google_drive" },
  });

  return serializeConnection(created);
}

export async function updateUserConnection(params: {
  userId: string;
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
    userId: params.userId,
    status: { $ne: "disconnected" },
  }).select("+credentialsEncrypted");

  if (!connection) {
    throw new NotFoundError("Storage connection not found");
  }

  if (params.name !== undefined) {
    connection.name = params.name.trim();
  }

  if (params.config && connection.provider === "s3") {
    const aad = buildConnectionAad(params.userId, connection._id.toString());
    const currentCreds = decryptCredentials<Record<string, unknown>>(
      connection.credentialsEncrypted,
      aad,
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
    connection.status = "active";
    connection.lastVerifiedAt = new Date();
    connection.lastError = undefined;
  }

  await connection.save();

  await recordActivity({
    userId: params.userId,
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
  connectionId: string,
): Promise<{ connection: PublicStorageConnection; testResult: ConnectionTestResult }> {
  const { connection, adapter } = await resolveOwnedConnectionAdapter(userId, connectionId);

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

    connection.status = isAuthExpired ? "expired" : "error";
    connection.lastError = message;
    await connection.save();

    await recordActivity({
      userId,
      connectionId: connection._id,
      action: "connection.test",
      resourceType: "connection",
      resourceId: connection._id.toString(),
      resourceName: connection.name,
      status: "failure",
      details: { message },
    });

    throw error;
  }
}

export async function disconnectUserConnection(
  userId: string,
  connectionId: string,
): Promise<{ disconnected: true; id: string }> {
  await connectDB();
  const objId = parseObjectId(connectionId);
  const connection = await StorageConnectionModel.findOne({
    _id: objId,
    userId,
  }).select("+credentialsEncrypted");

  if (!connection) {
    throw new NotFoundError("Storage connection not found");
  }

  // Revoke OAuth refresh token where supported (best effort), NEVER delete cloud files!
  if (connection.provider === "google_drive" && connection.credentialsEncrypted) {
    try {
      const aad = buildConnectionAad(userId, connection._id.toString());
      const creds = decryptCredentials<Record<string, unknown>>(
        connection.credentialsEncrypted,
        aad,
      ) as unknown as GoogleDriveCredentials;
      if (creds.refreshToken) {
        await revokeGoogleRefreshToken(creds.refreshToken);
      }
    } catch {
      // Ignore decryption/revocation issues during disconnect
    }
  }

  // Delete connection record and its cached metadata in DockMore only
  await Promise.all([
    StorageConnectionModel.deleteOne({ _id: connection._id, userId }),
    FileCacheModel.deleteMany({ connectionId: connection._id, userId }),
  ]);

  await recordActivity({
    userId,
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
