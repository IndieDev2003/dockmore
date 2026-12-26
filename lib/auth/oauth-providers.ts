export const AUTH_OAUTH_PROVIDERS = ["google", "github", "microsoft", "cloudflare"] as const;

export type AuthOAuthProviderId = (typeof AUTH_OAUTH_PROVIDERS)[number];

export interface PublicAuthOAuthProvider {
  id: AuthOAuthProviderId;
  name: string;
}

export const AUTH_OAUTH_PROVIDER_LABELS: Record<AuthOAuthProviderId, string> = {
  google: "Google",
  github: "GitHub",
  microsoft: "Microsoft",
  cloudflare: "Cloudflare",
};

export function isAuthOAuthProviderId(value: string): value is AuthOAuthProviderId {
  return (AUTH_OAUTH_PROVIDERS as readonly string[]).includes(value);
}

export function getAuthProviderLabel(providerId: string): string {
  const normalized = providerId.trim().toLowerCase();
  if (normalized === "credential") {
    return "Email & Password";
  }
  if (isAuthOAuthProviderId(normalized)) {
    return AUTH_OAUTH_PROVIDER_LABELS[normalized];
  }
  if (!normalized) {
    return "Unknown";
  }
  return normalized
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  access_denied: "Sign-in was cancelled or access was denied by the provider.",
  state_mismatch: "Your OAuth sign-in session expired or could not be verified. Please try again.",
  state_not_found: "Your OAuth sign-in session expired or could not be verified. Please try again.",
  account_not_linked:
    "This provider account could not be linked automatically. Sign in with your existing method and link it in Settings.",
  linking_not_allowed:
    "This provider account could not be linked automatically. Sign in with your existing method and link it in Settings.",
  unable_to_link_account:
    "This provider account could not be linked automatically. Sign in with your existing method and link it in Settings.",
  "email_doesn't_match":
    "The email address on that social account does not match your DockMore account email.",
  linking_different_emails_not_allowed:
    "The email address on that social account does not match your DockMore account email.",
  social_account_already_linked: "That social account is already linked to another DockMore user.",
  email_not_found:
    "We could not retrieve a verified email address from the provider. Make sure your account has a primary email.",
  user_email_not_found:
    "We could not retrieve a verified email address from the provider. Make sure your account has a primary email.",
  provider_not_found: "This OAuth provider is not configured on this deployment.",
  no_code: "Authorization code was missing or invalid. Please try again.",
  invalid_code: "Authorization code was missing or invalid. Please try again.",
  oauth_code_missing: "Authorization code was missing or invalid. Please try again.",
  failed_to_unlink_last_account:
    "You cannot unlink your only sign-in method. Set a password or link another provider first.",
  session_expired: "For security, please sign out and sign in again before completing this action.",
  unable_to_create_user: "We could not complete sign-in with the provider. Please try again.",
  unable_to_get_user_info: "We could not complete sign-in with the provider. Please try again.",
  failed_to_get_user_info: "We could not complete sign-in with the provider. Please try again.",
  invalid_callback_request: "We could not complete sign-in with the provider. Please try again.",
  storage_provider_signin_not_allowed:
    "Storage OAuth providers cannot be used to sign in. Connect them from Storage Connections instead.",
  missing_refresh_token:
    "The storage provider did not return a refresh token. Revoke existing access in your provider account and reconnect.",
  usage_limit_reached:
    "You have reached your plan's connected storage account limit. Upgrade your plan or disconnect an existing account.",
  plan_upgrade_required:
    "You have reached your plan's connected storage account limit. Upgrade your plan or disconnect an existing account.",
  better_auth_account_not_found:
    "Could not locate the authorized storage account. Please try connecting again.",
  unsupported_provider: "This storage provider is not supported.",
  redirect_uri_mismatch:
    "The OAuth redirect URI does not match the URL registered with the provider.",
  invalid_origin: "The request origin is not trusted by the authentication server.",
  invalid_scope:
    "The OAuth provider rejected one or more requested scopes. Check that the scopes enabled on your OAuth client match server configuration.",
  invalid_client:
    "The OAuth client credentials or token endpoint authentication method were rejected by the provider.",
  invalid_request:
    "The OAuth request was rejected by the provider. Verify your redirect URI and client configuration.",
  unauthorized_client: "This OAuth client is not authorized for the requested grant type or flow.",
  invalid_grant:
    "The OAuth authorization code or refresh token is invalid or expired. Please try again.",
  unsupported_response_type:
    "The OAuth client does not support the authorization code response type.",
  cloudflare_oauth_not_connected:
    "Connect your Cloudflare account via OAuth before managing R2 buckets.",
};

export function formatAuthOAuthError(
  errorCode: string | null | undefined,
  _errorDescription?: string | null,
): string | null {
  if (!errorCode) {
    return null;
  }
  const normalized = errorCode.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  return (
    OAUTH_ERROR_MESSAGES[normalized] ??
    "We could not complete authentication with that provider. Please try again."
  );
}
