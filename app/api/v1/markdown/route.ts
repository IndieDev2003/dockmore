import { NextResponse } from "next/server";
import { renderMarkdownForPath } from "@/lib/agent/markdown";
import { getBaseUrl } from "@/lib/seo/metadata";

function handleMarkdown(request: Request, isHead: boolean): NextResponse {
  const url = new URL(request.url);
  const path = url.searchParams.get("path") ?? "/";
  const baseUrl = getBaseUrl() || url.origin;
  const result = renderMarkdownForPath(path, baseUrl);

  return new NextResponse(isHead ? null : result.markdown, {
    status: result.status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      Vary: "Accept",
      "Cache-Control": result.status === 200 ? "public, max-age=300" : "no-store",
    },
  });
}

export function GET(request: Request) {
  return handleMarkdown(request, false);
}

export function HEAD(request: Request) {
  return handleMarkdown(request, true);
}
