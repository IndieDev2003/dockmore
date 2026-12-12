"use client";

import { useForm } from "@tanstack/react-form";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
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
import { authClient } from "@/lib/auth/auth-client";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      newPassword: "",
      confirmPassword: "",
    },
    onSubmit: async ({ value }) => {
      setError(null);
      if (!token) {
        setError("Reset token is missing or invalid. Please request a new reset link.");
        return;
      }
      if (value.newPassword !== value.confirmPassword) {
        setError("Passwords do not match.");
        return;
      }

      try {
        const result = await authClient.resetPassword({
          newPassword: value.newPassword,
          token,
        });

        if (result.error) {
          const message = result.error.message ?? "Unable to reset password.";
          setError(message);
          toast.error(message);
          return;
        }

        toast.success("Password updated! Please sign in with your new password.");
        router.push("/login");
      } catch {
        const message = "Unable to reset password right now.";
        setError(message);
        toast.error(message);
      }
    },
  });

  return (
    <Card className="[--card-spacing:--spacing(6)] shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Choose a new password</CardTitle>
        <CardDescription>Enter a strong new password for your DockMore account.</CardDescription>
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
              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {error}
                </div>
              )}

              <form.Field
                name="newPassword"
                validators={{
                  onChange: ({ value }) => {
                    if (value.length < 8) return "Password must be at least 8 characters";
                    if (value.length > 128) return "Password must be 128 characters or fewer";
                    return undefined;
                  },
                }}
              >
                {(field) => (
                  <div className="space-y-2">
                    <Label htmlFor="reset-password">New password</Label>
                    <div className="relative">
                      <Input
                        id="reset-password"
                        name="new-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        enterKeyHint="next"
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
                  </div>
                )}
              </form.Field>

              <form.Field
                name="confirmPassword"
                validators={{
                  onChangeListenTo: ["newPassword"],
                  onChange: ({ value, fieldApi }) => {
                    const pw = fieldApi.form.getFieldValue("newPassword");
                    if (value && value !== pw) {
                      return "Passwords do not match";
                    }
                    return undefined;
                  },
                }}
              >
                {(field) => (
                  <div className="space-y-2">
                    <Label htmlFor="reset-confirm-password">Confirm password</Label>
                    <Input
                      id="reset-confirm-password"
                      name="confirm-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      enterKeyHint="done"
                      placeholder="Re-enter password"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      required
                      minLength={8}
                      maxLength={128}
                      disabled={isSubmitting}
                    />
                    <FormFieldError meta={field.state.meta} />
                  </div>
                )}
              </form.Field>
            </CardContent>
            <CardFooter className="flex flex-col gap-3">
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                Update password
              </Button>
              <Button variant="ghost" size="sm" className="w-full" render={<Link href="/login" />}>
                Return to sign in
              </Button>
            </CardFooter>
          </form>
        )}
      </form.Subscribe>
    </Card>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <Card className="[--card-spacing:--spacing(6)] shadow-sm">
          <CardHeader>
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
