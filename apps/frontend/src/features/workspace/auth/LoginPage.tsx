import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Bot,
  FileBarChart2,
  FileText,
  Microscope,
  Workflow,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PraxiaOverviewDialog } from "@/features/workspace/auth/PraxiaOverviewDialog";
import { ApiClientError } from "@/lib/apiClient";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(6, "Password must be at least 6 characters."),
  rememberMe: z.boolean(),
});

type LoginForm = z.infer<typeof loginSchema>;

const MODULE_PILLARS = [
  { name: "Docs", role: "Cited document Q&A", icon: FileText },
  { name: "Data", role: "Deterministic analytics", icon: BarChart3 },
  { name: "Research", role: "Evidence synthesis", icon: Microscope },
  { name: "Agents", role: "Approval-gated AI", icon: Bot },
  { name: "Flow", role: "DAG automation", icon: Workflow },
  { name: "Insights", role: "Executive exports", icon: FileBarChart2 },
] as const;

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const setAuthenticated = useAppStore((s) => s.setAuthenticated);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);

  const form = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
      rememberMe: true,
    },
  });

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const onSubmit = async (values: LoginForm) => {
    setServerError(null);
    setIsSubmitting(true);
    try {
      const session = await praxiaService.auth.login({
        email: values.email.trim(),
        password: values.password,
      });
      const initialOrgId =
        session.default_organization_id ?? session.memberships[0]?.organization_id ?? "";
      queryClient.clear();
      setAuthenticated(true, initialOrgId);

      const inviteToken = searchParams.get("invite");
      if (inviteToken) {
        try {
          const accepted = await praxiaService.workspace.acceptInvitation(inviteToken);
          setAuthenticated(true, accepted.id);
          toast.success(`Joined workspace "${accepted.name}".`);
        } catch (invErr) {
          toast.error(
            invErr instanceof Error ? invErr.message : "Could not accept workspace invitation.",
          );
        }
      }

      toast.success(`Welcome back, ${session.user.full_name}.`);
      const redirectTo = searchParams.get("redirect");
      void navigate(redirectTo && redirectTo.startsWith("/") ? redirectTo : "/dashboard");
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      } else {
        setServerError("Unable to sign in. Please verify your credentials and try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center overflow-x-hidden bg-background">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] w-[92%] max-w-[1500px] items-center py-8 sm:w-[90%] lg:py-12">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,59fr)_minmax(0,41fr)] lg:gap-12 xl:gap-20">
          {/* Left Side — Praxia Branding & Introduction */}
          <section
            aria-label="About Praxia"
            className="flex flex-col items-start space-y-7 lg:pr-4 xl:space-y-8"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-lg font-semibold tracking-[-0.02em] text-foreground sm:text-xl">
                PRAXIA
              </span>
              <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
                Enterprise Workspace
              </Badge>
            </div>

            <div className="w-full max-w-3xl space-y-4">
              <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl xl:text-[42px] xl:leading-[1.15]">
                Enterprise information intelligence and workflow automation in one workspace.
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                Connect documents, structured datasets, research investigations, specialized AI
                agents, and repeatable workflows inside project-scoped workspaces - built for
                verifiable analysis and accountable execution.
              </p>
            </div>

            {/* Subtle architectural module grid */}
            <div className="w-full rounded-lg border border-border bg-card p-4 sm:p-5 lg:p-6">
              <div className="mb-3.5 flex items-center justify-between border-b border-border pb-2.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Unified Platform Architecture
                </span>
                <span className="text-[11px] text-muted-foreground">6 Connected Modules</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3 xl:gap-3">
                {MODULE_PILLARS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.name}
                      className="flex items-start gap-2.5 rounded-md border border-border/70 bg-background/80 px-3 py-2.5"
                    >
                      <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground">{item.name}</div>
                        <div className="text-[11px] leading-snug text-muted-foreground">
                          {item.role}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setOverviewOpen(true);
                }}
                className="h-10 gap-2 border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-muted/60 sm:text-sm"
              >
                <BookOpen className="size-4 text-primary" />
                <span>What is Praxia &amp; How It Works</span>
                <ArrowUpRight className="size-4 text-muted-foreground" />
              </Button>
              <span className="text-xs text-muted-foreground">
                Project-scoped · Role-governed · Verifiable outputs
              </span>
            </div>
          </section>

          {/* Right Side — Existing Authentication Interface */}
          <section
            aria-label="Sign in"
            className="w-full lg:border-l lg:border-border/80 lg:pl-12 xl:pl-16"
          >
            <div className="mx-auto w-full max-w-[460px] space-y-5 xl:max-w-[480px]">
              <div className="space-y-1.5">
                <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  Sign in to Praxia
                </h2>
                <p className="text-sm text-muted-foreground">
                  Sign in to your organization intelligence &amp; workflow workspace.
                </p>
              </div>

              <div className="rounded-lg border border-border bg-card p-6 sm:p-7">
                <div className="space-y-5">
                  {serverError ? (
                    <Alert variant="destructive">
                      <AlertCircle className="size-4" />
                      <AlertDescription className="text-xs">{serverError}</AlertDescription>
                    </Alert>
                  ) : null}

                  <form
                    onSubmit={(e) => {
                      void form.handleSubmit(onSubmit)(e);
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="email">Work Email</Label>
                      <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        placeholder="name@company.com"
                        className="h-10"
                        {...form.register("email")}
                      />
                      {form.formState.errors.email ? (
                        <p className="text-xs text-destructive">
                          {form.formState.errors.email.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="password">Password</Label>
                        <Link
                          to="/forgot-password"
                          className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                        >
                          Forgot password?
                        </Link>
                      </div>
                      <Input
                        id="password"
                        type="password"
                        autoComplete="current-password"
                        className="h-10"
                        {...form.register("password")}
                      />
                      {form.formState.errors.password ? (
                        <p className="text-xs text-destructive">
                          {form.formState.errors.password.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="remember"
                        checked={form.watch("rememberMe")}
                        onCheckedChange={(v) => {
                          form.setValue("rememberMe", Boolean(v));
                        }}
                      />
                      <Label
                        htmlFor="remember"
                        className="text-xs font-normal text-muted-foreground"
                      >
                        Keep workspace session active
                      </Label>
                    </div>

                    <Button type="submit" className="h-10 w-full" disabled={isSubmitting}>
                      {isSubmitting ? "Signing in..." : "Sign in"}
                    </Button>
                  </form>

                  <div className="text-center text-xs text-muted-foreground">
                    Need a workspace account?{" "}
                    <Link to="/register" className="font-medium text-primary hover:underline">
                      Create an account
                    </Link>
                  </div>
                </div>
              </div>

              <p className="text-center text-xs text-muted-foreground">
                Praxia Enterprise Information Intelligence &amp; Workflow Automation.
              </p>
            </div>
          </section>
        </div>
      </div>

      <PraxiaOverviewDialog open={overviewOpen} onOpenChange={setOverviewOpen} />
    </div>
  );
}
