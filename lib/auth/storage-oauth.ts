import type { GenericOAuthConfig, GenericOAuthUserInfo } from "better-auth/plugins";
import { type OAuthEnvSource, resolveCloudflareR2OAuthClient } from "@/lib/auth/oauth-config";
import type {
  BetterAuthStorageProviderId,
  OAuthStorageProviderSlug,
} from "@/lib/auth/storage-oauth-providers";
import { DROPBOX_SCOPES } from "@/providers/dropbox/dropbox.adapter";
import { GOOGLE_DRIVE_SCOPES } from "@/providers/google-drive/google-drive.adapter";
import { ONEDRIVE_SCOPES } from "@/providers/onedrive/onedrive.adapter";

export const DEFAULT_CLOUDFLARE_R2_SCOPES = [
  "user-details.read",
  "account-settings.read",
  "workers-r2.read",
  "workers-r2.write",
  "offline_access",
];

const CLOUDFLARE_LEGACY_SCOPE_ALIASES: Record<string, string> = {
  "account.read": "account-settings.read",
  "workers_r2.read": "workers-r2.read",
  "workers_r2.write": "workers-r2.write",
};

export function resolveCloudflareOAuthScopes(env: OAuthEnvSource = process.env): string[] {
  const raw = readTrimmed(env, "CLOUDFLARE_OAUTH_SCOPES");
  if (!raw) {
    return [...DEFAULT_CLOUDFLARE_R2_SCOPES];
  }
  const parsed = raw
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => CLOUDFLARE_LEGACY_SCOPE_ALIASES[item] ?? item);
  return parsed.length > 0 ? Array.from(new Set(parsed)) : [...DEFAULT_CLOUDFLARE_R2_SCOPES];
}

function readTrimmed(env: OAuthEnvSource, key: string): string | undefined {
  const raw = env[key];
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

async function fetchGoogleDriveAccountProfile(accessToken: string): Promise<{
  id?: string;
  email?: string;
  name?: string;
  image?: string;
}> {
  const aboutRes = await fetch(
    "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName,permissionId,photoLink)",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    },
  );

  if (aboutRes.ok) {
    const aboutJson = (await aboutRes.json()) as {
      user?: {
        emailAddress?: string;
        displayName?: string;
        permissionId?: string;
        photoLink?: string;
      };
    };
    const email = aboutJson.user?.emailAddress?.trim();
    if (email || aboutJson.user?.permissionId) {
      return {
        id: aboutJson.user?.permissionId?.trim() || email,
        email,
        name: aboutJson.user?.displayName?.trim() || email,
        image: aboutJson.user?.photoLink?.trim(),
      };
    }
  }

  const userinfoRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!userinfoRes.ok) {
    return {};
  }
  const userinfo = (await userinfoRes.json()) as {
    id?: string;
    email?: string;
    name?: string;
    picture?: string;
  };
  return {
    id: userinfo.id?.trim() || userinfo.email?.trim(),
    email: userinfo.email?.trim(),
    name: userinfo.name?.trim() || userinfo.email?.trim(),
    image: userinfo.picture?.trim(),
  };
}

async function fetchDropboxAccountProfile(accessToken: string): Promise<{
  id?: string;
  email?: string;
  name?: string;
  emailVerified?: boolean;
}> {
  const res = await fetch("https://api.dropboxapi.com/2/users/get_current_account", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    return {};
  }
  const json = (await res.json()) as {
    account_id?: string;
    email?: string;
    email_verified?: boolean;
    name?: { display_name?: string };
  };
  return {
    id: json.account_id?.trim() || json.email?.trim(),
    email: json.email?.trim(),
    name: json.name?.display_name?.trim() || json.email?.trim(),
    emailVerified: json.email_verified ?? true,
  };
}

async function fetchOneDriveAccountProfile(accessToken: string): Promise<{
  id?: string;
  email?: string;
  name?: string;
}> {
  const res = await fetch(
    "https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!res.ok) {
    return {};
  }
  const json = (await res.json()) as {
    id?: string;
    displayName?: string;
    mail?: string;
    userPrincipalName?: string;
  };
  const email = json.mail?.trim() || json.userPrincipalName?.trim();
  return {
    id: json.id?.trim() || email,
    email,
    name: json.displayName?.trim() || email,
  };
}

