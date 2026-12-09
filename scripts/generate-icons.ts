import fs from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import React from "react";

async function renderIconPng(size: number): Promise<Buffer> {
  const element = React.createElement(
    "div",
    {
      style: {
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#171717",
        borderRadius: Math.round(size * 0.22),
      },
    },
    React.createElement(
      "svg",
      {
        width: Math.round(size * 0.72),
        height: Math.round(size * 0.72),
        viewBox: "0 0 48 48",
        fill: "none",
      },
      React.createElement("path", {
        d: "M12 28h23.5a7.5 7.5 0 0 0 1.1-14.9A10 10 0 0 0 17.2 11.5 8.3 8.3 0 0 0 12 28Z",
        fill: "#ffffff",
      }),
      React.createElement("line", {
        x1: 24,
        y1: 28,
        x2: 24,
        y2: 35,
        stroke: "#60a5fa",
        strokeWidth: 3,
        strokeLinecap: "round",
      }),
      React.createElement("line", {
        x1: 11,
        y1: 37,
        x2: 37,
        y2: 37,
        stroke: "#60a5fa",
        strokeWidth: 3,
        strokeLinecap: "round",
      }),
      React.createElement("circle", { cx: 11, cy: 37, r: 3.2, fill: "#60a5fa" }),
      React.createElement("circle", { cx: 24, cy: 37, r: 3.2, fill: "#ffffff" }),
      React.createElement("circle", { cx: 37, cy: 37, r: 3.2, fill: "#60a5fa" }),
    ),
  );

  const response = new ImageResponse(element, { width: size, height: size });
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

function buildIcoFromPngFrames(frames: { size: number; png: Buffer }[]): Buffer {
  const headerSize = 6;
  const entrySize = 16;
  const dirSize = headerSize + entrySize * frames.length;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type: 1 = ICO
  header.writeUInt16LE(frames.length, 4); // Image count

  const entries: Buffer[] = [];
  let offset = dirSize;

  for (const frame of frames) {
    const entry = Buffer.alloc(entrySize);
    const dim = frame.size >= 256 ? 0 : frame.size;
    entry.writeUInt8(dim, 0); // Width
    entry.writeUInt8(dim, 1); // Height
    entry.writeUInt8(0, 2); // Color palette
    entry.writeUInt8(0, 3); // Reserved
    entry.writeUInt16LE(1, 4); // Color planes
    entry.writeUInt16LE(32, 6); // Bits per pixel
    entry.writeUInt32LE(frame.png.length, 8); // Size in bytes
    entry.writeUInt32LE(offset, 12); // Offset
    entries.push(entry);
    offset += frame.png.length;
  }

  return Buffer.concat([header, ...entries, ...frames.map((f) => f.png)]);
}

async function main() {
  const root = process.cwd();
  const [png16, png32, png180, png192, png512] = await Promise.all([
    renderIconPng(16),
    renderIconPng(32),
    renderIconPng(180),
    renderIconPng(192),
    renderIconPng(512),
  ]);

  const icoBuffer = buildIcoFromPngFrames([
    { size: 16, png: png16 },
    { size: 32, png: png32 },
  ]);

  fs.writeFileSync(path.join(root, "app", "favicon.ico"), icoBuffer);
  fs.writeFileSync(path.join(root, "public", "apple-touch-icon.png"), png180);
  fs.writeFileSync(path.join(root, "public", "icon-192.png"), png192);
  fs.writeFileSync(path.join(root, "public", "icon-512.png"), png512);

  console.log("Generated app/favicon.ico and public PNG icons:", {
    faviconBytes: icoBuffer.length,
    appleTouchBytes: png180.length,
    icon192Bytes: png192.length,
    icon512Bytes: png512.length,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
