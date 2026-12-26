import type { BetterAuthStorageProviderId } from "@/lib/auth/storage-oauth-providers";
import { ValidationError } from "@/lib/errors";
import type { ProviderType, S3Preset } from "@/lib/validation/schemas";
import { BOX_CAPABILITIES, BoxAdapter, type BoxCredentials } from "@/providers/box/box.adapter";
import {
  CLOUDFLARE_R2_OAUTH_CAPABILITIES,
  CloudflareR2OAuthAdapter,
  type CloudflareR2OAuthCredentials,
} from "@/providers/cloudflare-r2/cloudflare-r2.adapter";
import type {
  ProviderCapabilities,
  StorageProviderAdapter,
} from "@/providers/contracts/storage-provider";
import {
  DROPBOX_CAPABILITIES,
  DropboxAdapter,
  type DropboxCredentials,
} from "@/providers/dropbox/dropbox.adapter";
import {
  GOOGLE_DRIVE_CAPABILITIES,
  GoogleDriveAdapter,
  type GoogleDriveCredentials,
} from "@/providers/google-drive/google-drive.adapter";
import {
  ONEDRIVE_CAPABILITIES,
  OneDriveAdapter,
  type OneDriveCredentials,
} from "@/providers/onedrive/onedrive.adapter";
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
  betterAuthProviderId?: BetterAuthStorageProviderId;
  oauthAuthorizePath?: string;
  requiredEnvVars?: string[];
}

export function getProviderCatalog(): ProviderCatalogEntry[] {
  const googleConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );
  const dropboxConfigured = Boolean(
    process.env.DROPBOX_CLIENT_ID?.trim() && process.env.DROPBOX_CLIENT_SECRET?.trim(),
  );
  const onedriveConfigured = Boolean(
    process.env.MICROSOFT_CLIENT_ID?.trim() && process.env.MICROSOFT_CLIENT_SECRET?.trim(),
  );
  const boxConfigured = Boolean(
    process.env.BOX_CLIENT_ID?.trim() && process.env.BOX_CLIENT_SECRET?.trim(),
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
      id: "backblaze_b2",
      provider: "s3",
      preset: "backblaze_b2",
      name: "Backblaze B2",
      description: "S3-compatible Backblaze B2 Cloud Storage buckets using application keys.",
      authType: "credentials",
      status: "available",
      capabilities: S3_CAPABILITIES,
      configured: true,
    },
    {
      id: "wasabi",
      provider: "s3",
      preset: "wasabi",
      name: "Wasabi",
      description: "S3-compatible Wasabi hot cloud storage buckets using scoped IAM keys.",
      authType: "credentials",
      status: "available",
      capabilities: S3_CAPABILITIES,
      configured: true,
    },
    {
      id: "digitalocean_spaces",
      provider: "s3",
      preset: "digitalocean_spaces",
      name: "DigitalOcean Spaces",
      description: "S3-compatible DigitalOcean Spaces object storage via Spaces access keys.",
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
      description: "Connect MinIO, Ceph, Storj, or any SSRF-validated S3 HTTPS endpoint.",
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
      betterAuthProviderId: "storage_google_drive",
      oauthAuthorizePath: "/api/v1/connections/google/authorize",
      requiredEnvVars: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    },
    {
      id: "dropbox",
      provider: "dropbox",
      name: "Dropbox",
      description: "Connect your Dropbox account securely via OAuth 2.0 + PKCE.",
      authType: "oauth",
      status: "available",
      capabilities: DROPBOX_CAPABILITIES,
      configured: dropboxConfigured,
      betterAuthProviderId: "storage_dropbox",
      oauthAuthorizePath: "/api/v1/connections/oauth/dropbox/authorize",
      requiredEnvVars: ["DROPBOX_CLIENT_ID", "DROPBOX_CLIENT_SECRET"],
    },
    {
      id: "onedrive",
      provider: "onedrive",
      name: "Microsoft OneDrive",
      description: "Connect Microsoft OneDrive via Microsoft Graph OAuth 2.0 + PKCE.",
      authType: "oauth",
      status: "available",
      capabilities: ONEDRIVE_CAPABILITIES,
      configured: onedriveConfigured,
      betterAuthProviderId: "storage_onedrive",
      oauthAuthorizePath: "/api/v1/connections/oauth/onedrive/authorize",
      requiredEnvVars: ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"],
    },
    {
      id: "box",
      provider: "box",
      name: "Box",
      description: "Connect your Box account securely via Box OAuth 2.0 + PKCE.",
      authType: "oauth",
      status: "available",
      capabilities: BOX_CAPABILITIES,
      configured: boxConfigured,
      betterAuthProviderId: "storage_box",
      oauthAuthorizePath: "/api/v1/connections/oauth/box/authorize",
      requiredEnvVars: ["BOX_CLIENT_ID", "BOX_CLIENT_SECRET"],
    },
  ];
}

