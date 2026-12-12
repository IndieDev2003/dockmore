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
import { signUp } from "@/lib/auth/auth-client";
import { formatAuthOAuthError } from "@/lib/auth/oauth-providers";

function RegisterFormContent() {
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
      name: "",
      email: "",
      password: "",
    },
    onSubmit: async ({ value }) => {
      setError(null);
      if (value.password.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }

      try {
        const result = await signUp.email({
          name: value.name.trim(),
          email: value.email.trim(),
          password: value.password,
        });

        if (result.error) {
          const message = result.error.message ?? "Could not create account";
          setError(message);
          toast.error(message);
          return;
        }

        toast.success("Account created! Welcome to DockMore.");
        router.push("/dashboard");
        router.refresh();
      } catch {
        const message = "Unable to create account right now. Please try again.";
        setError(message);
        toast.error(message);
      }
    },
  });

  const displayedError = error ?? oauthError;

  return (
    <Card className="[--card-spacing:--spacing(6)] shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Create your DockMore account</CardTitle>
        <CardDescription>
          Connect your cloud storage providers and manage everything in one place.
        </CardDescription>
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
                mode="signup"
                disabled={isSubmitting}
                callbackURL="/dashboard"
                errorCallbackURL="/register"
                onError={(message) => setError(message)}
              />

              <form.Field
                name="name"
                validators={{
                  onChange: ({ value }) => {
                    const trimmed = value.trim();
                    if (trimmed.length < 2) return "Full name must be at least 2 characters";
                    if (trimmed.length > 100) return "Full name must be 100 characters or fewer";
                    return undefined;
                  },
                }}
              >
                {(field) => (
                  <div className="space-y-2">
                    <Label htmlFor="register-name">Full name</Label>
                    <Input
                      id="register-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      enterKeyHint="next"
                      placeholder="Alex Rivera"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      required
                      minLength={2}
                      maxLength={100}
                      disabled={isSubmitting}
                    />
                    <FormFieldError meta={field.state.meta} />
                  </div>
                )}
              </form.Field>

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
                    <Label htmlFor="register-email">Email address</Label>
                    <Input
                      id="register-email"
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
                  onChange: ({ value }) => {
                    if (value.length < 8) return "Use at least 8 characters";
                    if (value.length > 128) return "Password must be 128 characters or fewer";
                    return undefined;
                  },
                }}
              >
                {(field) => (
                  <div className="space-y-2">
                    <Label htmlFor="register-password">Password</Label>
                    <div className="relative">
                      <Input
                        id="register-password"
                        name="new-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        enterKeyHint="done"
                        placeholder="At least 8 characters"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        required
                        minLength={8}
                        maxLength={128}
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
                    <p className="text-xs text-muted-foreground">
                      Use at least 8 characters. Password managers and pasting are supported.
                    </p>
                  </div>
                )}
              </form.Field>
            </CardContent>

            <CardFooter className="flex flex-col gap-3">
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                Create account
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Already have an account?{" "}
                <Link
                  href="/login"
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                >
                  Sign in
                </Link>
              </p>
            </CardFooter>
          </form>
        )}
      </form.Subscribe>
    </Card>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <RegisterFormContent />
    </Suspense>
  );
}
