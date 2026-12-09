import { renderSocialCardImage, SOCIAL_IMAGE_SIZE } from "@/components/seo/social-card-image";

export const alt =
  "DockMore — Bring Your Own Storage (BYOS) Cloud Management for Cloudflare R2, Amazon S3, and Google Drive";
export const size = SOCIAL_IMAGE_SIZE;
export const contentType = "image/png";

export default function OpenGraphImage() {
  return renderSocialCardImage();
}
