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
    await enforceApiRateLimit(request, "files:preview", ctx.workspaceIdStr);
    const { id } = await context.params;
    const providerFileId = decodeURIComponent(id);
    const { searchParams } = new URL(request.url);
    const connectionId = searchParams.get("connectionId")?.trim();
    const raw = searchParams.get("raw") === "1";

    if (!connectionId) {
      throw new ValidationError("connectionId query parameter is required");
    }

    const { access, metadata } = await getFileDownload({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId,
      providerFileId,
      inline: true,
    });

    if (access.mode === "presigned_url" && access.url) {
      if (raw) {
        return NextResponse.redirect(access.url);
      }
      return apiOk({
        mode: "presigned_url",
        url: access.url,
        expiresAt: access.expiresAt?.toISOString(),
        name: metadata.name,
        mimeType: metadata.mimeType,
        size: metadata.size,
      });
    }

    if (access.mode === "stream" && access.streamResult) {
      if (!raw) {
        return apiOk({
          mode: "stream",
          url: `/api/v1/files/${encodeURIComponent(providerFileId)}/preview?connectionId=${encodeURIComponent(connectionId)}&raw=1`,
          name: metadata.name,
          mimeType: access.streamResult.mimeType || metadata.mimeType,
          size: metadata.size,
        });
      }

      const webStream = Readable.toWeb(access.streamResult.stream) as ReadableStream;
      const safeFileName = access.streamResult.name.replace(/["\r\n]/g, "_");
      return new NextResponse(webStream, {
        status: 200,
        headers: {
          "Content-Type": access.streamResult.mimeType || "application/octet-stream",
          "Content-Disposition": `inline; filename="${safeFileName}"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    }

    throw new ValidationError("Preview unavailable for this file");
  } catch (error) {
    return handleApiError(error);
  }
}
