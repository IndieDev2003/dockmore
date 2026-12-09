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

  const images =
    input.ogImage && /^https?:\/\//i.test(input.ogImage)
      ? [{ url: input.ogImage }]
      : input.ogImage?.startsWith("/")
        ? [{ url: buildCanonicalUrl(input.ogImage) }]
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
