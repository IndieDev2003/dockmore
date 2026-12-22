import { CheckCircle2, MailCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Verify Email",
};

interface VerifyEmailPageProps {
  searchParams: Promise<{
    status?: string | string[];
  }>;
}

async function VerifyEmailContent({ searchParams }: VerifyEmailPageProps) {
  const params = await searchParams;
  const status = Array.isArray(params.status) ? params.status[0] : params.status;
  const isVerified = status === "verified";

  return (
    <Card className="[--card-spacing:--spacing(6)] shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          {isVerified ? (
            <CheckCircle2 className="size-5 text-emerald-500" />
          ) : (
            <MailCheck className="size-5" />
          )}
          {isVerified ? "Email verified" : "Verify your email address"}
        </CardTitle>
        <CardDescription>
          {isVerified
            ? "Your email address is verified and your DockMore workspace is ready."
            : "Check your inbox for a verification link if email verification is enabled for your deployment."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button className="w-full" render={<Link href="/dashboard" />}>
          Continue to Dashboard
        </Button>
        <Button variant="ghost" className="w-full" render={<Link href="/login" />}>
          Back to Sign in
        </Button>
      </CardContent>
    </Card>
  );
}

export default function VerifyEmailPage({ searchParams }: VerifyEmailPageProps) {
  return (
    <Suspense fallback={<Skeleton className="h-48 w-full rounded-xl" />}>
      <VerifyEmailContent searchParams={searchParams} />
    </Suspense>
  );
}
