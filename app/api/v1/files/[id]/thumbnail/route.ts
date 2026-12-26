import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { getFileThumbnail } from "@/modules/files/file.service";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "files:thumbnail", ctx.workspaceIdStr, {
      limit: 240,
      windowSeconds: 60,
    });
    const { id } = await context.params;
    const providerFileId = decodeURIComponent(id);
    const { searchParams } = new URL(request.url);
    const connectionId = searchParams.get("connectionId")?.trim();

    if (!connectionId) {
      throw new ValidationError("connectionId query parameter is required");
    }

    const result = await getFileThumbnail({
      workspaceId: ctx.workspaceId,
      connectionId,
      providerFileId,
    });

    if (!result.available) {
      return new NextResponse(null, {
        status: 204,
        headers: {
          "Cache-Control": "private, max-age=60",
        },
      });
    }

    if (result.mode === "presigned_url") {
      return NextResponse.redirect(result.url, {
        status: 307,
        headers: {
          "Cache-Control": "private, max-age=300",
        },
      });
    }

    if (result.mode === "proxy_response") {
      return new NextResponse(result.body, {
        status: 200,
        headers: {
          "Content-Type": result.mimeType,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "Cache-Control": "private, max-age=300, stale-while-revalidate=600",
        },
      });
    }

    const webStream = Readable.toWeb(result.streamResult.stream) as ReadableStream;
    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "Content-Type": result.mimeType,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, max-age=300, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