async function fetchBoxAccountProfile(accessToken: string): Promise<{
  id?: string;
  email?: string;
  name?: string;
}> {
  const res = await fetch("https://api.box.com/2.0/users/me?fields=id,name,login", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    return {};
  }
  const json = (await res.json()) as {
    id?: string;
    name?: string;
    login?: string;
  };
  const email = json.login?.trim();
  return {
    id: json.id?.trim() || email,
    email,
    name: json.name?.trim() || email,
  };
}

async function fetchCloudflareAccountProfile(accessToken: string): Promise<{
  id?: string;
  email?: string;
  name?: string;
}> {
  const res = await fetch("https://api.cloudflare.com/client/v4/user", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    return {};
  }
  const json = (await res.json()) as {
    success?: boolean;
    result?: {
      id?: string;
      email?: string;
      first_name?: string | null;
      last_name?: string | null;
    };
  };
  if (!json.success || !json.result) {
    return {};
  }
  const email = json.result.email?.trim();
  const fullName = [json.result.first_name, json.result.last_name]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ");
  return {
    id: json.result.id?.trim() || email,
    email,
    name: fullName || email,
  };
}

export async function fetchStorageProviderAccountEmail(
  provider: OAuthStorageProviderSlug,
  accessToken: string,
): Promise<{ email?: string; accountId?: string }> {
  if (!accessToken) {
    return {};
  }
  try {
    switch (provider) {
      case "google_drive": {
        const profile = await fetchGoogleDriveAccountProfile(accessToken);
        return { email: profile.email, accountId: profile.id };
      }
      case "dropbox": {
        const profile = await fetchDropboxAccountProfile(accessToken);
        return { email: profile.email, accountId: profile.id };
      }
      case "onedrive": {
        const profile = await fetchOneDriveAccountProfile(accessToken);
        return { email: profile.email, accountId: profile.id };
      }
      case "box": {
        const profile = await fetchBoxAccountProfile(accessToken);
        return { email: profile.email, accountId: profile.id };
      }
    }
  } catch {
    return {};
  }
}

