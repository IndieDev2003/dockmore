import { describe, expect, it } from "vitest";
import { getProviderLabel } from "@/lib/utils/format";
import { PROVIDER_TYPES, S3_PRESETS } from "@/lib/validation/schemas";
import {
  createProviderAdapter,
  getDefaultCapabilities,
  getProviderCatalog,
} from "@/providers/registry";

describe("Storage provider catalog and presets", () => {
  it("registers all supported providers and S3 presets", () => {
    expect(PROVIDER_TYPES).toEqual(["s3", "google_drive", "dropbox", "onedrive", "box"]);
    expect(S3_PRESETS).toEqual([
      "aws_s3",
      "cloudflare_r2",
      "backblaze_b2",
      "wasabi",
      "digitalocean_spaces",
      "custom_s3",
    ]);

    const catalog = getProviderCatalog();
    const ids = catalog.map((entry) => entry.id);
    expect(ids).toEqual([
      "cloudflare_r2",
      "aws_s3",
      "backblaze_b2",
      "wasabi",
      "digitalocean_spaces",
      "custom_s3",
      "google_drive",
      "dropbox",
      "onedrive",
      "box",
    ]);
    expect(catalog.every((entry) => entry.status === "available")).toBe(true);
  });

  it("formats display labels accurately for all presets and providers", () => {
    expect(getProviderLabel("s3", "cloudflare_r2")).toBe("Cloudflare R2");
    expect(getProviderLabel("s3", "aws_s3")).toBe("Amazon S3");
    expect(getProviderLabel("s3", "backblaze_b2")).toBe("Backblaze B2");
    expect(getProviderLabel("s3", "wasabi")).toBe("Wasabi");
    expect(getProviderLabel("s3", "digitalocean_spaces")).toBe("DigitalOcean Spaces");
    expect(getProviderLabel("s3", "custom_s3")).toBe("S3-Compatible");
    expect(getProviderLabel("google_drive")).toBe("Google Drive");
    expect(getProviderLabel("dropbox")).toBe("Dropbox");
    expect(getProviderLabel("onedrive")).toBe("Microsoft OneDrive");
    expect(getProviderLabel("box")).toBe("Box");
  });

  it("creates S3 and OAuth adapters with truthful capabilities", () => {
    for (const preset of ["backblaze_b2", "wasabi", "digitalocean_spaces"] as const) {
      const adapter = createProviderAdapter({
        provider: "s3",
        credentials: { accessKeyId: "AKIA_TEST", secretAccessKey: "SECRET_TEST" },
        providerConfig: {
          endpoint: "https://s3.us-west-004.backblazeb2.com",
          region: "us-west-004",
          bucket: "test-bucket",
          preset,
        },
      });
      expect(adapter.provider).toBe("s3");
      expect(adapter.capabilities.supportsQuota).toBe(false);
    }

    for (const oauthProvider of ["dropbox", "onedrive", "box"] as const) {
      const caps = getDefaultCapabilities(oauthProvider);
      expect(caps.supportsQuota).toBe(true);
      expect(caps.supportsNativeCopy).toBe(true);

      const adapter = createProviderAdapter({
        provider: oauthProvider,
        credentials: { refreshToken: "refresh-token" },
        providerConfig: {},
      });
      expect(adapter.provider).toBe(oauthProvider);
    }
  });
});
