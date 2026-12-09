import type { Metadata } from "next";
import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { COMPARISON_PAGES } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Workflow Comparisons",
  description:
    "Objective, transparent comparisons of DockMore BYOS workflows, Cloudflare R2 vs Amazon S3 management, multi-account scoping, and background transfers.",
  path: "/compare",
});

export default function CompareIndexPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Compare", path: "/compare" },
        ]}
      />

      <header className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Storage Workflow Comparisons
        </h1>
        <p className="text-muted-foreground">
          Factual architectural comparisons designed to help you pick the right storage and transfer
          workflow — with zero fabricated benchmarks.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        {COMPARISON_PAGES.map((comp) => (
          <Card key={comp.slug}>
            <CardHeader>
              <CardTitle className="text-lg">{comp.title}</CardTitle>
              <CardDescription>{comp.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" size="sm" render={<Link href={`/compare/${comp.slug}`} />}>
                Read Comparison
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
