import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PROVIDER_PAGES } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export function generateStaticParams() {
  return PROVIDER_PAGES.map((p) => ({ provider: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ provider: string }>;
}): Promise<Metadata> {
  const { provider: slug } = await params;
  const provider = PROVIDER_PAGES.find((p) => p.slug === slug);
  if (!provider) {
    return buildPageMetadata({
      title: "Integration Not Found",
      description: "Requested storage integration page was not found.",
      path: `/integrations/${slug}`,
      noIndex: true,
    });
  }

  return buildPageMetadata({
    title: `${provider.name} Integration`,
    description: provider.description,
    path: `/integrations/${provider.slug}`,
  });
}

export default async function ProviderIntegrationDetailPage({
  params,
}: {
  params: Promise<{ provider: string }>;
}) {
  const { provider: slug } = await params;
  const provider = PROVIDER_PAGES.find((p) => p.slug === slug);
  if (!provider) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Integrations", path: "/integrations" },
          { name: provider.name, path: `/integrations/${provider.slug}` },
        ]}
      />

      <header className="max-w-3xl space-y-3">
        <Badge variant="secondary">{provider.badge}</Badge>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{provider.headline}</h1>
        <p className="text-muted-foreground">{provider.description}</p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Button render={<Link href="/connections" />}>Connect {provider.name}</Button>
          <Button variant="outline" render={<Link href="/pricing" />}>
            View Plan Limits
          </Button>
        </div>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">What This Integration Supports</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <ul className="list-disc space-y-1.5 pl-5">
              {provider.supports.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">How to Connect</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <ol className="list-decimal space-y-1.5 pl-5">
              {provider.connectionSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Available Operations</h2>
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Operation</TableHead>
                <TableHead>Supported</TableHead>
                <TableHead>Implementation Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {provider.operations.map((op) => (
                <TableRow key={op.operation}>
                  <TableCell className="font-medium">{op.operation}</TableCell>
                  <TableCell>
                    <Badge variant={op.supported === "Yes" ? "secondary" : "outline"}>
                      {op.supported}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{op.notes}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Required Permissions</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <ul className="list-disc space-y-1.5 pl-5">
              {provider.requiredPermissions.map((perm) => (
                <li key={perm}>{perm}</li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Known Limitations</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <ul className="list-disc space-y-1.5 pl-5">
              {provider.limitations.map((lim) => (
                <li key={lim}>{lim}</li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pricing Implications</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <ul className="list-disc space-y-1.5 pl-5">
              {provider.pricingImplications.map((pi) => (
                <li key={pi}>{pi}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
