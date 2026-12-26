import { getPreviewKind } from "@/lib/utils/format";

export const MAX_THUMBNAIL_BYTES = 15 * 1024 * 1024;

export interface ThumbnailFileDescriptor {
  connectionId: string;
  providerFileId: string;
  name: string;
  isFolder: boolean;
  mimeType?: string;
  size?: number;
  thumbnailUrl?: string;
  etag?: string;
  modifiedAt?: string;
  provider?: string;
}

export function canRenderImageThumbnail(
  file: Pick<ThumbnailFileDescriptor, "isFolder" | "mimeType" | "name" | "size" | "thumbnailUrl">,
): boolean {
  if (file.isFolder) return false;
  if (file.thumbnailUrl?.trim()) return true;
  if (getPreviewKind(file.mimeType, file.name) !== "image") return false;
  return file.size === undefined || file.size <= MAX_THUMBNAIL_BYTES;
}

export function getFileThumbnailApiUrl(
  connectionId: string,
  providerFileId: string,
  versionTag?: string,
): string {
  const base = `/api/v1/files/${encodeURIComponent(providerFileId)}/thumbnail?connectionId=${encodeURIComponent(connectionId)}`;
  if (!versionTag?.trim()) return base;
  return `${base}&v=${encodeURIComponent(versionTag.trim())}`;
}

export function getFileExtensionLabel(fileName: string, mimeType?: string): string {
  const mime = (mimeType ?? "").toLowerCase().trim();
  if (mime === "application/vnd.google-apps.document") return "DOC";
  if (mime === "application/vnd.google-apps.spreadsheet") return "SHEET";
  if (mime === "application/vnd.google-apps.presentation") return "SLIDE";
  if (mime === "application/pdf") return "PDF";

  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot > 0 && lastDot < trimmed.length - 1) {
    const ext = trimmed
      .slice(lastDot + 1)
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase();
    if (ext) return ext.slice(0, 5);
  }

  if (mime.includes("/")) {
    const subtype = mime.split("/")[1]?.split("+")[0]?.split(";")[0]?.trim() ?? "";
    if (subtype === "jpeg") return "JPG";
    if (subtype === "plain") return "TXT";
    if (subtype === "javascript") return "JS";
    if (subtype === "typescript") return "TS";
    const cleaned = subtype.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    if (cleaned && cleaned !== "OCTETSTREAM") return cleaned.slice(0, 5);
  }

  return "FILE";
}

export function isAllowedProviderThumbnailUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase();
  return (
    /^lh\d+\.googleusercontent\.com$/i.test(host) ||
    host === "drive.google.com" ||
    host === "docs.google.com"
  );
}
