import { ValidationError } from "@/lib/errors";
import type { ProviderType, S3Preset } from "@/lib/validation/schemas";
import type {
  ProviderCapabilities,
  StorageProviderAdapter,
} from "@/providers/contracts/storage-provider";
import {
  GOOGLE_DRIVE_CAPABILITIES,
  GoogleDriveAdapter,
  type GoogleDriveCredentials,
} from "@/providers/google-drive/google-drive.adapter";
import { S3_CAPABILITIES, type S3AdapterConfig, S3StorageAdapter } from "@/providers/s3/s3.adapter";

export interface ProviderCatalogEntry {
  id: string;
  provider: ProviderType;
  preset?: S3Preset;
  name: string;
  description: string;
  authType: "credentials" | "oauth";
  status: "available" | "coming_soon";
  capabilities: ProviderCapabilities;
  configured: boolean;
}

export function getProviderCatalog(): ProviderCatalogEntry[] {
  const googleConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );

  return [
    {
      id: "cloudflare_r2",
      provider: "s3",
      preset: "cloudflare_r2",
      name: "Cloudflare R2",
      description: "Zero-egress S3-compatible object storage from Cloudflare.",
      authType: "credentials",
      status: "available",
      capabilities: S3_CAPABILITIES,
      configured: true,
    },
    {
      id: "aws_s3",
      provider: "s3",
      preset: "aws_s3",
      name: "Amazon S3",
      description: "Connect any AWS S3 bucket using scoped IAM access keys.",
      authType: "credentials",
      status: "available",
      capabilities: S3_CAPABILITIES,
      configured: true,
    },
    {
      id: "custom_s3",
      provider: "s3",
      preset: "custom_s3",
      name: "Custom S3-Compatible",
      description: "Connect Backblaze B2, Wasabi, DigitalOcean Spaces, MinIO, or any S3 endpoint.",
      authType: "credentials",
      status: "available",
      capabilities: S3_CAPABILITIES,
      configured: true,
    },
    {
      id: "google_drive",
      provider: "google_drive",
      name: "Google Drive",
      description: "Connect your Google Drive account securely via OAuth 2.0.",
      authType: "oauth",
      status: "available",
      capabilities: GOOGLE_DRIVE_CAPABILITIES,
      configured: googleConfigured,
    },
    {
      id: "dropbox",
      provider: "dropbox",
      name: "Dropbox",
      description: "Planned integration using the Dropbox API.",
      authType: "oauth",
      status: "coming_soon",
      capabilities: {
        supportsFolders: true,
        supportsMultipartUpload: false,
        supportsResumableUpload: true,
        supportsNativeCopy: true,
        supportsMove: true,
        supportsSearch: true,
        supportsWebhooks: true,
        supportsSharing: true,
        supportsQuota: true,
      },
      configured: false,
    },
    {
      id: "onedrive",
      provider: "onedrive",
      name: "Microsoft OneDrive",
      description: "Planned integration using Microsoft Graph.",
      authType: "oauth",
      status: "coming_soon",
      capabilities: {
        supportsFolders: true,
        supportsMultipartUpload: false,
        supportsResumableUpload: true,
        supportsNativeCopy: true,
        supportsMove: true,
        supportsSearch: true,
        supportsWebhooks: true,
        supportsSharing: true,
        supportsQuota: true,
      },
      configured: false,
    },
  ];
}

export function getDefaultCapabilities(provider: ProviderType): ProviderCapabilities {
  switch (provider) {
    case "s3":
      return { ...S3_CAPABILITIES };
    case "google_drive":
      return { ...GOOGLE_DRIVE_CAPABILITIES };
    default:
      throw new ValidationError(
        `Provider "${provider}" is not yet supported`,
        undefined,
        "UNSUPPORTED_PROVIDER",
      );
  }
}

export function createProviderAdapter(params: {
  provider: ProviderType;
  credentials: Record<string, unknown>;
  providerConfig: Record<string, unknown>;
  onGoogleTokensRefreshed?: (updated: GoogleDriveCredentials) => Promise<void> | void;
}): StorageProviderAdapter {
  switch (params.provider) {
    case "s3": {
      const config: S3AdapterConfig = {
        endpoint: String(params.providerConfig.endpoint ?? ""),
        region: String(params.providerConfig.region ?? "auto"),
        bucket: String(params.providerConfig.bucket ?? ""),
        forcePathStyle: Boolean(params.providerConfig.forcePathStyle),
        preset: (params.providerConfig.preset as S3Preset | undefined) ?? "custom_s3",
        accessKeyId: String(params.credentials.accessKeyId ?? ""),
        secretAccessKey: String(params.credentials.secretAccessKey ?? ""),
      };
      return new S3StorageAdapter(config);
    }

    case "google_drive": {
      const creds: GoogleDriveCredentials = {
        accessToken: params.credentials.accessToken as string | undefined,
        refreshToken: String(params.credentials.refreshToken ?? ""),
        expiryDate: params.credentials.expiryDate as number | undefined,
        scope: params.credentials.scope as string | undefined,
        tokenType: params.credentials.tokenType as string | undefined,
        email: params.credentials.email as string | undefined,
      };
      return new GoogleDriveAdapter(creds, {
        onTokensRefreshed: params.onGoogleTokensRefreshed,
      });
    }

    default:
      throw new ValidationError(
        `Provider "${params.provider}" adapter is not yet implemented`,
        undefined,
        "UNSUPPORTED_PROVIDER",
      );
  }
}

export function assertCapability(
  capabilities: ProviderCapabilities,
  capability: keyof ProviderCapabilities,
  actionLabel: string,
): void {
  if (!capabilities[capability]) {
    throw new ValidationError(
      `This storage provider does not support ${actionLabel}`,
      { capability },
      "CAPABILITY_UNSUPPORTED",
    );
  }
}
