import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPublishedBlogPosts } from "@/modules/blogs/blog.service";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return buildPageMetadata({
    title: `Tag: #${slug}`,
    description: `DockMore blog posts tagged with ${slug}.`,
    path: `/blogs/tag/${slug}`,
  });
}

async function TagPostsSection({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await listPublishedBlogPosts({ tagSlug: slug });

  return (
    <div className="space-y-8">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Blog", path: "/blogs" },
          { name: `#${slug}`, path: `/blogs/tag/${slug}` },
        ]}
      />
      <header className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">#{slug}</h1>
        <p className="text-muted-foreground">Published articles tagged with #{slug}.</p>
      </header>

      {data.posts.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">No posts with this tag</CardTitle>
            <CardDescription>
              <Link href="/blogs" className="text-foreground underline underline-offset-4">
                Back to all blog posts
              </Link>
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {data.posts.map((post) => (
            <Card key={post.id}>
              <CardHeader>
                <CardTitle className="text-lg">
                  <Link href={`/blogs/${post.slug}`} className="hover:underline underline-offset-4">
                    {post.title}
                  </Link>
                </CardTitle>
                <CardDescription>{post.excerpt}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function BlogTagPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
        <TagPostsSection params={params} />
      </Suspense>
    </div>
  );
}
