import { CheckCircle2, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FEATURE_PAGES } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export function generateStaticParams() {
  return FEATURE_PAGES.map((f) => ({ slug: f.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const feature = FEATURE_PAGES.find((f) => f.slug === slug);
  if (!feature) {
    return buildPageMetadata({
      title: "Feature Not Found",
      description: "Requested DockMore feature page was not found.",
      path: `/features/${slug}`,
      noIndex: true,
    });
  }

  return buildPageMetadata({
    title: feature.title,
    description: feature.description,
    path: `/features/${feature.slug}`,
  });
}

export default async function FeatureDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const feature = FEATURE_PAGES.find((f) => f.slug === slug);
  if (!feature) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Features", path: "/features" },
          { name: feature.title, path: `/features/${feature.slug}` },
        ]}
      />

      <header className="max-w-3xl space-y-3">
        <Badge variant="secondary">{feature.badge}</Badge>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{feature.headline}</h1>
        <p className="text-base leading-relaxed text-muted-foreground">{feature.summary}</p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Button render={<Link href="/register" />}>Start Free Workspace</Button>
          <Button variant="outline" render={<Link href="/pricing" />}>
            Compare Plan Allowances
          </Button>
        </div>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Supported Capabilities</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm text-muted-foreground">
            {feature.capabilities.map((cap) => (
              <p key={cap} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                <span>{cap}</span>
              </p>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Known Limitations &amp; Scope</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm text-muted-foreground">
            {feature.limitations.map((lim) => (
              <p key={lim} className="flex items-start gap-2">
                <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span>{lim}</span>
              </p>
            ))}
          </CardContent>
        </Card>
      </div>

      <section className="space-y-3 border-t pt-8">
        <h2 className="text-lg font-semibold">Related Pages</h2>
        <div className="flex flex-wrap gap-2">
          {feature.relatedLinks.map((link) => (
            <Button key={link.href} variant="outline" size="sm" render={<Link href={link.href} />}>
              {link.label}
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}
