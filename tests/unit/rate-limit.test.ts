import { afterEach, describe, expect, it } from "vitest";
import { checkRateLimit, resetMemoryRateLimits } from "@/lib/security/rate-limit";

describe("Rate Limiter", () => {
  afterEach(() => {
    resetMemoryRateLimits();
  });

  it("permits requests within the limit and blocks requests above the limit", async () => {
    const config = { limit: 3, windowSeconds: 60 };

    const r1 = await checkRateLimit("ws-1:connections", config);
    const r2 = await checkRateLimit("ws-1:connections", config);
    const r3 = await checkRateLimit("ws-1:connections", config);
    const r4 = await checkRateLimit("ws-1:connections", config);

    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(2);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(true);
    expect(r3.remaining).toBe(0);
    expect(r4.allowed).toBe(false);
    expect(r4.remaining).toBe(0);
  });

  it("isolates rate limit counters across distinct tenants", async () => {
    const config = { limit: 1, windowSeconds: 60 };
    expect((await checkRateLimit("ws-a:search", config)).allowed).toBe(true);
    expect((await checkRateLimit("ws-a:search", config)).allowed).toBe(false);
    expect((await checkRateLimit("ws-b:search", config)).allowed).toBe(true);
  });
});
