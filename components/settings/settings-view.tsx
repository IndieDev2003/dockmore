"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Shield,
  Sliders,
  Trash2,
  Unlink,
  User,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { OAuthProviderIcon } from "@/components/auth/oauth-provider-icon";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch } from "@/lib/api/client";
import {
  changePassword,
  deleteUser,
  linkSocial,
  listAccounts,
  revokeOtherSessions,
  unlinkAccount,
  updateUser,
  useSession,
} from "@/lib/auth/auth-client";
import {
  type AuthOAuthProviderId,
  formatAuthOAuthError,
  getAuthProviderLabel,
  type PublicAuthOAuthProvider,
} from "@/lib/auth/oauth-providers";

interface UserPreferences {
  defaultExplorerView: "grid" | "list";
  theme: "light" | "dark" | "system";
  itemsPerPage: number;
  autoSyncEnabled: boolean;
}

interface LinkedAccountItem {
  id: string;
  providerId: string;
  accountId: string;
  userId: string;
  scopes: string[];
  createdAt: Date | string;
  updatedAt: Date | string;
}

type SettingsTab = "profile" | "preferences" | "security";

function resolveSettingsTab(tabParam: string | null): SettingsTab {
  if (tabParam === "preferences" || tabParam === "security") {
    return tabParam;
  }
  return "profile";
}

