import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { formatDate } from "@/lib/utils/format";
import { listPublishedBlogPosts } from "@/modules/blogs/blog.service";

export const metadata: Metadata = buildPageMetadata({
  title: "DockMore Blog",
  description:
    "Guides, engineering notes, and tutorials on Bring Your Own Storage (BYOS), Cloudflare R2, Amazon S3, Google Drive, and cloud transfer workflows.",
  path: "/blogs",
});

async function BlogListSection({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(Number.parseInt(sp.page ?? "1", 10) || 1, 1);
  const data = await listPublishedBlogPosts({ page, pageSize: 12 });
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <div className="space-y-8">
      {(data.categories.length > 0 || data.tags.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {data.categories.map((cat) => (
            <Button
              key={cat.id}
              variant="outline"
              size="xs"
              render={<Link href={`/blogs/category/${cat.slug}`} />}
            >
              {cat.name}
            </Button>
          ))}
          {data.tags.slice(0, 8).map((tag) => (
            <Button
              key={tag.id}
              variant="ghost"
              size="xs"
              render={<Link href={`/blogs/tag/${tag.slug}`} />}
            >
              #{tag.name}
            </Button>
          ))}
        </div>
      )}

      {data.posts.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">No published articles yet</CardTitle>
            <CardDescription>
              Check back soon for BYOS guides, or explore our{" "}
              <Link href="/integrations" className="text-foreground underline underline-offset-4">
                Storage Integration Guides
              </Link>{" "}
              and{" "}
              <Link href="/help" className="text-foreground underline underline-offset-4">
                Help Center
              </Link>
              .
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {data.posts.map((post) => (
            <Card key={post.id} className="flex flex-col">
              <CardHeader className="flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {post.categories[0] && (
                    <Badge variant="secondary">{post.categories[0].name}</Badge>
                  )}
                  <span>{post.readingTimeMinutes} min read</span>
                </div>
                <CardTitle className="text-lg">
                  <Link href={`/blogs/${post.slug}`} className="hover:underline underline-offset-4">
                    {post.title}
                  </Link>
                </CardTitle>
                <CardDescription className="line-clamp-3">{post.excerpt}</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between border-t pt-4 text-xs text-muted-foreground">
                <span>{post.authorName}</span>
                <span>{post.publishedAt ? formatDate(post.publishedAt) : ""}</span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav aria-label="Blog pagination" className="flex items-center justify-center gap-2">
          {page > 1 && (
            <Button variant="outline" size="sm" render={<Link href={`/blogs?page=${page - 1}`} />}>
              Previous
            </Button>
          )}
          <span className="text-xs text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          {page < totalPages && (
            <Button variant="outline" size="sm" render={<Link href={`/blogs?page=${page + 1}`} />}>
              Next
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}

export default function BlogsIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Blog", path: "/blogs" },
        ]}
      />

      <header className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">DockMore Blog</h1>
        <p className="text-muted-foreground">
          Practical guides on Bring Your Own Storage (BYOS), multi-cloud workflows, security, and
          cross-provider transfers.
        </p>
      </header>

      <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
        <BlogListSection searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
