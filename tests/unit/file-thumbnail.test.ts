import { describe, expect, it } from "vitest";
import {
  canRenderImageThumbnail,
  getFileExtensionLabel,
  getFileThumbnailApiUrl,
  isAllowedProviderThumbnailUrl,
  MAX_THUMBNAIL_BYTES,
} from "@/lib/utils/thumbnail";

describe("file thumbnail helpers", () => {
  describe("canRenderImageThumbnail", () => {
    it("returns false for folders even if thumbnailUrl is present", () => {
      expect(
        canRenderImageThumbnail({
          isFolder: true,
          name: "photos",
          mimeType: "inode/directory",
          thumbnailUrl: "https://lh3.googleusercontent.com/abc",
        }),
      ).toBe(false);
    });

    it("returns true for images within the size cap", () => {
      expect(
        canRenderImageThumbnail({
          isFolder: false,
          name: "Screenshot 2026-12-01.png",
          mimeType: "image/png",
          size: 1024 * 1024,
        }),
      ).toBe(true);

      expect(
        canRenderImageThumbnail({
          isFolder: false,
          name: "photo.jpg",
          size: MAX_THUMBNAIL_BYTES,
        }),
      ).toBe(true);
    });

    it("returns false for oversized images without a provider thumbnailUrl", () => {
      expect(
        canRenderImageThumbnail({
          isFolder: false,
          name: "huge-raw.png",
          mimeType: "image/png",
          size: MAX_THUMBNAIL_BYTES + 1,
        }),
      ).toBe(false);
    });

    it("returns true when a provider thumbnailUrl is available for non-image files", () => {
      expect(
        canRenderImageThumbnail({
          isFolder: false,
          name: "quarterly-report.pdf",
          mimeType: "application/pdf",
          size: 50 * 1024 * 1024,
          thumbnailUrl: "https://lh3.googleusercontent.com/thumb-123",
        }),
      ).toBe(true);
    });

    it("returns false for non-image files without a provider thumbnailUrl", () => {
      expect(
        canRenderImageThumbnail({
          isFolder: false,
          name: "connection-test.txt",
          mimeType: "text/plain",
          size: 42,
        }),
      ).toBe(false);
    });
  });

  describe("getFileThumbnailApiUrl", () => {
    it("encodes slashes, spaces, and connectionId safely", () => {
      expect(getFileThumbnailApiUrl("conn 1", "cases/2026/Screenshot 01.png")).toBe(
        "/api/v1/files/cases%2F2026%2FScreenshot%2001.png/thumbnail?connectionId=conn%201",
      );
    });

    it("appends version tag when provided", () => {
      expect(getFileThumbnailApiUrl("conn1", "photo.jpg", "etag-abc")).toBe(
        "/api/v1/files/photo.jpg/thumbnail?connectionId=conn1&v=etag-abc",
      );
    });

    it("omits version tag when blank", () => {
      expect(getFileThumbnailApiUrl("conn1", "photo.jpg", "   ")).toBe(
        "/api/v1/files/photo.jpg/thumbnail?connectionId=conn1",
      );
    });
  });

  describe("getFileExtensionLabel", () => {
    it("returns uppercase extensions truncated to 5 chars", () => {
      expect(getFileExtensionLabel("report.pdf")).toBe("PDF");
      expect(getFileExtensionLabel("archive.tar.gz")).toBe("GZ");
      expect(getFileExtensionLabel("index.markdown")).toBe("MARKD");
    });

    it("falls back to MIME subtype hints", () => {
      expect(getFileExtensionLabel("Untitled", "application/vnd.google-apps.document")).toBe("DOC");
      expect(getFileExtensionLabel("Budget", "application/vnd.google-apps.spreadsheet")).toBe(
        "SHEET",
      );
      expect(getFileExtensionLabel("Deck", "application/vnd.google-apps.presentation")).toBe(
        "SLIDE",
      );
      expect(getFileExtensionLabel("Scan", "application/pdf")).toBe("PDF");
      expect(getFileExtensionLabel("Photo", "image/jpeg")).toBe("JPG");
    });

    it("returns FILE when neither extension nor useful MIME is present", () => {
      expect(getFileExtensionLabel("README")).toBe("FILE");
      expect(getFileExtensionLabel("blob", "application/octet-stream")).toBe("FILE");
    });
  });

  describe("isAllowedProviderThumbnailUrl", () => {
    it("allows trusted Google HTTPS thumbnail hosts", () => {
      expect(
        isAllowedProviderThumbnailUrl("https://lh3.googleusercontent.com/drive-storage/abc=s220"),
      ).toBe(true);
      expect(isAllowedProviderThumbnailUrl("https://lh12.googleusercontent.com/x")).toBe(true);
      expect(isAllowedProviderThumbnailUrl("https://drive.google.com/thumbnail?id=123")).toBe(true);
      expect(isAllowedProviderThumbnailUrl("https://docs.google.com/feeds/vt?gd=true")).toBe(true);
    });

    it("rejects HTTP, credentials, private IPs, localhost, and arbitrary hosts", () => {
      expect(isAllowedProviderThumbnailUrl("http://lh3.googleusercontent.com/abc")).toBe(false);
      expect(isAllowedProviderThumbnailUrl("https://user:pass@lh3.googleusercontent.com/abc")).toBe(
        false,
      );
      expect(isAllowedProviderThumbnailUrl("https://169.254.169.254/latest/meta-data/")).toBe(
        false,
      );
      expect(isAllowedProviderThumbnailUrl("https://localhost/secret")).toBe(false);
      expect(isAllowedProviderThumbnailUrl("https://evil.example.com/pixel.png")).toBe(false);
      expect(isAllowedProviderThumbnailUrl("https://lh3.googleusercontent.com.evil.com/x")).toBe(
        false,
      );
      expect(isAllowedProviderThumbnailUrl("not-a-url")).toBe(false);
    });
  });
});
