"use client";

import { useForm } from "@tanstack/react-form";
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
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
import { authClient } from "@/lib/auth/auth-client";

export default function ForgotPasswordPage() {
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      email: "",
    },
    onSubmit: async ({ value }) => {
      const cleaned = value.email.trim();
      try {
        const redirectTo = `${window.location.origin}/reset-password`;
        await authClient.requestPasswordReset({
          email: cleaned,
          redirectTo,
        });
        setSubmittedEmail(cleaned);
        toast.success("If an account matches that email, a reset link has been sent.");
      } catch {
        toast.error("Unable to process password reset right now.");
      }
    },
  });

  return (
    <Card className="[--card-spacing:--spacing(6)] shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Reset your password</CardTitle>
        <CardDescription>
          Enter your account email and we will send password reset instructions.
        </CardDescription>
      </CardHeader>
      {submittedEmail ? (
        <CardContent className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border bg-muted/50 p-3 text-sm">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <p className="text-muted-foreground">
              If an account exists for <strong className="text-foreground">{submittedEmail}</strong>
              , a password reset link has been generated.
            </p>
          </div>
          <Button variant="outline" className="w-full" render={<Link href="/login" />}>
            <ArrowLeft className="size-4" />
            Back to sign in
          </Button>
        </CardContent>
      ) : (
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
                      <Label htmlFor="forgot-email">Email address</Label>
                      <Input
                        id="forgot-email"
                        name="email"
                        type="email"
                        autoComplete="username"
                        spellCheck={false}
                        enterKeyHint="done"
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
              </CardContent>
              <CardFooter className="flex flex-col gap-3">
                <Button type="submit" className="w-full" disabled={isSubmitting}>
                  {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                  Send reset link
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  render={<Link href="/login" />}
                >
                  <ArrowLeft className="size-4" />
                  Back to sign in
                </Button>
              </CardFooter>
            </form>
          )}
        </form.Subscribe>
      )}
    </Card>
  );
}
