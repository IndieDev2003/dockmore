import { BookOpen, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPublicHelpArticles } from "@/modules/help/help.service";

export const metadata: Metadata = buildPageMetadata({
  title: "Help Center",
  description:
    "Browse DockMore knowledge base guides for connecting Cloudflare R2, Amazon S3, Google Drive, transfers, and billing.",
  path: "/help",
});

async function HelpHomeContent() {
  await connection();
  const articles = await listPublicHelpArticles();
  const categories = Array.from(new Set(articles.map((a) => a.category)));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <Button
            key={cat}
            variant="outline"
            size="sm"
            render={<Link href={`/help/articles?category=${encodeURIComponent(cat)}`} />}
          >
            {cat}
          </Button>
        ))}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {articles.map((article) => (
          <Card key={article.slug}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <Badge variant="secondary">{article.category}</Badge>
              </div>
              <CardTitle className="text-base">
                <Link
                  href={`/help/articles/${article.slug}`}
                  className="hover:underline underline-offset-4"
                >
                  {article.title}
                </Link>
              </CardTitle>
              <CardDescription>{article.excerpt}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="outline"
                size="xs"
                render={<Link href={`/help/articles/${article.slug}`} />}
              >
                <BookOpen className="size-3.5" />
                Read Guide
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function HelpCenterPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Help Center", path: "/help" },
        ]}
      />

      <header className="max-w-2xl space-y-4">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">DockMore Help Center</h1>
        <p className="text-muted-foreground">
          Guides for connecting storage providers, understanding permissions, running transfers, and
          managing your subscription.
        </p>
        <search>
          <form action="/help/articles" method="GET" className="flex gap-2">
            <Label htmlFor="help-search" className="sr-only">
              Search help articles
            </Label>
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="help-search"
                name="q"
                type="search"
                placeholder="Search help guides (e.g. R2, CORS, Google Drive, move)..."
                className="pl-9"
              />
            </div>
            <Button type="submit">Search</Button>
          </form>
        </search>
      </header>

      <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
        <HelpHomeContent />
      </Suspense>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/20 p-6">
        <div>
          <h2 className="text-base font-semibold">Need direct assistance?</h2>
          <p className="text-sm text-muted-foreground">
            Open a workspace support ticket or contact our team.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" render={<Link href="/help/articles" />}>
            All Articles
          </Button>
          <Button render={<Link href="/support" />}>Support Options</Button>
        </div>
      </div>
    </div>
  );
}
