import { describe, expect, it } from "vitest";
import {
  estimateReadingTimeMinutes,
  extractTableOfContents,
  injectHeadingIds,
  sanitizeRichHtml,
} from "@/lib/security/sanitize";

describe("Rich HTML Sanitization and TOC Extraction", () => {
  it("strips script tags, inline event handlers, iframes, and javascript URLs", () => {
    const dirty = `
      <h2>Safe Heading</h2>
      <p onclick="alert(1)">Hello <strong>World</strong></p>
      <script>alert('xss')</script>
      <img src="https://example.com/pic.png" onerror="fetch('evil')" alt="pic" />
      <iframe src="https://evil.example/embed"></iframe>
      <a href="javascript:alert('xss')">Bad Link</a>
      <a href="https://dockmore.example/docs">External Link</a>
    `;

    const clean = sanitizeRichHtml(dirty);

    expect(clean).toContain("<h2>Safe Heading</h2>");
    expect(clean).toContain("<strong>World</strong>");
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("javascript:");
    expect(clean).toContain('href="https://dockmore.example/docs"');
    expect(clean).toContain('rel="noopener noreferrer"');
  });

  it("injects unique heading IDs and extracts TOC entries", () => {
    const html = "<h2>Getting Started</h2><p>Intro</p><h3>Step One</h3><h2>Getting Started</h2>";
    const withIds = injectHeadingIds(html);
    const toc = extractTableOfContents(withIds);

    expect(toc).toEqual([
      { id: "getting-started", text: "Getting Started", level: 2 },
      { id: "step-one", text: "Step One", level: 3 },
      { id: "getting-started-2", text: "Getting Started", level: 2 },
    ]);
  });

  it("estimates reading time with a 1-minute floor", () => {
    expect(estimateReadingTimeMinutes("<p>Short note</p>")).toBe(1);
    const longText = Array.from({ length: 450 }, () => "storage").join(" ");
    expect(estimateReadingTimeMinutes(`<p>${longText}</p>`)).toBe(3);
  });
});
