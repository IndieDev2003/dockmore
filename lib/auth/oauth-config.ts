import type { BetterAuthOptions } from "better-auth";
import {
  AUTH_OAUTH_PROVIDER_LABELS,
  type PublicAuthOAuthProvider,
} from "@/lib/auth/oauth-providers";

export type OAuthEnvSource = Record<string, string | undefined>;

export const CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHODS = [
  "client_secret_basic",
  "client_secret_post",
  "none",
] as const;

export type CloudflareTokenEndpointAuthMethod =
  (typeof CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHODS)[number];

export type CloudflareOAuthClientConfig =
  | {
      clientId: string;
      clientSecret: string;
      tokenEndpointAuth: { method: "client_secret_basic" | "client_secret_post" };
    }
  | {
      clientId: string;
      clientSecret?: undefined;
      tokenEndpointAuth: { method: "none" };
    };

export interface DockMoreSocialProvidersConfig {
  google?: {
    clientId: string;
    clientSecret: string;
    prompt: "select_account";
  };
  github?: {
    clientId: string;
    clientSecret: string;
  };
  microsoft?: {
    clientId: string;
    clientSecret: string;
    tenantId: string;
    prompt: "select_account";
  };
  cloudflare?: CloudflareOAuthClientConfig;
}

function readTrimmed(env: OAuthEnvSource, key: string): string | undefined {
  const raw = env[key];
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveGoogleCredentials(env: OAuthEnvSource) {
  const clientId =
    readTrimmed(env, "AUTH_GOOGLE_CLIENT_ID") ?? readTrimmed(env, "GOOGLE_CLIENT_ID");
  const clientSecret =
    readTrimmed(env, "AUTH_GOOGLE_CLIENT_SECRET") ?? readTrimmed(env, "GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    return null;
  }
  return { clientId, clientSecret };
}

function resolveGitHubCredentials(env: OAuthEnvSource) {
  const clientId =
    readTrimmed(env, "AUTH_GITHUB_CLIENT_ID") ?? readTrimmed(env, "GITHUB_CLIENT_ID");
  const clientSecret =
    readTrimmed(env, "AUTH_GITHUB_CLIENT_SECRET") ?? readTrimmed(env, "GITHUB_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    return null;
  }
  return { clientId, clientSecret };
}

function resolveMicrosoftCredentials(env: OAuthEnvSource) {
  const clientId =
    readTrimmed(env, "AUTH_MICROSOFT_CLIENT_ID") ?? readTrimmed(env, "MICROSOFT_CLIENT_ID");
  const clientSecret =
    readTrimmed(env, "AUTH_MICROSOFT_CLIENT_SECRET") ?? readTrimmed(env, "MICROSOFT_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    return null;
  }
  const tenantId =
    readTrimmed(env, "AUTH_MICROSOFT_TENANT_ID") ??
    readTrimmed(env, "MICROSOFT_TENANT_ID") ??
    "common";
  return { clientId, clientSecret, tenantId };
}

function isCloudflareTokenEndpointAuthMethod(
  value: string,
): value is CloudflareTokenEndpointAuthMethod {
  return (CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHODS as readonly string[]).includes(value);
}

function resolveCloudflareClientAuth(params: {
  clientId: string | undefined;
  clientSecret: string | undefined;
  authMethod: string | undefined;
}): CloudflareOAuthClientConfig | null {
  if (!params.clientId) {
    return null;
  }

  let method: CloudflareTokenEndpointAuthMethod;
  if (params.authMethod) {
    const normalized = params.authMethod.toLowerCase();
    if (!isCloudflareTokenEndpointAuthMethod(normalized)) {
      return null;
    }
    method = normalized;
  } else {
    method = params.clientSecret ? "client_secret_basic" : "none";
  }

  if (method === "none") {
    return {
      clientId: params.clientId,
      tokenEndpointAuth: { method: "none" },
    };
  }

  if (!params.clientSecret) {
    return null;
  }

  return {
    clientId: params.clientId,
    clientSecret: params.clientSecret,
    tokenEndpointAuth: { method },
  };
}

export function resolveCloudflareR2OAuthClient(
  env: OAuthEnvSource = process.env,
): CloudflareOAuthClientConfig | null {
  return resolveCloudflareClientAuth({
    clientId: readTrimmed(env, "CLOUDFLARE_CLIENT_ID"),
    clientSecret: readTrimmed(env, "CLOUDFLARE_CLIENT_SECRET"),
    authMethod: readTrimmed(env, "CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD"),
  });
}

function resolveCloudflareSocialAuthClient(
  env: OAuthEnvSource,
): CloudflareOAuthClientConfig | null {
  const dedicatedClientId = readTrimmed(env, "AUTH_CLOUDFLARE_CLIENT_ID");
  if (dedicatedClientId) {
    // Keep dedicated social auth isolated so a public PKCE app never inherits R2's secret/method.
    return resolveCloudflareClientAuth({
      clientId: dedicatedClientId,
      clientSecret: readTrimmed(env, "AUTH_CLOUDFLARE_CLIENT_SECRET"),
      authMethod: readTrimmed(env, "AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD"),
    });
  }
  return resolveCloudflareR2OAuthClient(env);
}

export function buildBetterAuthSocialProviders(
  env: OAuthEnvSource = process.env,
): DockMoreSocialProvidersConfig & NonNullable<BetterAuthOptions["socialProviders"]> {
  const socialProviders: DockMoreSocialProvidersConfig = {};

  const googleCreds = resolveGoogleCredentials(env);
  if (googleCreds) {
    socialProviders.google = {
      clientId: googleCreds.clientId,
      clientSecret: googleCreds.clientSecret,
      prompt: "select_account",
    };
  }

  const githubCreds = resolveGitHubCredentials(env);
  if (githubCreds) {
    socialProviders.github = {
      clientId: githubCreds.clientId,
      clientSecret: githubCreds.clientSecret,
    };
  }

  const microsoftCreds = resolveMicrosoftCredentials(env);
  if (microsoftCreds) {
    socialProviders.microsoft = {
      clientId: microsoftCreds.clientId,
      clientSecret: microsoftCreds.clientSecret,
      tenantId: microsoftCreds.tenantId,
      prompt: "select_account",
    };
  }

  const cloudflareClient = resolveCloudflareSocialAuthClient(env);
  if (cloudflareClient) {
    socialProviders.cloudflare = cloudflareClient;
  }

  return socialProviders;
}

export function getEnabledAuthOAuthProviders(
  env: OAuthEnvSource = process.env,
): PublicAuthOAuthProvider[] {
  const enabled: PublicAuthOAuthProvider[] = [];

  if (resolveGoogleCredentials(env)) {
    enabled.push({ id: "google", name: AUTH_OAUTH_PROVIDER_LABELS.google });
  }
  if (resolveGitHubCredentials(env)) {
    enabled.push({ id: "github", name: AUTH_OAUTH_PROVIDER_LABELS.github });
  }
  if (resolveMicrosoftCredentials(env)) {
    enabled.push({ id: "microsoft", name: AUTH_OAUTH_PROVIDER_LABELS.microsoft });
  }
  if (resolveCloudflareSocialAuthClient(env)) {
    enabled.push({ id: "cloudflare", name: AUTH_OAUTH_PROVIDER_LABELS.cloudflare });
  }

  return enabled;
}
