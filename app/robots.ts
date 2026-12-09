import type { MetadataRoute } from "next";
import { getBaseUrl, PRIVATE_ROUTE_PREFIXES } from "@/lib/seo/metadata";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getBaseUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: PRIVATE_ROUTE_PREFIXES.map((prefix) => `${prefix}/`),
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
