import { describe, expect, it } from "vitest";
import { isPrivateOrReservedIp, validateExternalS3Endpoint } from "@/lib/security/ssrf";

describe("SSRF Protection", () => {
  it("flags private, loopback, link-local, metadata, and IPv4-mapped IPv6 addresses", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.12.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("fc00::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:169.254.169.254")).toBe(true);
  });

  it("permits public IPv4 and IPv6 addresses", () => {
    expect(isPrivateOrReservedIp("1.1.1.1")).toBe(false);
    expect(isPrivateOrReservedIp("52.216.10.20")).toBe(false);
    expect(isPrivateOrReservedIp("2606:4700:4700::1111")).toBe(false);
  });

  it("blocks localhost, cloud metadata hostnames, and embedded credentials", async () => {
    await expect(
      validateExternalS3Endpoint("https://localhost:9000", { resolveDns: false }),
    ).rejects.toThrow(/not permitted/i);

    await expect(
      validateExternalS3Endpoint("https://metadata.google.internal/computeMetadata/v1/", {
        resolveDns: false,
      }),
    ).rejects.toThrow(/not permitted/i);

    await expect(
      validateExternalS3Endpoint("https://169.254.169.254/latest/meta-data", {
        resolveDns: false,
      }),
    ).rejects.toThrow(/not permitted/i);

    await expect(
      validateExternalS3Endpoint("https://user:pass@s3.amazonaws.com", { resolveDns: false }),
    ).rejects.toThrow(/embedded credentials/i);
  });

  it("enforces HTTPS when requireHttps is true", async () => {
    await expect(
      validateExternalS3Endpoint("http://s3.us-east-1.amazonaws.com", {
        requireHttps: true,
        resolveDns: false,
      }),
    ).rejects.toThrow(/HTTPS/i);
  });

  it("allows valid external HTTPS endpoints and explicit private opt-in", async () => {
    const ext = await validateExternalS3Endpoint("https://s3.us-east-1.amazonaws.com", {
      requireHttps: true,
      resolveDns: false,
    });
    expect(ext.url.hostname).toBe("s3.us-east-1.amazonaws.com");

    const minio = await validateExternalS3Endpoint("http://127.0.0.1:9000", {
      allowPrivateEndpoints: true,
      requireHttps: false,
      resolveDns: false,
    });
    expect(minio.url.hostname).toBe("127.0.0.1");
  });
});
