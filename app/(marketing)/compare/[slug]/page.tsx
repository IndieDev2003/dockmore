import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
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
import { COMPARISON_PAGES } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export function generateStaticParams() {
  return COMPARISON_PAGES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = COMPARISON_PAGES.find((c) => c.slug === slug);
  if (!page) {
    return buildPageMetadata({
      title: "Comparison Not Found",
      description: "Comparison page not found.",
      path: `/compare/${slug}`,
      noIndex: true,
    });
  }

  return buildPageMetadata({
    title: page.title,
    description: page.description,
    path: `/compare/${page.slug}`,
  });
}

export default async function ComparisonDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = COMPARISON_PAGES.find((c) => c.slug === slug);
  if (!page) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Compare", path: "/compare" },
          { name: page.title, path: `/compare/${page.slug}` },
        ]}
      />

      <header className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{page.headline}</h1>
        <p className="text-muted-foreground leading-relaxed">{page.summary}</p>
      </header>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Dimension</TableHead>
              <TableHead>{page.leftLabel}</TableHead>
              <TableHead>{page.rightLabel}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.rows.map((row) => (
              <TableRow key={row.dimension}>
                <TableCell className="font-medium">{row.dimension}</TableCell>
                <TableCell>{row.left}</TableCell>
                <TableCell className="text-muted-foreground">{row.right}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Key Takeaways</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <ul className="list-disc space-y-1.5 pl-5">
            {page.keyTakeaways.map((takeaway) => (
              <li key={takeaway}>{takeaway}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3 pt-3">
            <Button size="sm" render={<Link href="/register" />}>
              Try DockMore Free
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/compare" />}>
              All Comparisons
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
