"use client";

import { useForm } from "@tanstack/react-form";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { SocialAuthButtons } from "@/components/auth/social-auth-buttons";
import { FormFieldError } from "@/components/forms/field-error";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { signIn } from "@/lib/auth/auth-client";
import { formatAuthOAuthError } from "@/lib/auth/oauth-providers";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const oauthError = formatAuthOAuthError(
    searchParams.get("error"),
    searchParams.get("error_description"),
  );

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      email: "",
      password: "",
    },
    onSubmit: async ({ value }) => {
      setError(null);
      try {
        const result = await signIn.email({
          email: value.email.trim(),
          password: value.password,
        });

        if (result.error) {
          const message = result.error.message ?? "Invalid email or password";
          setError(message);
          toast.error(message);
          return;
        }

        toast.success("Signed in successfully");
        router.push("/dashboard");
        router.refresh();
      } catch {
        const message = "Unable to sign in right now. Please try again.";
        setError(message);
        toast.error(message);
      }
    },
  });

  const displayedError = error ?? oauthError;

  return (
    <Card className="[--card-spacing:--spacing(6)] shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Sign in to DockMore</CardTitle>
        <CardDescription>Access your connected cloud storage workspace.</CardDescription>
      </CardHeader>
      <form.Subscribe selector={(s) => s.isSubmitting}>
        {(isSubmitting) => (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void form.handleSubmit();
            }}
            className="flex flex-col gap-(--card-spacing)"
          >
            <CardContent className="space-y-4">
              {displayedError && (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {displayedError}
                </div>
              )}

              <SocialAuthButtons
                mode="signin"
                disabled={isSubmitting}
                callbackURL="/dashboard"
                errorCallbackURL="/login"
                onError={(message) => setError(message)}
              />

              <form.Field
                name="email"
                validators={{
                  onChange: ({ value }) => {
                    const trimmed = value.trim();
                    if (!trimmed) return "Email address is required";
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
                      return "Enter a valid email address";
                    }
                    return undefined;
                  },
                }}
              >
                {(field) => (
                  <div className="space-y-2">
                    <Label htmlFor="login-email">Email address</Label>
                    <Input
                      id="login-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="next"
                      placeholder="you@example.com"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      required
                      disabled={isSubmitting}
                    />
                    <FormFieldError meta={field.state.meta} />
                  </div>
                )}
              </form.Field>

              <form.Field
                name="password"
                validators={{
                  onChange: ({ value }) =>
                    value.length > 0 && value.length < 8
                      ? "Password must be at least 8 characters"
                      : !value
                        ? "Password is required"
                        : undefined,
                }}
              >
                {(field) => (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="login-password">Password</Label>
                      <Link
                        href="/forgot-password"
                        className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                      >
                        Forgot password?
                      </Link>
                    </div>
                    <div className="relative">
                      <Input
                        id="login-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        enterKeyHint="done"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        required
                        minLength={8}
                        disabled={isSubmitting}
                        className="pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? (
                          <EyeOff className="size-3.5" />
                        ) : (
                          <Eye className="size-3.5" />
                        )}
                      </Button>
                    </div>
                    <FormFieldError meta={field.state.meta} />
                  </div>
                )}
              </form.Field>
            </CardContent>

            <CardFooter className="flex flex-col gap-3">
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                Sign in
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Don&apos;t have an account?{" "}
                <Link
                  href="/register"
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                >
                  Create account
                </Link>
              </p>
            </CardFooter>
          </form>
        )}
      </form.Subscribe>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <LoginFormContent />
    </Suspense>
  );
}
