import type { Metadata } from "next";
import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PROVIDER_PAGES } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Storage Integrations",
  description:
    "Connect Cloudflare R2, Amazon S3, Custom S3-Compatible endpoints, and Google Drive to DockMore with least-privilege permissions and encrypted credentials.",
  path: "/integrations",
});

export default function IntegrationsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Integrations", path: "/integrations" },
        ]}
      />

      <header className="max-w-3xl space-y-3">
        <Badge variant="secondary">BYOS Integrations</Badge>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Connect your existing cloud storage accounts
        </h1>
        <p className="text-muted-foreground">
          Each integration guide explains supported operations, setup steps, required permissions,
          known limitations, and provider pricing implications.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        {PROVIDER_PAGES.map((provider) => (
          <Card key={provider.slug}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-lg">{provider.name}</CardTitle>
                <Badge variant="outline">{provider.badge}</Badge>
              </div>
              <CardDescription>{provider.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              <ul className="space-y-1.5 list-disc pl-5">
                {provider.supports.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <Button
                variant="outline"
                size="sm"
                render={<Link href={`/integrations/${provider.slug}`} />}
              >
                View {provider.name} Guide
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
