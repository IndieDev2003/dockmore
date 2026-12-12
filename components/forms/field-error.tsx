"use client";

export function extractFieldError(errors: unknown[]): string | null {
  for (const err of errors) {
    if (typeof err === "string" && err.trim().length > 0) {
      return err;
    }
    if (
      typeof err === "object" &&
      err !== null &&
      "message" in err &&
      typeof (err as { message?: unknown }).message === "string"
    ) {
      const msg = (err as { message: string }).message.trim();
      if (msg.length > 0) {
        return msg;
      }
    }
  }
  return null;
}

export function FormFieldError({
  meta,
}: {
  meta: {
    isTouched: boolean;
    errors: unknown[];
  };
}) {
  if (!meta.isTouched || meta.errors.length === 0) {
    return null;
  }
  const message = extractFieldError(meta.errors);
  if (!message) {
    return null;
  }
  return (
    <p role="alert" className="text-xs text-destructive">
      {message}
    </p>
  );
}
