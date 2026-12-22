import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPublicHelpArticles } from "@/modules/help/help.service";

export const metadata: Metadata = buildPageMetadata({
  title: "Knowledge Base Articles",
  description: "Search all DockMore help and troubleshooting guides.",
  path: "/help/articles",
});

async function HelpArticlesList({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string }>;
}) {
  const sp = await searchParams;
  const articles = await listPublicHelpArticles({
    search: sp.q,
    category: sp.category,
  });

  return (
    <div className="space-y-6">
      <search>
        <form action="/help/articles" method="GET" className="flex flex-wrap gap-2">
          <Label htmlFor="kb-search" className="sr-only">
            Search knowledge base
          </Label>
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="kb-search"
              name="q"
              type="search"
              defaultValue={sp.q ?? ""}
              placeholder="Search articles..."
              className="pl-9"
            />
          </div>
          <Button type="submit">Filter</Button>
          {(sp.q || sp.category) && (
            <Button variant="ghost" render={<Link href="/help/articles" />}>
              Clear
            </Button>
          )}
        </form>
      </search>

      {articles.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">No matching articles found</CardTitle>
            <CardDescription>
              Try a different keyword or open a support ticket inside your workspace.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-4">
          {articles.map((article) => (
            <Card key={article.slug}>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">{article.category}</Badge>
                </div>
                <CardTitle className="text-lg">
                  <Link
                    href={`/help/articles/${article.slug}`}
                    className="hover:underline underline-offset-4"
                  >
                    {article.title}
                  </Link>
                </CardTitle>
                <CardDescription>{article.excerpt}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function HelpArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string }>;
}) {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Help Center", path: "/help" },
          { name: "Articles", path: "/help/articles" },
        ]}
      />

      <header className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Knowledge Base</h1>
        <p className="text-muted-foreground">
          Browse and search DockMore setup, security, and transfer guides.
        </p>
      </header>

      <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
        <HelpArticlesList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
