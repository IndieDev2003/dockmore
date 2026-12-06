import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-14 sm:px-6 text-sm leading-relaxed text-muted-foreground">
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Privacy Policy</h1>
      <p>
        DockMore is a Bring Your Own Storage (BYOS) management platform. You retain full ownership
        of your external cloud storage accounts and all files stored inside them.
      </p>
      <h2 className="text-lg font-semibold text-foreground">Data We Process</h2>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Account identity and workspace membership (managed via Better Auth).</li>
        <li>
          Encrypted cloud storage credentials and OAuth tokens (AES-256-GCM envelope encrypted).
        </li>
        <li>
          Cached file metadata (file names, MIME types, sizes, folder references, timestamps).
        </li>
        <li>Operational transfer records, usage metering counters, and subscription metadata.</li>
      </ul>
      <h2 className="text-lg font-semibold text-foreground">Data We Do Not Store</h2>
      <p>
        DockMore does not sell storage capacity, does not host copies of your files, and does not
        index full-text contents of private files by default.
      </p>
      <h2 className="text-lg font-semibold text-foreground">
        Disconnection &amp; Account Deletion
      </h2>
      <p>
        Disconnecting a storage provider or deleting your DockMore account removes DockMore
        credentials and metadata caches without deleting files inside your external cloud providers.
      </p>
    </div>
  );
}
