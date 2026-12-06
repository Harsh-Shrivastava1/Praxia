import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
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
import { ApiClientError } from "@/lib/apiClient";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";

const registerSchema = z
  .object({
    fullName: z.string().min(2, "Full name is required."),
    email: z.string().email("Enter a valid email address."),
    workspaceName: z.string().max(120, "Workspace name must be 120 characters or fewer."),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .refine(
        (v) => /[a-zA-Z]/.test(v) && /\d/.test(v),
        "Password must contain at least one letter and one number.",
      ),
    confirmPassword: z.string(),
    acceptTerms: z.boolean().refine((v) => v, "Please confirm workspace setup terms."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const setAuthenticated = useAppStore((s) => s.setAuthenticated);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: "",
      email: "",
      workspaceName: "",
      password: "",
      confirmPassword: "",
      acceptTerms: false,
    },
  });

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const onSubmit = async (values: RegisterForm) => {
    setServerError(null);
    setIsSubmitting(true);
    try {
      const session = await praxiaService.auth.register({
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        password: values.password,
        confirmPassword: values.confirmPassword,
        ...(values.workspaceName.trim() ? { workspaceName: values.workspaceName.trim() } : {}),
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

      toast.success(`Account created for ${session.user.full_name}.`);
      void navigate("/dashboard");
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      } else {
        setServerError("Registration failed. Please check your details and try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center overflow-x-hidden bg-background px-4 py-4 sm:px-6 sm:py-5">
      <div className="mx-auto w-full max-w-[520px] space-y-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold tracking-[-0.02em] text-foreground">
              PRAXIA
            </span>
            <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
              Enterprise Workspace
            </Badge>
          </div>
          <h1 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
            Create a Praxia account
          </h1>
          <p className="text-xs text-muted-foreground sm:text-[13px]">
            Register your Praxia account and launch your intelligence workspace.
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-5 sm:p-6">
          <div className="space-y-3">
            {serverError ? (
              <Alert variant="destructive" className="py-2.5">
                <AlertCircle className="size-4" />
                <AlertDescription className="text-xs">{serverError}</AlertDescription>
              </Alert>
            ) : null}

            <form
              onSubmit={(e) => {
                void form.handleSubmit(onSubmit)(e);
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="fullName" className="text-xs sm:text-sm">
                    Full Name
                  </Label>
                  <Input
                    id="fullName"
                    placeholder="Jordan Patel"
                    className="h-9"
                    {...form.register("fullName")}
                  />
                  {form.formState.errors.fullName ? (
                    <p className="text-[11px] text-destructive">
                      {form.formState.errors.fullName.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="email" className="text-xs sm:text-sm">
                    Work Email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="jordan@company.com"
                    className="h-9"
                    {...form.register("email")}
                  />
                  {form.formState.errors.email ? (
                    <p className="text-[11px] text-destructive">
                      {form.formState.errors.email.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="workspaceName" className="text-xs sm:text-sm">
                  Initial Workspace Name (optional)
                </Label>
                <Input
                  id="workspaceName"
                  placeholder="Acme Intelligence Labs"
                  className="h-9"
                  {...form.register("workspaceName")}
                />
                {form.formState.errors.workspaceName ? (
                  <p className="text-[11px] text-destructive">
                    {form.formState.errors.workspaceName.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="password" className="text-xs sm:text-sm">
                      Password
                    </Label>
                    <Input
                      id="password"
                      type="password"
                      className="h-9"
                      {...form.register("password")}
                    />
                    {form.formState.errors.password ? (
                      <p className="text-[11px] text-destructive">
                        {form.formState.errors.password.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="confirmPassword" className="text-xs sm:text-sm">
                      Confirm Password
                    </Label>
                    <Input
                      id="confirmPassword"
                      type="password"
                      className="h-9"
                      {...form.register("confirmPassword")}
                    />
                    {form.formState.errors.confirmPassword ? (
                      <p className="text-[11px] text-destructive">
                        {form.formState.errors.confirmPassword.message}
                      </p>
                    ) : null}
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  At least 8 characters with letters and numbers.
                </p>
              </div>

              <div className="space-y-1 pt-0.5">
                <div className="flex items-start space-x-2">
                  <Checkbox
                    id="acceptTerms"
                    checked={form.watch("acceptTerms")}
                    onCheckedChange={(v) => {
                      form.setValue("acceptTerms", Boolean(v));
                    }}
                  />
                  <Label
                    htmlFor="acceptTerms"
                    className="text-xs font-normal leading-snug text-muted-foreground"
                  >
                    I agree to configure my Praxia account and multi-tenant workspace policies.
                  </Label>
                </div>
                {form.formState.errors.acceptTerms ? (
                  <p className="text-[11px] text-destructive">
                    {form.formState.errors.acceptTerms.message}
                  </p>
                ) : null}
              </div>

              <Button type="submit" className="h-9 w-full" disabled={isSubmitting}>
                {isSubmitting ? "Creating account..." : "Create account"}
              </Button>
            </form>

            <div className="text-center text-xs text-muted-foreground">
              Already have an account?{" "}
              <Link to="/login" className="font-medium text-primary hover:underline">
                Sign in
              </Link>
            </div>
          </div>
        </div>

        <p className="text-center text-[11px] text-muted-foreground">
          Praxia Enterprise Information Intelligence &amp; Workflow Automation.
        </p>
      </div>
    </div>
  );
}
