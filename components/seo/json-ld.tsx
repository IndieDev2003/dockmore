export function JsonLd({ data }: { data: Record<string, unknown> }) {
  // Escape '<' to prevent closing script tag injection
  const serialized = JSON.stringify(data).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: Safe JSON-LD serialization with '<' escaped
      dangerouslySetInnerHTML={{ __html: serialized }}
    />
  );
}
