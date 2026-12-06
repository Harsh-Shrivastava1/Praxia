import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Info } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthLayout } from "@/features/workspace/auth/AuthLayout";
import { ApiClientError } from "@/lib/apiClient";
import { praxiaService } from "@/services/adapters/praxiaService";

const forgotSchema = z.object({
  email: z.string().email("Enter a valid email address."),
});

const resetSchema = z
  .object({
    token: z.string().min(6, "Reset token is required."),
    newPassword: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .refine(
        (v) => /[a-zA-Z]/.test(v) && /\d/.test(v),
        "Password must contain at least one letter and one number.",
      ),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

type ForgotForm = z.infer<typeof forgotSchema>;
type ResetForm = z.infer<typeof resetSchema>;

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get("token") ?? "";
  const [serverFeedback, setServerFeedback] = useState<{
    message: string;
    emailConfigured: boolean;
  } | null>(null);
  const [showResetForm, setShowResetForm] = useState(Boolean(initialToken));
  const [isSubmitting, setIsSubmitting] = useState(false);

  const forgotForm = useForm<ForgotForm>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: "" },
  });

  const resetForm = useForm<ResetForm>({
    resolver: zodResolver(resetSchema),
    defaultValues: { token: initialToken, newPassword: "", confirmPassword: "" },
  });

  const onForgotSubmit = async (values: ForgotForm) => {
    setIsSubmitting(true);
    try {
      const res = await praxiaService.auth.forgotPassword(values.email.trim());
      setServerFeedback({
        message: res.message,
        emailConfigured: res.email_configured,
      });
      if (res.email_sent) {
        toast.success("Password reset instructions sent.");
      } else {
        toast.info("Reset token recorded server-side; email provider is not configured yet.");
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to submit reset request.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const onResetSubmit = async (values: ResetForm) => {
    setIsSubmitting(true);
    try {
      await praxiaService.auth.resetPassword({
        token: values.token.trim(),
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });
      toast.success("Password updated. You may now sign in.");
      void navigate("/login");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Password reset failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title={showResetForm ? "Set new password" : "Reset password"}
      subtitle={
        showResetForm
          ? "Enter your password reset token and choose a strong new password."
          : "Request a password recovery token for your Praxia account."
      }
    >
      {showResetForm ? (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              void resetForm.handleSubmit(onResetSubmit)(e);
            }}
            className="space-y-3.5"
          >
            <div className="space-y-1.5">
              <Label htmlFor="token">Reset Token</Label>
              <Input id="token" placeholder="Paste reset token" {...resetForm.register("token")} />
              {resetForm.formState.errors.token ? (
                <p className="text-xs text-destructive">
                  {resetForm.formState.errors.token.message}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">New Password</Label>
              <Input id="newPassword" type="password" {...resetForm.register("newPassword")} />
              {resetForm.formState.errors.newPassword ? (
                <p className="text-xs text-destructive">
                  {resetForm.formState.errors.newPassword.message}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">Confirm Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                {...resetForm.register("confirmPassword")}
              />
              {resetForm.formState.errors.confirmPassword ? (
                <p className="text-xs text-destructive">
                  {resetForm.formState.errors.confirmPassword.message}
                </p>
              ) : null}
            </div>
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? "Updating password..." : "Reset password"}
            </Button>
          </form>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => {
                setShowResetForm(false);
              }}
              className="hover:text-foreground hover:underline"
            >
              Request another token
            </button>
            <Link to="/login" className="font-medium text-primary hover:underline">
              Back to Sign in
            </Link>
          </div>
        </div>
      ) : serverFeedback ? (
        <div className="space-y-4">
          <Alert>
            {serverFeedback.emailConfigured ? (
              <CheckCircle2 className="size-4 text-emerald-600" />
            ) : (
              <Info className="size-4" />
            )}
            <AlertDescription className="text-xs leading-relaxed">
              {serverFeedback.message}
            </AlertDescription>
          </Alert>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              setShowResetForm(true);
            }}
          >
            I have a reset token
          </Button>
          <Button asChild variant="outline" className="w-full">
            <Link to="/login">Return to Sign in</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              void forgotForm.handleSubmit(onForgotSubmit)(e);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="email">Account Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="name@company.com"
                {...forgotForm.register("email")}
              />
              {forgotForm.formState.errors.email ? (
                <p className="text-xs text-destructive">
                  {forgotForm.formState.errors.email.message}
                </p>
              ) : null}
            </div>
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? "Sending request..." : "Send reset instructions"}
            </Button>
          </form>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <Link to="/login" className="font-medium text-primary hover:underline">
              Back to Sign in
            </Link>
            <button
              type="button"
              onClick={() => {
                setShowResetForm(true);
              }}
              className="hover:text-foreground hover:underline"
            >
              Enter reset token
            </button>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
