import { describe, expect, it } from "vitest";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { AuthenticationError, AuthorizationError, ProviderError } from "@/lib/errors";
import { logger } from "@/lib/logger";

describe("Errors, Logger Redaction, and API Handler", () => {
  it("redacts sensitive credential keys recursively in structured logs", () => {
    const redacted = logger.redact({
      userId: "u1",
      accessKeyId: "AKIA_SECRET",
      secretAccessKey: "SUPER_SECRET",
      nested: {
        refresh_token: "tok-refresh",
        safeField: "visible",
      },
    }) as Record<string, unknown>;

    expect(redacted.userId).toBe("u1");
    expect(redacted.accessKeyId).toBe("[REDACTED]");
    expect(redacted.secretAccessKey).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).refresh_token).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).safeField).toBe("visible");
  });

  it("normalizes success, auth, validation, and unexpected error responses", async () => {
    const okRes = apiOk({ hello: "world" }, 201);
    expect(okRes.status).toBe(201);
    expect(await okRes.json()).toEqual({ ok: true, data: { hello: "world" } });

    const authRes = handleApiError(new AuthenticationError());
    expect(authRes.status).toBe(401);
    expect((await authRes.json()).error.code).toBe("UNAUTHENTICATED");

    const forbidRes = handleApiError(new AuthorizationError());
    expect(forbidRes.status).toBe(403);

    const providerRes = handleApiError(new ProviderError("Upstream timeout", { statusCode: 504 }));
    expect(providerRes.status).toBe(504);

    let zodErr: unknown;
    try {
      z.object({ name: z.string().min(3) }).parse({ name: "a" });
    } catch (e) {
      zodErr = e;
    }
    const valRes = handleApiError(zodErr);
    expect(valRes.status).toBe(400);
    expect((await valRes.json()).error.category).toBe("validation");

    // Never expose raw stack traces or secret internals for unknown errors
    const unknownRes = handleApiError(new Error("raw DB password leak"));
    expect(unknownRes.status).toBe(500);
    const unknownBody = await unknownRes.json();
    expect(unknownBody.error.message).not.toContain("password");
  });
});