function getInitials(name: string | undefined, email: string | undefined): string {
  const source = name?.trim() || email?.trim() || "U";
  return source
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function SettingsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { setTheme } = useTheme();
  const { data: sessionData } = useSession();

  const tabParam = searchParams.get("tab");
  const linkedParam = searchParams.get("linked");
  const errorParam = searchParams.get("error");
  const errorDescriptionParam = searchParams.get("error_description");

  const [activeTab, setActiveTab] = useState<SettingsTab>(() => resolveSettingsTab(tabParam));

  const [displayName, setDisplayName] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);

  const [setupPassword, setSetupPassword] = useState("");
  const [confirmSetupPassword, setConfirmSetupPassword] = useState("");
  const [settingPassword, setSettingPassword] = useState(false);

  const [linkingProvider, setLinkingProvider] = useState<AuthOAuthProviderId | null>(null);
  const [unlinkTarget, setUnlinkTarget] = useState<LinkedAccountItem | null>(null);
  const [unlinking, setUnlinking] = useState(false);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (tabParam) {
      setActiveTab(resolveSettingsTab(tabParam));
    }
  }, [tabParam]);

  useEffect(() => {
    if (!linkedParam && !errorParam) {
      return;
    }

    setActiveTab("security");

    if (linkedParam) {
      toast.success(`${getAuthProviderLabel(linkedParam)} account linked`);
      void queryClient.invalidateQueries({ queryKey: ["auth-linked-accounts"] });
    }

    if (errorParam) {
      const formatted =
        formatAuthOAuthError(errorParam, errorDescriptionParam) ??
        "Could not complete OAuth account action.";
      toast.error(formatted);
    }

    router.replace("/settings?tab=security");
  }, [linkedParam, errorParam, errorDescriptionParam, queryClient, router]);

  useEffect(() => {
    if (sessionData?.user?.name) {
      setDisplayName(sessionData.user.name);
    }
  }, [sessionData?.user?.name]);

  const prefsQuery = useQuery({
    queryKey: ["preferences"],
    queryFn: () => apiFetch<{ preferences: UserPreferences }>("/api/v1/preferences"),
  });

  const accountsQuery = useQuery({
    queryKey: ["auth-linked-accounts"],
    queryFn: async () => {
      const res = await listAccounts();
      if (res.error) {
        throw new Error(res.error.message ?? "Failed to load linked accounts");
      }
      return (res.data ?? []) as LinkedAccountItem[];
    },
  });

  const oauthProvidersQuery = useQuery({
    queryKey: ["auth-oauth-providers"],
    queryFn: () => apiFetch<{ providers: PublicAuthOAuthProvider[] }>("/api/v1/auth/providers"),
    staleTime: 5 * 60 * 1000,
  });

  const prefs = prefsQuery.data?.preferences;
  const accounts = accountsQuery.data ?? [];
  const enabledOAuthProviders = oauthProvidersQuery.data?.providers ?? [];

  const hasPassword = accounts.some((a) => a.providerId === "credential");
  const linkedProviderIds = new Set(accounts.map((a) => a.providerId));
  const canUnlink = accounts.length > 1;
  const availableToLink = enabledOAuthProviders.filter((p) => !linkedProviderIds.has(p.id));
  const userInitials = getInitials(sessionData?.user?.name, sessionData?.user?.email);

  const updatePrefsMutation = useMutation({
    mutationFn: (updates: Partial<UserPreferences>) =>
      apiFetch<{ preferences: UserPreferences }>("/api/v1/preferences", {
        method: "PATCH",
        body: JSON.stringify(updates),
      }),
    onSuccess: (res) => {
      toast.success("Preferences updated");
      if (res.preferences.theme) {
        setTheme(res.preferences.theme);
      }
      void queryClient.invalidateQueries({ queryKey: ["preferences"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "Failed to save preferences"),
  });

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!displayName.trim()) return;
    setProfileSaving(true);
    try {
      const res = await updateUser({ name: displayName.trim() });
      if (res.error) {
        toast.error(res.error.message ?? "Failed to update profile");
      } else {
        toast.success("Profile updated");
        router.refresh();
      }
    } finally {
      setProfileSaving(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordSaving(true);
    try {
      const res = await changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      if (res.error) {
        toast.error(res.error.message ?? "Failed to change password");
      } else {
        toast.success("Password updated and other sessions revoked");
        setCurrentPassword("");
        setNewPassword("");
      }
    } finally {
      setPasswordSaving(false);
    }
  }

  async function handleSetPasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (setupPassword.length < 8) {
      toast.error("Password must be at least 8 characters long.");
      return;
    }
    if (setupPassword !== confirmSetupPassword) {
      toast.error("Passwords do not match.");
      return;
    }

    setSettingPassword(true);
    try {
      await apiFetch<{ status: boolean }>("/api/v1/account/set-password", {
        method: "POST",
        body: JSON.stringify({ newPassword: setupPassword }),
      });
      toast.success("Password set. You can now sign in with email & password.");
      setSetupPassword("");
      setConfirmSetupPassword("");
      await queryClient.invalidateQueries({ queryKey: ["auth-linked-accounts"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to set password");
    } finally {
      setSettingPassword(false);
    }
  }

  async function handleLinkProvider(provider: PublicAuthOAuthProvider) {
    setLinkingProvider(provider.id);
    try {
      const res = await linkSocial({
        provider: provider.id,
        callbackURL: `/settings?tab=security&linked=${provider.id}`,
        errorCallbackURL: "/settings?tab=security",
      });
      if (res.error) {
        const message =
          formatAuthOAuthError(res.error.code, res.error.message) ??
          res.error.message ??
          `Could not link ${provider.name}`;
        toast.error(message);
        setLinkingProvider(null);
      }
    } catch {
      toast.error(`Unable to start linking for ${provider.name}. Please try again.`);
      setLinkingProvider(null);
    }
  }

  async function handleConfirmUnlink() {
    if (!unlinkTarget) return;
    setUnlinking(true);
    try {
      const res = await unlinkAccount({ accountId: unlinkTarget.id });
      if (res.error) {
        const message =
          formatAuthOAuthError(res.error.code, res.error.message) ??
          res.error.message ??
          "Could not unlink account";
        toast.error(message);
        return;
      }
      toast.success(`${getAuthProviderLabel(unlinkTarget.providerId)} account unlinked`);
      setUnlinkTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["auth-linked-accounts"] });
    } finally {
      setUnlinking(false);
    }
  }

  async function handleRevokeOtherSessions() {
    const res = await revokeOtherSessions();
    if (res.error) {
      toast.error(res.error.message ?? "Failed to revoke sessions");
    } else {
      toast.success("All other active sessions have been signed out");
    }
  }

  async function handleDeleteAccount() {
    if (!hasPassword && deleteConfirmText.trim() !== "DELETE") {
      toast.error("Type DELETE to confirm account deletion.");
      return;
    }

    setDeleting(true);
    try {
      const res = await deleteUser(hasPassword ? { password: deletePassword || undefined } : {});
      if (res.error) {
        const message =
          formatAuthOAuthError(res.error.code, res.error.message) ??
          res.error.message ??
          "Could not delete account";
        toast.error(message);
        return;
      }
      toast.success("DockMore account deleted. Your cloud storage files remain untouched.");
      router.push("/login");
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your profile, workspace preferences, and account security.
        </p>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(resolveSettingsTab(value))}
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="profile">
            <User className="size-4" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="preferences">
            <Sliders className="size-4" />
            Preferences
          </TabsTrigger>
          <TabsTrigger value="security">
            <Shield className="size-4" />
            Security
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Account Profile</CardTitle>
              <CardDescription>Update your personal display details in DockMore.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-center gap-3.5">
                <Avatar size="lg">
                  {sessionData?.user?.image ? (
                    <AvatarImage
                      src={sessionData.user.image}
                      alt={sessionData.user.name || "User avatar"}
                    />
                  ) : null}
                  <AvatarFallback>{userInitials}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {sessionData?.user?.name ?? "DockMore user"}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {sessionData?.user?.email ?? ""}
                  </p>
                </div>
              </div>

              <form onSubmit={handleProfileSubmit} className="space-y-4 max-w-md">
                <div className="space-y-1.5">
                  <Label htmlFor="settings-name">Full name</Label>
                  <Input
                    id="settings-name"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="settings-email">Email address</Label>
                  <Input
                    id="settings-email"
                    type="email"
                    value={sessionData?.user?.email ?? ""}
                    disabled
                  />
                </div>
                <Button type="submit" disabled={profileSaving}>
                  {profileSaving && <Loader2 className="size-4 animate-spin" />}
                  Save profile
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="preferences">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Workspace Preferences</CardTitle>
              <CardDescription>
                Customize theme, default explorer view, and optional metadata synchronization.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 max-w-md">
              <div className="space-y-1.5">
                <Label>Color theme</Label>
                <Select
                  value={prefs?.theme ?? "system"}
                  onValueChange={(value) =>
                    updatePrefsMutation.mutate({ theme: value as "light" | "dark" | "system" })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="system">System default</SelectItem>
                    <SelectItem value="light">Light</SelectItem>
                    <SelectItem value="dark">Dark</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Default explorer layout</Label>
                <Select
                  value={prefs?.defaultExplorerView ?? "list"}
                  onValueChange={(value) =>
                    updatePrefsMutation.mutate({ defaultExplorerView: value as "grid" | "list" })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="list">List view</SelectItem>
                    <SelectItem value="grid">Grid view</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Items per page</Label>
                <Select
                  value={String(prefs?.itemsPerPage ?? 50)}
                  onValueChange={(value) =>
                    updatePrefsMutation.mutate({ itemsPerPage: Number(value) })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="25">25 items</SelectItem>
                    <SelectItem value="50">50 items</SelectItem>
                    <SelectItem value="100">100 items</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-start gap-2.5 pt-1">
                <Checkbox
                  id="pref-autosync"
                  checked={Boolean(prefs?.autoSyncEnabled)}
                  onCheckedChange={(checked) =>
                    updatePrefsMutation.mutate({ autoSyncEnabled: Boolean(checked) })
                  }
                />
                <div className="space-y-0.5">
                  <Label htmlFor="pref-autosync" className="text-sm font-medium">
                    Enable optional scheduled metadata sync
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Syncs file metadata only. DockMore never replicates or deletes your cloud files.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Connected Sign-In Accounts</CardTitle>
              <CardDescription>
                Manage the OAuth identity providers linked to your DockMore account. Storage drive
                connections are managed separately in Connections.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {accountsQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : (
                <div className="space-y-2">
                  {accounts.map((account) => {
                    const isCredential = account.providerId === "credential";
                    const label = getAuthProviderLabel(account.providerId);
                    return (
                      <div
                        key={account.id}
                        className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <OAuthProviderIcon providerId={account.providerId} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{label}</p>
                            <p className="text-xs text-muted-foreground">
                              {isCredential ? "Email and password login" : "OAuth single sign-on"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Badge variant={isCredential ? "secondary" : "outline"}>
                            {isCredential ? "Primary email/password" : "Connected"}
                          </Badge>
                          {!isCredential && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={!canUnlink || unlinking}
                              onClick={() => setUnlinkTarget(account)}
                            >
                              <Unlink className="size-3.5" />
                              Unlink
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {!canUnlink && accounts.some((a) => a.providerId !== "credential") && (
                    <p className="text-xs text-muted-foreground">
                      To unlink this sign-in method, set a password below or link another OAuth
                      provider first.
                    </p>
                  )}
                </div>
              )}

              {availableToLink.length > 0 && (
                <div className="space-y-2 pt-2 border-t">
                  <p className="text-xs font-medium text-muted-foreground">
                    Link another sign-in provider
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {availableToLink.map((provider) => {
                      const isLinking = linkingProvider === provider.id;
                      return (
                        <Button
                          key={provider.id}
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={linkingProvider !== null}
                          onClick={() => handleLinkProvider(provider)}
                        >
                          {isLinking ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <OAuthProviderIcon providerId={provider.id} className="size-3.5" />
                          )}
                          <span>Link {provider.name}</span>
                          <Link2 className="size-3.5 text-muted-foreground" />
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!oauthProvidersQuery.isLoading && enabledOAuthProviders.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No social OAuth providers are configured on this deployment.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {hasPassword ? "Change Password" : "Set a Password"}
              </CardTitle>
              <CardDescription>
                {hasPassword
                  ? "Updating your password also signs out all other active sessions."
                  : "You signed up with a social provider. Add a password so you can also sign in with your email address."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {accountsQuery.isLoading ? (
                <Skeleton className="h-40 w-full max-w-md" />
              ) : hasPassword ? (
                <form onSubmit={handlePasswordSubmit} className="space-y-4 max-w-md">
                  <div className="space-y-1.5">
                    <Label htmlFor="current-password">Current password</Label>
                    <Input
                      id="current-password"
                      type="password"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="new-password">New password</Label>
                    <Input
                      id="new-password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" disabled={passwordSaving}>
                    {passwordSaving && <Loader2 className="size-4 animate-spin" />}
                    Update password
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleSetPasswordSubmit} className="space-y-4 max-w-md">
                  <div className="space-y-1.5">
                    <Label htmlFor="setup-new-password">New password</Label>
                    <Input
                      id="setup-new-password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      placeholder="At least 8 characters"
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="setup-confirm-password">Confirm password</Label>
                    <Input
                      id="setup-confirm-password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      placeholder="Re-enter password"
                      value={confirmSetupPassword}
                      onChange={(e) => setConfirmSetupPassword(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" disabled={settingPassword}>
                    {settingPassword ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <KeyRound className="size-4" />
                    )}
                    Set password
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Session Management</CardTitle>
              <CardDescription>
                Revoke all other signed-in devices while keeping your current session active.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={handleRevokeOtherSessions}>
                <LogOut className="size-4" />
                Sign out other sessions
              </Button>
            </CardContent>
          </Card>

          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle className="text-base text-destructive">Delete DockMore Account</CardTitle>
              <CardDescription>
                Permanently deletes your DockMore account, encrypted connection credentials, and
                cached metadata. Your files inside your cloud storage providers are never deleted.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="destructive"
                onClick={() => {
                  setDeletePassword("");
                  setDeleteConfirmText("");
                  setDeleteDialogOpen(true);
                }}
              >
                <Trash2 className="size-4" />
                Delete account
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <AlertDialog
        open={Boolean(unlinkTarget)}
        onOpenChange={(open) => {
          if (!open) setUnlinkTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Unlink {unlinkTarget ? getAuthProviderLabel(unlinkTarget.providerId) : "account"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              You will no longer be able to sign in to DockMore with this{" "}
              {unlinkTarget ? getAuthProviderLabel(unlinkTarget.providerId) : "social"} account
              unless you link it again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={unlinking}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmUnlink} disabled={unlinking}>
              {unlinking && <Loader2 className="size-4 animate-spin" />}
              Unlink account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your DockMore account?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes your account, encrypted provider tokens, and DockMore metadata index.
              Files stored in your cloud storage accounts will not be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {hasPassword ? (
            <div className="space-y-1.5 py-2">
              <Label htmlFor="delete-confirm-password">Confirm with your password</Label>
              <Input
                id="delete-confirm-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Enter password to confirm"
              />
            </div>
          ) : (
            <div className="space-y-1.5 py-2">
              <Label htmlFor="delete-confirm-text">
                Type <span className="font-mono font-semibold">DELETE</span> to confirm
              </Label>
              <Input
                id="delete-confirm-text"
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
              />
              <p className="text-xs text-muted-foreground">
                This requires a recent sign-in session. If prompted, sign out and sign back in
                first.
              </p>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleDeleteAccount}
              disabled={deleting || (!hasPassword && deleteConfirmText.trim() !== "DELETE")}
            >
              {deleting && <Loader2 className="size-4 animate-spin" />}
              Permanently delete account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
