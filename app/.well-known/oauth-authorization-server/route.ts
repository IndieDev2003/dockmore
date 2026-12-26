import { NextResponse } from "next/server";
import { buildOAuthAuthorizationServerMetadata } from "@/lib/agent/openapi";
import { getBaseUrl } from "@/lib/seo/metadata";

const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "public, max-age=300",
  "Access-Control-Allow-Origin": "*",
};

export function GET(request: Request) {
  const baseUrl = getBaseUrl() || new URL(request.url).origin;
  return new NextResponse(JSON.stringify(buildOAuthAuthorizationServerMetadata(baseUrl), null, 2), {
    status: 200,
    headers: HEADERS,
  });
}

export function HEAD() {
  return new NextResponse(null, { status: 200, headers: HEADERS });
}
