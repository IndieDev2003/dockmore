import { type NextRequest, NextResponse } from "next/server";
import { prefersMarkdown } from "@/lib/agent/markdown";
import { isPrivatePath } from "@/lib/seo/metadata";

const DISCOVERY_LINK_HEADER = [
  '</llms.txt>; rel="describedby"; type="text/markdown"',
  '</openapi.json>; rel="service-desc"; type="application/json"',
  '</.well-known/api-catalog>; rel="api-catalog"',
].join(", ");

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (request.method !== "GET" && request.method !== "HEAD") {
    return NextResponse.next();
  }

  if (isPrivatePath(pathname)) {
    return NextResponse.next();
  }

  // Never intercept Next.js RSC client navigation payloads.
  if (request.headers.get("rsc") === "1" || request.headers.has("next-router-state-tree")) {
    return NextResponse.next();
  }

  if (prefersMarkdown(request.headers.get("accept"))) {
    const rewriteUrl = new URL("/api/v1/markdown", request.url);
    rewriteUrl.searchParams.set("path", pathname);
    const response = NextResponse.rewrite(rewriteUrl);
    response.headers.set("Vary", "Accept");
    return response;
  }

  const response = NextResponse.next();
  response.headers.set("Vary", "Accept");
  if (pathname === "/") {
    response.headers.set("Link", DISCOVERY_LINK_HEADER);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|api/|\\.well-known/|favicon\\.ico|icon\\.svg|icon-192\\.png|icon-512\\.png|apple-touch-icon\\.png|logo\\.svg|opengraph-image|twitter-image|openapi\\.json|llms\\.txt|llms-full\\.txt|robots\\.txt|sitemap\\.xml|manifest\\.webmanifest|blogs/rss\\.xml).*)",
  ],
};
