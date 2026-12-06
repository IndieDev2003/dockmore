import dns from "node:dns/promises";
import net from "node:net";
import { ValidationError } from "@/lib/errors";

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map((part) => Number.parseInt(part, 10));
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function inCidr4(ip: string, network: string, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(network) & mask);
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const high = Number.parseInt(hexParts[0], 16);
      const low = Number.parseInt(hexParts[1], 16);
      if (!Number.isNaN(high) && !Number.isNaN(low)) {
        const ipv4 = `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
        return isPrivateOrReservedIp(ipv4);
      }
    }
  }

  if (net.isIPv4(ip)) {
    return (
      inCidr4(ip, "0.0.0.0", 8) || // Unspecified / "this network"
      inCidr4(ip, "10.0.0.0", 8) || // RFC1918 private
      inCidr4(ip, "100.64.0.0", 10) || // CGNAT
      inCidr4(ip, "127.0.0.0", 8) || // Loopback
      inCidr4(ip, "169.254.0.0", 16) || // Link-local & cloud metadata (169.254.169.254)
      inCidr4(ip, "172.16.0.0", 12) || // RFC1918 private
      inCidr4(ip, "192.0.0.0", 24) || // IETF protocol assignments
      inCidr4(ip, "192.0.2.0", 24) || // TEST-NET-1
      inCidr4(ip, "192.168.0.0", 16) || // RFC1918 private
      inCidr4(ip, "198.18.0.0", 15) || // Benchmark testing
      inCidr4(ip, "198.51.100.0", 24) || // TEST-NET-2
      inCidr4(ip, "203.0.113.0", 24) || // TEST-NET-3
      inCidr4(ip, "224.0.0.0", 4) || // Multicast
      inCidr4(ip, "240.0.0.0", 4) // Reserved / broadcast
    );
  }

  if (net.isIPv6(ip)) {
    const normalized = ip.split("%")[0];
    if (normalized === "::" || normalized === "::1") {
      return true;
    }
    // Unique local addresses fc00::/7 (fc.. or fd..)
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) {
      return true;
    }
    // Link-local fe80::/10 (fe80..febf)
    if (/^fe[89ab]/i.test(normalized)) {
      return true;
    }
    // Multicast ff00::/8
    if (normalized.startsWith("ff")) {
      return true;
    }
    return false;
  }

  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "instance-data",
]);

export interface EndpointValidationOptions {
  allowPrivateEndpoints?: boolean;
  requireHttps?: boolean;
  resolveDns?: boolean;
}

export async function validateExternalS3Endpoint(
  endpointUrl: string,
  options?: EndpointValidationOptions,
): Promise<{ url: URL; resolvedAddresses: string[] }> {
  const allowPrivate =
    options?.allowPrivateEndpoints ?? process.env.ALLOW_PRIVATE_S3_ENDPOINTS === "true";
  const requireHttps = options?.requireHttps ?? process.env.NODE_ENV === "production";
  const resolveDns = options?.resolveDns ?? true;

  let parsed: URL;
  try {
    parsed = new URL(endpointUrl.trim());
  } catch {
    throw new ValidationError("Endpoint must be a valid URL", { field: "endpoint" });
  }

  if (parsed.username || parsed.password) {
    throw new ValidationError("Endpoint URL must not contain embedded credentials", {
      field: "endpoint",
    });
  }

  if (requireHttps && parsed.protocol !== "https:") {
    throw new ValidationError("Endpoint URL must use HTTPS in production", {
      field: "endpoint",
    });
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new ValidationError("Endpoint URL protocol must be HTTP or HTTPS", {
      field: "endpoint",
    });
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname) {
    throw new ValidationError("Endpoint URL is missing a valid hostname", {
      field: "endpoint",
    });
  }

  if (!allowPrivate) {
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".internal") ||
      hostname.endsWith(".local")
    ) {
      throw new ValidationError("Private, loopback, and metadata hostnames are not permitted", {
        field: "endpoint",
      });
    }

    if (net.isIP(hostname) !== 0) {
      if (isPrivateOrReservedIp(hostname)) {
        throw new ValidationError(
          "Private, loopback, and link-local IP addresses are not permitted",
          {
            field: "endpoint",
          },
        );
      }
      return { url: parsed, resolvedAddresses: [hostname] };
    }

    if (resolveDns) {
      let records: Array<{ address: string; family: number }>;
      try {
        records = await dns.lookup(hostname, { all: true, verbatim: true });
      } catch {
        throw new ValidationError("Unable to resolve endpoint hostname", {
          field: "endpoint",
        });
      }

      if (records.length === 0) {
        throw new ValidationError("Endpoint hostname did not resolve to any IP address", {
          field: "endpoint",
        });
      }

      for (const record of records) {
        if (isPrivateOrReservedIp(record.address)) {
          throw new ValidationError(
            "Endpoint hostname resolves to a restricted private or metadata IP address",
            { field: "endpoint" },
          );
        }
      }

      return {
        url: parsed,
        resolvedAddresses: records.map((r) => r.address),
      };
    }
  }

  return { url: parsed, resolvedAddresses: [] };
}
