import type { Metadata } from "next";
import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Solutions & Use Cases",
  description:
    "How developers, media teams, and multi-cloud operators use DockMore to browse buckets, unify search, and transfer files across providers.",
  path: "/solutions",
});

const SOLUTIONS = [
  {
    title: "Multi-Cloud Asset Operations",
    description:
      "Operate Amazon S3 archives alongside Cloudflare R2 distribution buckets without juggling separate IAM console logins.",
    href: "/features/multi-cloud-management",
  },
  {
    title: "Verified Cloud-to-Cloud Migrations",
    description:
      "Move files between Google Drive, Amazon S3, and Cloudflare R2 using BullMQ workers that verify destination metadata before deleting sources.",
    href: "/features/cloud-file-transfer",
  },
  {
    title: "Centralized Metadata Discovery",
    description:
      "Index file names, sizes, MIME types, and timestamps across all connected accounts so teams can find assets fast.",
    href: "/features/unified-file-search",
  },
  {
    title: "Cost-Transparent BYOS Workflows",
    description:
      "Eliminate storage capacity markups by paying your cloud storage providers directly while paying DockMore only for platform tooling.",
    href: "/pricing",
  },
];

export default function SolutionsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Solutions", path: "/solutions" },
        ]}
      />

      <header className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Solutions Built Around Your Own Storage
        </h1>
        <p className="text-muted-foreground">
          Practical workflows for teams and individuals managing files across object storage and
          cloud drives.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        {SOLUTIONS.map((s) => (
          <Card key={s.title}>
            <CardHeader>
              <CardTitle className="text-lg">{s.title}</CardTitle>
              <CardDescription className="leading-relaxed">{s.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" size="sm" render={<Link href={s.href} />}>
                Explore workflow
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
