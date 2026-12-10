import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, ShieldAlert, Sparkles, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { AIProviderId } from "@/types/entities";
import { formatNumber } from "@/utils/formatters";

export default function SettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeWorkspace, activeOrganizationId, role, canAdmin } = useWorkspaceContext();

  const {
    data: user,
    isLoading,
    isError: userError,
    error: userErrorObj,
    refetch: refetchUser,
  } = useQuery({
    queryKey: ["current-user"],
    queryFn: praxiaService.user.getProfile,
  });
  const { data: prefs } = useQuery({
    queryKey: ["user-preferences"],
    queryFn: praxiaService.user.getPreferences,
  });
  const { data: usage } = useQuery({
    queryKey: queryKeys.workspace.usage(activeOrganizationId),
    queryFn: () => praxiaService.workspace.getUsage(activeOrganizationId),
    enabled: Boolean(activeOrganizationId),
  });
  const {
    data: aiProviderStatus,
    isFetching: checkingAi,
    refetch: refetchAiStatus,
  } = useQuery({
    queryKey: queryKeys.ai.providerStatus,
    queryFn: () => praxiaService.ai.getProviderStatus(true),
  });

  const [fullName, setFullName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [aiTestResult, setAiTestResult] = useState<{
    model: string;
    content: string;
    durationMs: number;
    totalTokens: number;
  } | null>(null);
  const [aiTestError, setAiTestError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName);
    setJobTitle(user.jobTitle);
    setTimezone(user.timezone || "UTC");
  }, [user]);

  const profileMutation = useMutation({
    mutationFn: () =>
      praxiaService.user.updateProfile({
        fullName: fullName.trim() || user?.fullName,
        jobTitle: jobTitle.trim() || user?.jobTitle,
        timezone: timezone || user?.timezone,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["current-user"] });
      toast.success("Profile settings saved.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to save profile settings.");
    },
  });

  const prefsMutation = useMutation({
    mutationFn: praxiaService.user.updatePreferences,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["user-preferences"] });
      toast.success("Preferences updated.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update preferences.");
    },
  });

  const testAiMutation = useMutation({
    mutationFn: () =>
      praxiaService.ai.testGeneration("Reply with exactly: Praxia Groq integration verified."),
    onMutate: () => {
      setAiTestError(null);
    },
    onSuccess: async (res) => {
      setAiTestResult({
        model: res.model,
        content: res.content,
        durationMs: res.duration_ms,
        totalTokens: res.usage.total_tokens,
      });
      await refetchAiStatus();
      toast.success(`Groq generation verified via ${res.model}.`);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Groq test generation failed.";
      setAiTestError(msg);
      toast.error(msg);
    },
  });

  if (userError) {
    return (
      <ErrorState
        title="Unable to load settings"
        message={userErrorObj instanceof Error ? userErrorObj.message : "Request failed."}
        onRetry={() => void refetchUser()}
      />
    );
  }
  if (isLoading || !user || !prefs) return <LoadingState rows={6} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage personal profile, account security placeholders, appearance, AI defaults, and usage overview."
        badge="Account & Preferences"
      />

      <Tabs defaultValue="profile" className="mx-auto w-full max-w-4xl space-y-5 pt-2">
        <TabsList className="flex h-auto w-full flex-wrap justify-between gap-1 p-1">
          <TabsTrigger value="profile" className="flex-1">
            Profile
          </TabsTrigger>
          <TabsTrigger value="account" className="flex-1">
            Account
          </TabsTrigger>
          <TabsTrigger value="workspace" className="flex-1">
            Workspace
          </TabsTrigger>
          <TabsTrigger value="members" className="flex-1">
            Members &amp; Permissions
          </TabsTrigger>
          <TabsTrigger value="appearance" className="flex-1">
            Appearance
          </TabsTrigger>
          <TabsTrigger value="notifications" className="flex-1">
            Notifications
          </TabsTrigger>
          <TabsTrigger value="ai" className="flex-1">
            AI Preferences
          </TabsTrigger>
          <TabsTrigger value="usage" className="flex-1">
            Usage
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card className="w-full border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-base">Personal Profile</CardTitle>
              <CardDescription className="text-xs">
                Update how your profile appears across workspace collaboration views.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-medium">Full Name</label>
                <Input
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                  }}
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Email</label>
                <Input value={user.email} disabled className="bg-muted/40" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="font-medium">Job Title</label>
                  <Input
                    value={jobTitle}
                    onChange={(e) => {
                      setJobTitle(e.target.value);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium">Timezone</label>
                  <Select
                    value={timezone}
                    onValueChange={(v) => {
                      setTimezone(v);
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="America/New_York">America/New_York (EST)</SelectItem>
                      <SelectItem value="Europe/London">Europe/London (GMT)</SelectItem>
                      <SelectItem value="UTC">UTC</SelectItem>
                      <SelectItem value="Asia/Singapore">Asia/Singapore (SGT)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button
                size="sm"
                disabled={profileMutation.isPending}
                onClick={() => {
                  profileMutation.mutate();
                }}
              >
                Save profile
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="account">
          <Card className="w-full border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-base">Account & Authentication</CardTitle>
              <CardDescription className="text-xs">
                Manage password recovery and external identity connections.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="flex items-center justify-between rounded-md border border-border p-3">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="size-4 text-muted-foreground" />
                  <div>
                    <div className="font-medium">Password Management</div>
                    <div className="text-muted-foreground">
                      Argon2id password hashing and token recovery
                    </div>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigate("/forgot-password");
                  }}
                >
                  Change password
                </Button>
              </div>
              <div className="flex items-center justify-between rounded-md border border-border p-3">
                <div>
                  <div className="font-medium">Google OAuth</div>
                  <div className="text-muted-foreground">
                    Optional OAuth provider (not linked in local session)
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    toast.info(
                      "Google OAuth client credentials are not configured in this environment.",
                    );
                  }}
                >
                  Connect Google
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="workspace">
          <Card className="w-full border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-base">Active Workspace Summary</CardTitle>
              <CardDescription className="text-xs">
                Currently managing <strong>{activeWorkspace?.name}</strong> as{" "}
                <span className="capitalize">{role}</span>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <p className="text-muted-foreground">{activeWorkspace?.description}</p>
              <Button variant="outline" size="sm" asChild>
                <Link to="/workspace">Open full workspace settings</Link>
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="members">
          <Card className="w-full border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-base">Members & Permissions</CardTitle>
              <CardDescription className="text-xs">
                {canAdmin
                  ? "Invite teammates, update RBAC roles, and review pending invitations."
                  : "View workspace team roster and permission levels."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button size="sm" asChild>
                <Link to="/team">Go to Team Management</Link>
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="appearance">
          <Card className="w-full border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-base">Appearance</CardTitle>
              <CardDescription className="text-xs">
                Light mode is the sole active theme for this initial enterprise SaaS release.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="flex items-center justify-between rounded-md border border-primary/40 bg-primary/5 p-3">
                <div className="flex items-center gap-2.5">
                  <Sun className="size-4 text-primary" />
                  <div>
                    <div className="font-semibold text-foreground">Praxia Light Theme</div>
                    <div className="text-muted-foreground">
                      High-contrast neutral enterprise palette
                    </div>
                  </div>
                </div>
                <Badge>Active</Badge>
              </div>
              <div className="flex items-center justify-between rounded-md border border-border p-3">
                <div>
                  <div className="font-medium">Show Sample / Demo Indicators</div>
                  <div className="text-muted-foreground">
                    Highlight illustrative sample badges across modules
                  </div>
                </div>
                <Switch
                  checked={prefs.appearance.showSampleBadges}
                  onCheckedChange={(checked) => {
                    prefsMutation.mutate({ appearance: { showSampleBadges: checked } });
                  }}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications">
          <Card className="w-full border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-base">Notification Preferences</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded border border-border p-3">
                <div>
                  <div className="font-medium">Email Notifications</div>
                  <div className="text-muted-foreground">
                    Invitations, approvals, and scheduled report digests
                  </div>
                </div>
                <Switch
                  checked={prefs.notifications.emailAlerts}
                  onCheckedChange={(checked) => {
                    prefsMutation.mutate({ notifications: { emailAlerts: checked } });
                  }}
                />
              </div>
              <div className="flex items-center justify-between rounded border border-border p-3">
                <div>
                  <div className="font-medium">In-App Notifications</div>
                  <div className="text-muted-foreground">
                    Document indexing, agent completions, and mentions
                  </div>
                </div>
                <Switch
                  checked={prefs.notifications.inAppAlerts}
                  onCheckedChange={(checked) => {
                    prefsMutation.mutate({ notifications: { inAppAlerts: checked } });
                  }}
                />
              </div>
              <div className="flex items-center justify-between rounded border border-border p-3">
                <div>
                  <div className="font-medium">Workflow Failure Alerts Only</div>
                  <div className="text-muted-foreground">
                    Suppress routine workflow completion notices
                  </div>
                </div>
                <Switch
                  checked={prefs.notifications.workflowFailuresOnly}
                  onCheckedChange={(checked) => {
                    prefsMutation.mutate({ notifications: { workflowFailuresOnly: checked } });
                  }}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ai">
          <Card className="w-full border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-base">AI Preferences</CardTitle>
              <CardDescription className="text-xs">
                Select default logical model preferences. API credentials are stored strictly
                server-side and never in the browser.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 p-2.5 text-muted-foreground">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <span>
                  Security rule: Provider API keys (`GROQ_API_KEY`) live exclusively on
                  `apps/backend/.env` and are never exposed in the browser.
                </span>
              </div>

              <div className="space-y-3 rounded-md border border-border bg-card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 font-semibold text-foreground">
                      <span>Groq Provider Connectivity</span>
                      <Badge
                        variant={aiProviderStatus?.ready ? "default" : "outline"}
                        className="text-[10px]"
                      >
                        {aiProviderStatus?.ready
                          ? "Ready"
                          : (aiProviderStatus?.connectivity_status ?? "Checking")}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Model: <code>{aiProviderStatus?.configured_model ?? "not set"}</code> · Key:{" "}
                      {aiProviderStatus?.api_key_configured ? "Configured server-side" : "Missing"}
                      {aiProviderStatus?.last_successful_check
                        ? ` · Checked ${new Date(aiProviderStatus.last_successful_check).toLocaleTimeString()}`
                        : ""}
                    </div>
                    {aiProviderStatus?.reason ? (
                      <div className="text-[11px] text-amber-700">{aiProviderStatus.reason}</div>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={checkingAi}
                      onClick={() => {
                        void refetchAiStatus();
                      }}
                    >
                      {checkingAi ? "Checking..." : "Refresh status"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={testAiMutation.isPending}
                      onClick={() => {
                        testAiMutation.mutate();
                      }}
                    >
                      <Sparkles className="mr-1.5 size-3.5" />
                      {testAiMutation.isPending ? "Testing..." : "Test Groq AI"}
                    </Button>
                  </div>
                </div>
                {aiTestError ? (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">{aiTestError}</AlertDescription>
                  </Alert>
                ) : null}
                {aiTestResult ? (
                  <div className="flex items-start gap-2 rounded border border-emerald-200 bg-emerald-50/70 p-2.5 text-emerald-950">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-700" />
                    <div className="space-y-0.5 text-[11px]">
                      <div className="font-semibold">
                        Live Groq Reply ({aiTestResult.model} · {aiTestResult.durationMs} ms ·{" "}
                        {aiTestResult.totalTokens} tokens)
                      </div>
                      <p className="text-emerald-900">{aiTestResult.content}</p>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="font-medium">Default Provider</label>
                  <Select
                    value="groq"
                    onValueChange={(val) => {
                      prefsMutation.mutate({ ai: { defaultProvider: val as AIProviderId } });
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="groq">Groq</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium">Citation Grounding Mode</label>
                  <Select
                    value={prefs.ai.citationMode}
                    onValueChange={(val) => {
                      prefsMutation.mutate({
                        ai: { citationMode: val as "strict" | "balanced" },
                      });
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="strict">Strict source citations</SelectItem>
                      <SelectItem value="balanced">Balanced synthesis</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="usage">
          <Card className="w-full border-border shadow-none">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Workspace Usage</CardTitle>
                <Badge variant="outline" className="text-[10px]">
                  {usage?.isSampleData ? "Sample Values Only" : "Live Usage Meter"}
                </Badge>
              </div>
              <CardDescription className="text-xs">
                {usage?.isSampleData ? "Illustrative" : "Recorded"} consumption metrics for{" "}
                {activeWorkspace?.name ?? "active workspace"}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              {usage ? (
                <>
                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span>Storage Used</span>
                      <span className="font-medium tabular-nums">
                        {usage.storageUsedGb} GB / {usage.storageLimitGb} GB
                      </span>
                    </div>
                    <Progress
                      value={
                        usage.storageLimitGb > 0
                          ? (usage.storageUsedGb / usage.storageLimitGb) * 100
                          : 0
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span>AI Token Consumption</span>
                      <span className="font-medium tabular-nums">
                        {formatNumber(usage.aiTokensUsed, 0)} /{" "}
                        {formatNumber(usage.aiTokensLimit, 0)}
                      </span>
                    </div>
                    <Progress
                      value={
                        usage.aiTokensLimit > 0
                          ? (usage.aiTokensUsed / usage.aiTokensLimit) * 100
                          : 0
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span>Documents Processed</span>
                      <span className="font-medium tabular-nums">
                        {usage.documentsProcessed} / {usage.documentsLimit}
                      </span>
                    </div>
                    <Progress
                      value={
                        usage.documentsLimit > 0
                          ? (usage.documentsProcessed / usage.documentsLimit) * 100
                          : 0
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span>Workflow Executions</span>
                      <span className="font-medium tabular-nums">
                        {usage.workflowExecutions} / {usage.workflowLimit}
                      </span>
                    </div>
                    <Progress
                      value={
                        usage.workflowLimit > 0
                          ? (usage.workflowExecutions / usage.workflowLimit) * 100
                          : 0
                      }
                    />
                  </div>
                </>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
