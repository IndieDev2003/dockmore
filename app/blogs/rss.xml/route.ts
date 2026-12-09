import { NextResponse } from "next/server";
import { SITE_CONFIG } from "@/config/site";
import { buildCanonicalUrl } from "@/lib/seo/metadata";
import { listPublishedBlogPosts } from "@/modules/blogs/blog.service";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const { posts } = await listPublishedBlogPosts({ page: 1, pageSize: 50 });
  const blogHomeUrl = buildCanonicalUrl("/blogs");
  const rssSelfUrl = buildCanonicalUrl("/blogs/rss.xml");

  const itemsXml = posts
    .map((post) => {
      const link = buildCanonicalUrl(`/blogs/${post.slug}`);
      const pubDate = new Date(post.publishedAt ?? post.createdAt).toUTCString();
      const description = post.seo.description || post.excerpt || post.title;

      return [
        "    <item>",
        `      <title>${escapeXml(post.title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
        `      <description>${escapeXml(description)}</description>`,
        `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const rssXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(`${SITE_CONFIG.brandName} Blog`)}</title>`,
    `    <link>${escapeXml(blogHomeUrl)}</link>`,
    `    <atom:link href="${escapeXml(rssSelfUrl)}" rel="self" type="application/rss+xml" />`,
    `    <description>${escapeXml(SITE_CONFIG.defaultDescription)}</description>`,
    "    <language>en-us</language>",
    itemsXml,
    "  </channel>",
    "</rss>",
  ]
    .filter(Boolean)
    .join("\n");

  return new NextResponse(rssXml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=600",
    },
  });
}
