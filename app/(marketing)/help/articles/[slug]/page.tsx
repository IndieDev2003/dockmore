import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { HelpFeedbackButtons } from "@/components/support/help-feedback-buttons";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getPublicHelpArticleBySlug } from "@/modules/help/help.service";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPublicHelpArticleBySlug(slug).catch(() => null);
  if (!data) {
    return buildPageMetadata({
      title: "Help Article Not Found",
      description: "The requested help article could not be found.",
      path: `/help/articles/${slug}`,
      noIndex: true,
    });
  }

  return buildPageMetadata({
    title: data.article.title,
    description: data.article.excerpt || data.article.title,
    path: `/help/articles/${data.article.slug}`,
  });
}

async function HelpArticleContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getPublicHelpArticleBySlug(slug);
  if (!data) {
    notFound();
  }

  const { article, related } = data;

  return (
    <article className="space-y-8">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Help Center", path: "/help" },
          { name: "Articles", path: "/help/articles" },
          { name: article.title, path: `/help/articles/${article.slug}` },
        ]}
      />

      <header className="space-y-3 border-b pb-6">
        <Badge variant="secondary">{article.category}</Badge>
        <h1 className="text-3xl font-bold tracking-tight">{article.title}</h1>
        {article.excerpt && <p className="text-muted-foreground">{article.excerpt}</p>}
      </header>

      <div
        className="space-y-4 text-sm leading-relaxed text-foreground [&_h2]:pt-4 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:pt-3 [&_h3]:text-base [&_h3]:font-semibold [&_p]:text-muted-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-muted-foreground [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: Sanitized server-side via sanitizeRichHtml
        dangerouslySetInnerHTML={{ __html: article.contentHtml }}
      />

      <HelpFeedbackButtons slug={article.slug} />

      {related.length > 0 && (
        <section className="space-y-3 border-t pt-6">
          <h2 className="text-lg font-semibold">Related Articles</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {related.map((rel) => (
              <Card key={rel.slug}>
                <CardHeader className="py-4">
                  <CardTitle className="text-sm">
                    <Link
                      href={`/help/articles/${rel.slug}`}
                      className="hover:underline underline-offset-4"
                    >
                      {rel.title}
                    </Link>
                  </CardTitle>
                  <CardDescription className="text-xs">{rel.excerpt}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

export default function HelpArticleDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <HelpArticleContent params={params} />
      </Suspense>
    </div>
  );
}
