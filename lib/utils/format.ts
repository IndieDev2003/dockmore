export function formatBytes(bytes?: number | null): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) {
    return "—";
  }
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value >= 100 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export function formatRelativeDate(dateInput?: string | Date | null): string {
  if (!dateInput) return "—";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "—";

  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.round(diffMs / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDate(dateInput?: string | Date | null): string {
  if (!dateInput) return "—";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDateTime(dateInput?: string | Date | null): string {
  if (!dateInput) return "—";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getProviderLabel(provider: string, preset?: string): string {
  if (provider === "s3") {
    if (preset === "cloudflare_r2") return "Cloudflare R2";
    if (preset === "aws_s3") return "Amazon S3";
    if (preset === "backblaze_b2") return "Backblaze B2";
    if (preset === "wasabi") return "Wasabi";
    if (preset === "digitalocean_spaces") return "DigitalOcean Spaces";
    return "S3-Compatible";
  }
  if (provider === "cloudflare_r2") return "Cloudflare R2";
  if (provider === "google_drive") return "Google Drive";
  if (provider === "dropbox") return "Dropbox";
  if (provider === "onedrive") return "Microsoft OneDrive";
  if (provider === "box") return "Box";
  return provider;
}

export function getPreviewKind(
  mimeType?: string,
  fileName?: string,
): "image" | "pdf" | "text" | "audio" | "video" | "unsupported" {
  const mime = (mimeType ?? "").toLowerCase();
  const ext = (fileName ?? "").split(".").pop()?.toLowerCase() ?? "";

  if (
    mime.startsWith("image/") ||
    ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"].includes(ext)
  ) {
    return "image";
  }
  if (mime === "application/pdf" || ext === "pdf") {
    return "pdf";
  }
  if (mime.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a", "flac"].includes(ext)) {
    return "audio";
  }
  if (mime.startsWith("video/") || ["mp4", "webm", "mov", "mkv"].includes(ext)) {
    return "video";
  }
  if (
    mime.startsWith("text/") ||
    [
      "application/json",
      "application/xml",
      "application/javascript",
      "application/typescript",
      "application/x-yaml",
    ].includes(mime) ||
    [
      "txt",
      "md",
      "json",
      "csv",
      "ts",
      "tsx",
      "js",
      "jsx",
      "css",
      "html",
      "yml",
      "yaml",
      "xml",
      "log",
      "env",
    ].includes(ext)
  ) {
    return "text";
  }
  return "unsupported";
}
