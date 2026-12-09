import type { Metadata } from "next";
import { SITE_CONFIG } from "@/config/site";

export const PRIVATE_ROUTE_PREFIXES = [
  "/admin",
  "/dashboard",
  "/explorer",
  "/connections",
  "/transfers",
  "/search",
  "/favorites",
  "/recent",
  "/billing",
  "/usage",
  "/settings",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/api",
] as const;

export function isPrivatePath(pathname: string): boolean {
  const normalized = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return PRIVATE_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

export function getBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim() || SITE_CONFIG.appUrl;
  return raw.replace(/\/+$/, "");
}

export function buildCanonicalUrl(path: string): string {
  const base = getBaseUrl();
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return normalized === "/" ? base : `${base}${normalized}`;
}

export interface PageMetadataInput {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  ogTitle?: string | null;
  ogDescription?: string | null;
  ogImage?: string | null;
  canonicalUrl?: string | null;
  noIndex?: boolean;
  type?: "website" | "article";
  publishedTime?: string | null;
  modifiedTime?: string | null;
}

export function buildPageMetadata(input: PageMetadataInput): Metadata {
  const forceNoIndex = Boolean(input.noIndex) || isPrivatePath(input.path);
  const canonical =
    input.canonicalUrl && /^https?:\/\//i.test(input.canonicalUrl)
      ? input.canonicalUrl
      : buildCanonicalUrl(input.path);

  const ogTitle = input.ogTitle?.trim() || input.title;
  const ogDescription = input.ogDescription?.trim() || input.description;

  const effectiveOgImage = input.ogImage?.trim() || (forceNoIndex ? null : "/opengraph-image");
  const images =
    effectiveOgImage && /^https?:\/\//i.test(effectiveOgImage)
      ? [{ url: effectiveOgImage }]
      : effectiveOgImage?.startsWith("/")
        ? [{ url: buildCanonicalUrl(effectiveOgImage) }]
        : undefined;

  return {
    title: input.title,
    description: input.description,
    ...(input.keywords && input.keywords.length > 0 ? { keywords: input.keywords } : {}),
    alternates: forceNoIndex ? undefined : { canonical },
    robots: forceNoIndex ? { index: false, follow: false } : { index: true, follow: true },
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      url: canonical,
      siteName: SITE_CONFIG.brandName,
      locale: "en_US",
      type: input.type ?? "website",
      ...(images ? { images } : {}),
      ...(input.type === "article" && input.publishedTime
        ? { publishedTime: input.publishedTime }
        : {}),
      ...(input.type === "article" && input.modifiedTime
        ? { modifiedTime: input.modifiedTime }
        : {}),
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title: ogTitle,
      description: ogDescription,
      ...(images ? { images: images.map((i) => i.url) } : {}),
    },
  };
}
