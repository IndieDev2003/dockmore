import type { Metadata } from "next";
import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PROVIDER_PAGES } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Supported Storage Providers",
  description:
    "Overview of currently supported BYOS cloud storage providers (Cloudflare R2, Amazon S3, Custom S3, Google Drive) and planned future integrations.",
  path: "/providers",
});

const PLANNED_PROVIDERS = [
  { name: "Backblaze B2", note: "Planned future integration" },
  { name: "Wasabi", note: "Planned future integration" },
  { name: "DigitalOcean Spaces", note: "Planned future integration" },
  { name: "Dropbox", note: "Planned future integration" },
  { name: "Microsoft OneDrive", note: "Planned future integration" },
  { name: "Box", note: "Planned future integration" },
];

export default function ProvidersPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Providers", path: "/providers" },
        ]}
      />

      <header className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Supported Storage Providers
        </h1>
        <p className="text-muted-foreground">
          Connect your existing storage accounts today, and review upcoming providers on our
          roadmap.
        </p>
      </header>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Available Now</h2>
        <div className="grid gap-5 md:grid-cols-2">
          {PROVIDER_PAGES.map((p) => (
            <Card key={p.slug}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">{p.name}</CardTitle>
                  <Badge variant="secondary">Available</Badge>
                </div>
                <CardDescription>{p.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link href={`/integrations/${p.slug}`} />}
                >
                  Integration Details
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Planned Providers</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PLANNED_PROVIDERS.map((p) => (
            <Card key={p.name}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm">{p.name}</CardTitle>
                  <Badge variant="outline">Planned</Badge>
                </div>
                <CardDescription className="text-xs">{p.note}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
