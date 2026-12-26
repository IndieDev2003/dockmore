import { NextResponse } from "next/server";

function notFoundJson() {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "API endpoint not found.",
        category: "not_found",
        resolution: "Inspect /openapi.json or /docs for available DockMore API v1 endpoints.",
      },
    },
    { status: 404 },
  );
}

export function GET() {
  return notFoundJson();
}

export function POST() {
  return notFoundJson();
}

export function PUT() {
  return notFoundJson();
}

export function PATCH() {
  return notFoundJson();
}

export function DELETE() {
  return notFoundJson();
}

export function HEAD() {
  return new NextResponse(null, {
    status: 404,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
