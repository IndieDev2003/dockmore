"use client";

import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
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
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const redirectTo = `${window.location.origin}/reset-password`;
      await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo,
      });
      setSubmitted(true);
      toast.success("If an account matches that email, a reset link has been sent.");
    } catch {
      toast.error("Unable to process password reset right now.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Reset your password</CardTitle>
        <CardDescription>
          Enter your account email and we will send password reset instructions.
        </CardDescription>
      </CardHeader>
      {submitted ? (
        <CardContent className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border bg-muted/50 p-3 text-sm">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <p className="text-muted-foreground">
              If an account exists for <strong className="text-foreground">{email}</strong>, a
              password reset link has been generated.
            </p>
          </div>
          <Button variant="outline" className="w-full" render={<Link href="/login" />}>
            <ArrowLeft className="size-4" />
            Back to sign in
          </Button>
        </CardContent>
      ) : (
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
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
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={submitting}
              />
            </div>
          </CardContent>
          <CardFooter className="flex flex-col gap-3">
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              Send reset link
            </Button>
            <Button variant="ghost" size="sm" className="w-full" render={<Link href="/login" />}>
              <ArrowLeft className="size-4" />
              Back to sign in
            </Button>
          </CardFooter>
        </form>
      )}
    </Card>
  );
}
