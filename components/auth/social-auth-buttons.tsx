"use client";

import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { OAuthProviderIcon } from "@/components/auth/oauth-provider-icon";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { apiFetch } from "@/lib/api/client";
import { signIn } from "@/lib/auth/auth-client";
import {
  type AuthOAuthProviderId,
  formatAuthOAuthError,
  type PublicAuthOAuthProvider,
} from "@/lib/auth/oauth-providers";

interface SocialAuthButtonsProps {
  mode: "signin" | "signup";
  disabled?: boolean;
  callbackURL?: string;
  errorCallbackURL?: string;
  onError?: (message: string) => void;
  initialProviders?: PublicAuthOAuthProvider[];
}

export function SocialAuthButtons({
  mode,
  disabled = false,
  callbackURL = "/dashboard",
  errorCallbackURL,
  onError,
  initialProviders,
}: SocialAuthButtonsProps) {
  const [pendingProvider, setPendingProvider] = useState<AuthOAuthProviderId | null>(null);

  const providersQuery = useQuery({
    queryKey: ["auth-oauth-providers"],
    queryFn: () => apiFetch<{ providers: PublicAuthOAuthProvider[] }>("/api/v1/auth/providers"),
    initialData: initialProviders ? { providers: initialProviders } : undefined,
    staleTime: 5 * 60 * 1000,
  });

  const providers = providersQuery.data?.providers ?? [];

  if (providers.length === 0) {
    return null;
  }

  const resolvedErrorUrl = errorCallbackURL ?? (mode === "signup" ? "/register" : "/login");

  async function handleSocialAuth(provider: PublicAuthOAuthProvider) {
    setPendingProvider(provider.id);
    try {
      const result = await signIn.social({
        provider: provider.id,
        callbackURL,
        newUserCallbackURL: "/dashboard",
        errorCallbackURL: resolvedErrorUrl,
        disableRedirect: true,
      });

      if (result?.error) {
        const message =
          formatAuthOAuthError(result.error.code, result.error.message) ??
          result.error.message ??
          `Could not continue with ${provider.name}.`;
        onError?.(message);
        toast.error(message);
        setPendingProvider(null);
        return;
      }

      const redirectUrl = result?.data?.url;
      if (redirectUrl) {
        window.location.assign(redirectUrl);
        return;
      }

      const fallbackMessage = `Could not start ${provider.name} sign-in. Verify provider settings and try again.`;
      onError?.(fallbackMessage);
      toast.error(fallbackMessage);
      setPendingProvider(null);
    } catch {
      const message = `Unable to connect with ${provider.name} right now. Please try again.`;
      onError?.(message);
      toast.error(message);
      setPendingProvider(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2">
        {providers.map((provider) => {
          const isPending = pendingProvider === provider.id;
          return (
            <Button
              key={provider.id}
              type="button"
              variant="outline"
              className="w-full"
              disabled={disabled || pendingProvider !== null}
              onClick={() => handleSocialAuth(provider)}
            >
              {isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <OAuthProviderIcon providerId={provider.id} />
              )}
              <span>Continue with {provider.name}</span>
            </Button>
          );
        })}
      </div>

      <div className="relative flex items-center gap-3">
        <Separator className="flex-1" />
        <span className="shrink-0 text-xs text-muted-foreground">Or continue with email</span>
        <Separator className="flex-1" />
      </div>
    </div>
  );
}
