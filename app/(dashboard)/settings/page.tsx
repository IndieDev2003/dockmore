import type { Metadata } from "next";
import { Suspense } from "react";
import { SettingsView, type UserPreferences } from "@/components/settings/settings-view";
import { Skeleton } from "@/components/ui/skeleton";
import { getEnabledAuthOAuthProviders } from "@/lib/auth/oauth-config";
import { requirePageTenantContext } from "@/lib/authorization/tenant";
import { toClientJson } from "@/lib/serialization";
import { getUserPreferences } from "@/modules/preferences/preferences.service";

export const metadata: Metadata = {
  title: "Settings",
};

async function SettingsContent() {
  const ctx = await requirePageTenantContext();
  const [preferences, oauthProviders] = await Promise.all([
    getUserPreferences(ctx.user.id),
    Promise.resolve(getEnabledAuthOAuthProviders()),
  ]);
  return (
    <SettingsView
      initialPreferences={toClientJson<UserPreferences>(preferences)}
      initialOAuthProviders={oauthProviders}
    />
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl rounded-xl" />}>
      <SettingsContent />
    </Suspense>
  );
}
