export const AUTH_OAUTH_PROVIDERS = ["google", "github", "microsoft"] as const;

export type AuthOAuthProviderId = (typeof AUTH_OAUTH_PROVIDERS)[number];

export interface PublicAuthOAuthProvider {
  id: AuthOAuthProviderId;
  name: string;
}

export const AUTH_OAUTH_PROVIDER_LABELS: Record<AuthOAuthProviderId, string> = {
  google: "Google",
  github: "GitHub",
  microsoft: "Microsoft",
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
