import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { RegisterForm } from "@/components/auth/register-form";
import { Skeleton } from "@/components/ui/skeleton";
import { getEnabledAuthOAuthProviders } from "@/lib/auth/oauth-config";
import { formatAuthOAuthError } from "@/lib/auth/oauth-providers";

export const metadata: Metadata = {
  title: "Create Account",
};

interface RegisterPageProps {
  searchParams: Promise<{
    error?: string | string[];
    error_description?: string | string[];
  }>;
}

async function RegisterContent({ searchParams }: RegisterPageProps) {
  // Ensure runtime OAuth provider env config is evaluated per request under cacheComponents.
  await connection();
  const params = await searchParams;
  const error = Array.isArray(params.error) ? params.error[0] : params.error;
  const errorDescription = Array.isArray(params.error_description)
    ? params.error_description[0]
    : params.error_description;

  const initialProviders = getEnabledAuthOAuthProviders();
  const initialOAuthError = formatAuthOAuthError(error, errorDescription);

  return <RegisterForm initialProviders={initialProviders} initialOAuthError={initialOAuthError} />;
}

export default function RegisterPage({ searchParams }: RegisterPageProps) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <RegisterContent searchParams={searchParams} />
    </Suspense>
  );
}
