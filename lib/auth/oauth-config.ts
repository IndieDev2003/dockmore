import type { BetterAuthOptions } from "better-auth";
import {
  AUTH_OAUTH_PROVIDER_LABELS,
  type PublicAuthOAuthProvider,
} from "@/lib/auth/oauth-providers";

export type OAuthEnvSource = Record<string, string | undefined>;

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
  cloudflare?: {
    clientId: string;
    clientSecret: string;
    tokenEndpointAuth: { method: "client_secret_basic" };
  };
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

function resolveCloudflareCredentials(env: OAuthEnvSource) {
  const clientId =
    readTrimmed(env, "AUTH_CLOUDFLARE_CLIENT_ID") ?? readTrimmed(env, "CLOUDFLARE_CLIENT_ID");
  const clientSecret =
    readTrimmed(env, "AUTH_CLOUDFLARE_CLIENT_SECRET") ??
    readTrimmed(env, "CLOUDFLARE_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    return null;
  }
  return { clientId, clientSecret };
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

  const cloudflareCreds = resolveCloudflareCredentials(env);
  if (cloudflareCreds) {
    socialProviders.cloudflare = {
      clientId: cloudflareCreds.clientId,
      clientSecret: cloudflareCreds.clientSecret,
      tokenEndpointAuth: { method: "client_secret_basic" },
    };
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
  if (resolveCloudflareCredentials(env)) {
    enabled.push({ id: "cloudflare", name: AUTH_OAUTH_PROVIDER_LABELS.cloudflare });
  }

  return enabled;
}
