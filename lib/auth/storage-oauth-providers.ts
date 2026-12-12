export const OAUTH_STORAGE_PROVIDER_SLUGS = ["google_drive", "dropbox", "onedrive", "box"] as const;

export type OAuthStorageProviderSlug = (typeof OAUTH_STORAGE_PROVIDER_SLUGS)[number];

export const CLOUDFLARE_R2_BETTER_AUTH_PROVIDER_ID = "storage_cloudflare_r2" as const;

export const BETTER_AUTH_STORAGE_PROVIDER_IDS = [
  "storage_google_drive",
  "storage_dropbox",
  "storage_onedrive",
  "storage_box",
  "storage_cloudflare_r2",
] as const;

export type BetterAuthStorageProviderId = (typeof BETTER_AUTH_STORAGE_PROVIDER_IDS)[number];

const SLUG_TO_BETTER_AUTH_ID: Record<
  OAuthStorageProviderSlug,
  Exclude<BetterAuthStorageProviderId, "storage_cloudflare_r2">
> = {
  google_drive: "storage_google_drive",
  dropbox: "storage_dropbox",
  onedrive: "storage_onedrive",
  box: "storage_box",
};

const BETTER_AUTH_ID_TO_SLUG: Record<
  Exclude<BetterAuthStorageProviderId, "storage_cloudflare_r2">,
  OAuthStorageProviderSlug
> = {
  storage_google_drive: "google_drive",
  storage_dropbox: "dropbox",
  storage_onedrive: "onedrive",
  storage_box: "box",
};

export function isOAuthStorageProviderSlug(value: string): value is OAuthStorageProviderSlug {
  return (OAUTH_STORAGE_PROVIDER_SLUGS as readonly string[]).includes(value);
}

export function isBetterAuthStorageProviderId(
  providerId: string,
): providerId is BetterAuthStorageProviderId {
  return (BETTER_AUTH_STORAGE_PROVIDER_IDS as readonly string[]).includes(providerId);
}

export function toBetterAuthStorageProviderId(
  provider: OAuthStorageProviderSlug,
): BetterAuthStorageProviderId {
  return SLUG_TO_BETTER_AUTH_ID[provider];
}

export function fromBetterAuthStorageProviderId(
  providerId: string,
): OAuthStorageProviderSlug | null {
  switch (providerId) {
    case "storage_google_drive":
    case "storage_dropbox":
    case "storage_onedrive":
    case "storage_box":
      return BETTER_AUTH_ID_TO_SLUG[providerId];
    default:
      return null;
  }
}
