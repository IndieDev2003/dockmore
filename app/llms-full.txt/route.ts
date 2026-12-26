import { NextResponse } from "next/server";
import { buildLlmsFullTxt } from "@/lib/agent/markdown";
import { getBaseUrl } from "@/lib/seo/metadata";

const HEADERS = {
  "Content-Type": "text/markdown; charset=utf-8",
  Vary: "Accept",
  "Cache-Control": "public, max-age=300",
  "Access-Control-Allow-Origin": "*",
};

export function GET(request: Request) {
  const baseUrl = getBaseUrl() || new URL(request.url).origin;
  return new NextResponse(buildLlmsFullTxt(baseUrl), { status: 200, headers: HEADERS });
}

export function HEAD() {
  return new NextResponse(null, { status: 200, headers: HEADERS });
}
