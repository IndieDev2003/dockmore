"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, LogOut, Shield, Sliders, Trash2, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch } from "@/lib/api/client";
import {
  changePassword,
  deleteUser,
  revokeOtherSessions,
  updateUser,
  useSession,
} from "@/lib/auth/auth-client";

interface UserPreferences {
  defaultExplorerView: "grid" | "list";
  theme: "light" | "dark" | "system";
  itemsPerPage: number;
  autoSyncEnabled: boolean;
}

export function SettingsView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setTheme } = useTheme();
  const { data: sessionData } = useSession();

  const [displayName, setDisplayName] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (sessionData?.user?.name) {
      setDisplayName(sessionData.user.name);
    }
  }, [sessionData?.user?.name]);

  const prefsQuery = useQuery({
    queryKey: ["preferences"],
    queryFn: () => apiFetch<{ preferences: UserPreferences }>("/api/v1/preferences"),
  });

  const prefs = prefsQuery.data?.preferences;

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

  async function handleRevokeOtherSessions() {
    const res = await revokeOtherSessions();
    if (res.error) {
      toast.error(res.error.message ?? "Failed to revoke sessions");
    } else {
      toast.success("All other active sessions have been signed out");
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true);
    try {
      const res = await deleteUser({ password: deletePassword || undefined });
      if (res.error) {
        toast.error(res.error.message ?? "Could not delete account");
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

      <Tabs defaultValue="profile" className="space-y-4">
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
            <CardContent>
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
              <CardTitle className="text-base">Change Password</CardTitle>
              <CardDescription>
                Updating your password also signs out all other active sessions.
              </CardDescription>
            </CardHeader>
            <CardContent>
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
              <Button variant="destructive" onClick={() => setDeleteDialogOpen(true)}>
                <Trash2 className="size-4" />
                Delete account
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your DockMore account?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes your account, encrypted provider tokens, and DockMore metadata index.
              Files stored in your S3, R2, and Google Drive accounts will not be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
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
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleDeleteAccount}
              disabled={deleting}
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
