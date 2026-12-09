import { ImageResponse } from "next/og";

export const SOCIAL_IMAGE_SIZE = {
  width: 1200,
  height: 630,
};

const PROVIDERS = ["Cloudflare R2", "Amazon S3", "Custom S3", "Google Drive"];

export function renderSocialCardImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px",
        backgroundColor: "#0f172a",
        backgroundImage:
          "radial-gradient(circle at 85% 15%, rgba(96, 165, 250, 0.22), transparent 48%)",
        color: "#f8fafc",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
        <div
          style={{
            width: "60px",
            height: "60px",
            borderRadius: "14px",
            backgroundColor: "#171717",
            border: "1px solid rgba(255,255,255,0.16)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
            <title>DockMore</title>
            <path
              d="M12 28h23.5a7.5 7.5 0 0 0 1.1-14.9A10 10 0 0 0 17.2 11.5 8.3 8.3 0 0 0 12 28Z"
              fill="#ffffff"
            />
            <line
              x1="24"
              y1="28"
              x2="24"
              y2="35"
              stroke="#60a5fa"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <line
              x1="11"
              y1="37"
              x2="37"
              y2="37"
              stroke="#60a5fa"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle cx="11" cy="37" r="3" fill="#60a5fa" />
            <circle cx="24" cy="37" r="3" fill="#ffffff" />
            <circle cx="37" cy="37" r="3" fill="#60a5fa" />
          </svg>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: "30px", fontWeight: 700, letterSpacing: "-0.02em" }}>
            DockMore
          </span>
          <span style={{ fontSize: "16px", color: "#93c5fd" }}>
            Bring Your Own Storage (BYOS) SaaS
          </span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "16px", maxWidth: "960px" }}>
        <div
          style={{
            fontSize: "52px",
            fontWeight: 700,
            lineHeight: 1.12,
            letterSpacing: "-0.03em",
          }}
        >
          One platform. Multiple cloud providers. Your storage. Your control.
        </div>
        <div style={{ fontSize: "22px", color: "#cbd5e1", lineHeight: 1.4 }}>
          Browse, search, organize, and transfer files across your own buckets and drives with
          AES-256-GCM envelope encryption.
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        {PROVIDERS.map((name) => (
          <div
            key={name}
            style={{
              padding: "10px 18px",
              borderRadius: "9999px",
              backgroundColor: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              fontSize: "17px",
              color: "#e2e8f0",
            }}
          >
            {name}
          </div>
        ))}
      </div>
    </div>,
    SOCIAL_IMAGE_SIZE,
  );
}