export function getDefaultCapabilities(provider: ProviderType): ProviderCapabilities {
  switch (provider) {
    case "s3":
      return { ...S3_CAPABILITIES };
    case "cloudflare_r2":
      return { ...CLOUDFLARE_R2_OAUTH_CAPABILITIES };
    case "google_drive":
      return { ...GOOGLE_DRIVE_CAPABILITIES };
    case "dropbox":
      return { ...DROPBOX_CAPABILITIES };
    case "onedrive":
      return { ...ONEDRIVE_CAPABILITIES };
    case "box":
      return { ...BOX_CAPABILITIES };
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
  onTokensRefreshed?: (updated: Record<string, unknown>) => Promise<void> | void;
  onGoogleTokensRefreshed?: (updated: GoogleDriveCredentials) => Promise<void> | void;
}): StorageProviderAdapter {
  const onTokensRefreshed = params.onTokensRefreshed;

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

    case "cloudflare_r2": {
      const creds: CloudflareR2OAuthCredentials = {
        accessToken: params.credentials.accessToken as string | undefined,
        refreshToken: params.credentials.refreshToken as string | undefined,
        expiryDate: params.credentials.expiryDate as number | undefined,
        scope: params.credentials.scope as string | undefined,
        tokenType: params.credentials.tokenType as string | undefined,
        email: (params.credentials.email ?? params.providerConfig.email) as string | undefined,
      };
      return new CloudflareR2OAuthAdapter(
        creds,
        {
          accountId: String(params.providerConfig.accountId ?? ""),
          bucket: String(params.providerConfig.bucket ?? ""),
          jurisdiction: params.providerConfig.jurisdiction as string | undefined,
        },
        {
          onTokensRefreshed: onTokensRefreshed
            ? (updated) => onTokensRefreshed(updated as unknown as Record<string, unknown>)
            : undefined,
        },
      );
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
        onTokensRefreshed: (updated) => {
          if (onTokensRefreshed) {
            return onTokensRefreshed(updated as unknown as Record<string, unknown>);
          }
          return params.onGoogleTokensRefreshed?.(updated);
        },
      });
    }

    case "dropbox": {
      const creds: DropboxCredentials = {
        accessToken: params.credentials.accessToken as string | undefined,
        refreshToken: String(params.credentials.refreshToken ?? ""),
        expiryDate: params.credentials.expiryDate as number | undefined,
        scope: params.credentials.scope as string | undefined,
        tokenType: params.credentials.tokenType as string | undefined,
        email: params.credentials.email as string | undefined,
        accountId: params.credentials.accountId as string | undefined,
      };
      return new DropboxAdapter(creds, {
        onTokensRefreshed: onTokensRefreshed
          ? (updated) => onTokensRefreshed(updated as unknown as Record<string, unknown>)
          : undefined,
      });
    }

    case "onedrive": {
      const creds: OneDriveCredentials = {
        accessToken: params.credentials.accessToken as string | undefined,
        refreshToken: String(params.credentials.refreshToken ?? ""),
        expiryDate: params.credentials.expiryDate as number | undefined,
        scope: params.credentials.scope as string | undefined,
        tokenType: params.credentials.tokenType as string | undefined,
        email: params.credentials.email as string | undefined,
        accountId: params.credentials.accountId as string | undefined,
      };
      return new OneDriveAdapter(creds, {
        onTokensRefreshed: onTokensRefreshed
          ? (updated) => onTokensRefreshed(updated as unknown as Record<string, unknown>)
          : undefined,
      });
    }

    case "box": {
      const creds: BoxCredentials = {
        accessToken: params.credentials.accessToken as string | undefined,
        refreshToken: String(params.credentials.refreshToken ?? ""),
        expiryDate: params.credentials.expiryDate as number | undefined,
        scope: params.credentials.scope as string | undefined,
        tokenType: params.credentials.tokenType as string | undefined,
        email: params.credentials.email as string | undefined,
        accountId: params.credentials.accountId as string | undefined,
      };
      return new BoxAdapter(creds, {
        onTokensRefreshed: onTokensRefreshed
          ? (updated) => onTokensRefreshed(updated as unknown as Record<string, unknown>)
          : undefined,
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
