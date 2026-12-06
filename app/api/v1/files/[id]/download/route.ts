import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { getFileDownload } from "@/modules/files/file.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "files:download", ctx.workspaceIdStr);
    const { id } = await context.params;
    const providerFileId = decodeURIComponent(id);
    const { searchParams } = new URL(request.url);
    const connectionId = searchParams.get("connectionId")?.trim();
    const mode = searchParams.get("mode");

    if (!connectionId) {
      throw new ValidationError("connectionId query parameter is required");
    }

    const { access, metadata } = await getFileDownload({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId,
      providerFileId,
      inline: false,
    });

    if (access.mode === "presigned_url" && access.url) {
      if (mode === "json") {
        return apiOk({
          mode: "presigned_url",
          url: access.url,
          expiresAt: access.expiresAt?.toISOString(),
          name: metadata.name,
          mimeType: metadata.mimeType,
        });
      }
      return NextResponse.redirect(access.url);
    }

    if (access.mode === "stream" && access.streamResult) {
      const webStream = Readable.toWeb(access.streamResult.stream) as ReadableStream;
      const safeFileName = access.streamResult.name.replace(/["\r\n]/g, "_");
      return new NextResponse(webStream, {
        status: 200,
        headers: {
          "Content-Type": access.streamResult.mimeType || "application/octet-stream",
          "Content-Disposition": `attachment; filename="${safeFileName}"`,
          ...(access.streamResult.size !== undefined
            ? { "Content-Length": String(access.streamResult.size) }
            : {}),
          "Cache-Control": "private, no-store",
        },
      });
    }

    throw new ValidationError("Unable to obtain download stream");
  } catch (error) {
    return handleApiError(error);
  }
}
