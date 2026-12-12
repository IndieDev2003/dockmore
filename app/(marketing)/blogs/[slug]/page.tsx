import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { extractTableOfContents } from "@/lib/security/sanitize";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildArticleJsonLd } from "@/lib/seo/structured-data";
import { formatDate } from "@/lib/utils/format";
import { getPublishedBlogPostBySlug } from "@/modules/blogs/blog.service";
import Image from "next/image";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPublishedBlogPostBySlug(slug).catch(() => null);
  if (!data) {
    return buildPageMetadata({
      title: "Article Not Found",
      description: "Requested blog post was not found.",
      path: `/blogs/${slug}`,
      noIndex: true,
    });
  }

  const { post } = data;
  return buildPageMetadata({
    title: post.seo.title || post.title,
    description: post.seo.description || post.excerpt || post.title,
    path: `/blogs/${post.slug}`,
    keywords: post.seo.keywords,
    ogTitle: post.seo.ogTitle || post.seo.title || post.title,
    ogDescription: post.seo.ogDescription || post.seo.description || post.excerpt,
    ogImage: post.seo.ogImage || post.featuredImage,
    canonicalUrl: post.seo.canonicalUrl,
    noIndex: post.seo.noIndex,
    type: "article",
    publishedTime: post.publishedAt,
    modifiedTime: post.updatedAt,
  });
}

async function BlogPostDetailContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getPublishedBlogPostBySlug(slug);
  if (!data) {
    notFound();
  }

  const { post, related } = data;
  const toc = extractTableOfContents(post.contentHtml);

  return (
    <article className="space-y-8">
      <JsonLd
        data={buildArticleJsonLd({
          title: post.title,
          description: post.seo.description || post.excerpt || post.title,
          path: `/blogs/${post.slug}`,
          publishedAt: post.publishedAt ?? post.createdAt,
          updatedAt: post.updatedAt,
          authorName: post.authorName,
          image: post.featuredImage,
        })}
      />

      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Blog", path: "/blogs" },
          { name: post.title, path: `/blogs/${post.slug}` },
        ]}
      />

      <header className="space-y-4 border-b pb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {post.categories.map((c) => (
            <Link key={c.id} href={`/blogs/category/${c.slug}`}>
              <Badge variant="secondary">{c.name}</Badge>
            </Link>
          ))}
          <span>{post.readingTimeMinutes} min read</span>
          {post.publishedAt && <span>Published {formatDate(post.publishedAt)}</span>}
        </div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{post.title}</h1>
        {post.excerpt && <p className="text-base text-muted-foreground">{post.excerpt}</p>}
        <p className="text-xs text-muted-foreground">By {post.authorName}</p>
      </header>

      {post.featuredImage && (
        <figure className="overflow-hidden rounded-xl border">
          <Image src={post.featuredImage} alt={post.title} className="h-auto w-full object-cover" />
        </figure>
      )}

      {toc.length >= 2 && (
        <nav
          aria-label="Table of contents"
          className="rounded-lg border bg-muted/20 p-4 text-sm space-y-2"
        >
          <p className="font-semibold text-foreground">On this page</p>
          <ul className="space-y-1 text-muted-foreground">
            {toc.map((item) => (
              <li key={item.id} className={item.level === 3 ? "pl-4" : undefined}>
                <a href={`#${item.id}`} className="hover:text-foreground hover:underline">
                  {item.text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div
        className="space-y-4 text-sm leading-relaxed text-foreground [&_h2]:pt-5 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:pt-3 [&_h3]:text-lg [&_h3]:font-semibold [&_p]:text-muted-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-muted-foreground [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:text-muted-foreground [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_blockquote]:italic [&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:bg-muted/40 [&_pre]:p-4 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:p-2 [&_th]:text-left [&_td]:border [&_td]:p-2 [&_a]:text-primary [&_a]:underline"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: Sanitized server-side via sanitizeRichHtml
        dangerouslySetInnerHTML={{ __html: post.contentHtml }}
      />

      {post.tags.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t pt-6">
          {post.tags.map((tag) => (
            <Link
              key={tag}
              href={`/blogs/tag/${encodeURIComponent(tag.toLowerCase().replace(/\s+/g, "-"))}`}
            >
              <Badge variant="outline">#{tag}</Badge>
            </Link>
          ))}
        </div>
      )}

      {related.length > 0 && (
        <section className="space-y-4 border-t pt-8">
          <h2 className="text-xl font-semibold">Related Articles</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((rel) => (
              <Card key={rel.id}>
                <CardHeader>
                  <CardTitle className="text-base">
                    <Link
                      href={`/blogs/${rel.slug}`}
                      className="hover:underline underline-offset-4"
                    >
                      {rel.title}
                    </Link>
                  </CardTitle>
                  <CardDescription className="line-clamp-2">{rel.excerpt}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

export default function BlogPostDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <BlogPostDetailContent params={params} />
      </Suspense>
    </div>
  );
}