export function buildBetterAuthStorageOAuthConfigs(
  env: OAuthEnvSource = process.env,
): GenericOAuthConfig<BetterAuthStorageProviderId>[] {
  const configs: GenericOAuthConfig<BetterAuthStorageProviderId>[] = [];

  const googleClientId = readTrimmed(env, "GOOGLE_CLIENT_ID");
  const googleClientSecret = readTrimmed(env, "GOOGLE_CLIENT_SECRET");
  if (googleClientId && googleClientSecret) {
    configs.push({
      providerId: "storage_google_drive",
      name: "Google Drive",
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      scopes: GOOGLE_DRIVE_SCOPES,
      accessType: "offline",
      prompt: "consent",
      pkce: true,
      disableSignUp: true,
      authorizationUrlParams: {
        include_granted_scopes: "true",
      },
      async getUserInfo(tokens): Promise<GenericOAuthUserInfo | null> {
        if (!tokens.accessToken) return null;
        const profile = await fetchGoogleDriveAccountProfile(tokens.accessToken);
        if (!profile.id && !profile.email) return null;
        return {
          id: profile.id || profile.email || "",
          email: profile.email,
          name: profile.name || profile.email || "Google Drive",
          emailVerified: true,
          image: profile.image,
        };
      },
    });
  }

  const dropboxClientId = readTrimmed(env, "DROPBOX_CLIENT_ID");
  const dropboxClientSecret = readTrimmed(env, "DROPBOX_CLIENT_SECRET");
  if (dropboxClientId && dropboxClientSecret) {
    configs.push({
      providerId: "storage_dropbox",
      name: "Dropbox",
      clientId: dropboxClientId,
      clientSecret: dropboxClientSecret,
      authorizationUrl: "https://www.dropbox.com/oauth2/authorize",
      tokenUrl: "https://api.dropboxapi.com/oauth2/token",
      scopes: DROPBOX_SCOPES,
      pkce: true,
      disableSignUp: true,
      authorizationUrlParams: {
        token_access_type: "offline",
      },
      async getUserInfo(tokens): Promise<GenericOAuthUserInfo | null> {
        if (!tokens.accessToken) return null;
        const profile = await fetchDropboxAccountProfile(tokens.accessToken);
        if (!profile.id && !profile.email) return null;
        return {
          id: profile.id || profile.email || "",
          email: profile.email,
          name: profile.name || profile.email || "Dropbox",
          emailVerified: profile.emailVerified ?? true,
        };
      },
    });
  }

  const microsoftClientId = readTrimmed(env, "MICROSOFT_CLIENT_ID");
  const microsoftClientSecret = readTrimmed(env, "MICROSOFT_CLIENT_SECRET");
  if (microsoftClientId && microsoftClientSecret) {
    const tenantId = readTrimmed(env, "MICROSOFT_TENANT_ID") ?? "common";
    configs.push({
      providerId: "storage_onedrive",
      name: "Microsoft OneDrive",
      clientId: microsoftClientId,
      clientSecret: microsoftClientSecret,
      authorizationUrl: `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize`,
      tokenUrl: `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
      scopes: ONEDRIVE_SCOPES,
      prompt: "select_account",
      pkce: true,
      disableSignUp: true,
      async getUserInfo(tokens): Promise<GenericOAuthUserInfo | null> {
        if (!tokens.accessToken) return null;
        const profile = await fetchOneDriveAccountProfile(tokens.accessToken);
        if (!profile.id && !profile.email) return null;
        return {
          id: profile.id || profile.email || "",
          email: profile.email,
          name: profile.name || profile.email || "Microsoft OneDrive",
          emailVerified: true,
        };
      },
    });
  }

  const boxClientId = readTrimmed(env, "BOX_CLIENT_ID");
  const boxClientSecret = readTrimmed(env, "BOX_CLIENT_SECRET");
  if (boxClientId && boxClientSecret) {
    configs.push({
      providerId: "storage_box",
      name: "Box",
      clientId: boxClientId,
      clientSecret: boxClientSecret,
      authorizationUrl: "https://account.box.com/api/oauth2/authorize",
      tokenUrl: "https://api.box.com/oauth2/token",
      pkce: true,
      disableSignUp: true,
      async getUserInfo(tokens): Promise<GenericOAuthUserInfo | null> {
        if (!tokens.accessToken) return null;
        const profile = await fetchBoxAccountProfile(tokens.accessToken);
        if (!profile.id && !profile.email) return null;
        return {
          id: profile.id || profile.email || "",
          email: profile.email,
          name: profile.name || profile.email || "Box",
          emailVerified: true,
        };
      },
    });
  }

  const cloudflareClient = resolveCloudflareR2OAuthClient(env);
  if (cloudflareClient) {
    configs.push({
      providerId: "storage_cloudflare_r2",
      name: "Cloudflare R2",
      clientId: cloudflareClient.clientId,
      ...(cloudflareClient.clientSecret ? { clientSecret: cloudflareClient.clientSecret } : {}),
      authorizationUrl: "https://dash.cloudflare.com/oauth2/auth",
      tokenUrl: "https://dash.cloudflare.com/oauth2/token",
      tokenEndpointAuth: cloudflareClient.tokenEndpointAuth,
      scopes: resolveCloudflareOAuthScopes(env),
      pkce: true,
      disableSignUp: true,
      async getUserInfo(tokens): Promise<GenericOAuthUserInfo | null> {
        if (!tokens.accessToken) return null;
        const profile = await fetchCloudflareAccountProfile(tokens.accessToken);
        if (!profile.id && !profile.email) return null;
        return {
          id: profile.id || profile.email || "",
          email: profile.email,
          name: profile.name || profile.email || "Cloudflare R2",
          emailVerified: true,
        };
      },
    });
  }

  return configs;
}
