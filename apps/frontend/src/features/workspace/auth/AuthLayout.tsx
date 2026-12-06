import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-background px-4 py-12">
      <div className="mx-auto w-full max-w-[400px] space-y-6">
        <div className="flex flex-col items-start space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold tracking-[-0.02em] text-foreground">
              PRAXIA
            </span>
            <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
              Enterprise Workspace
            </Badge>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>

        <div className="rounded-lg border border-border bg-card p-6">{children}</div>

        <p className="text-center text-xs text-muted-foreground">
          Praxia Enterprise Information Intelligence & Workflow Automation.
        </p>
      </div>
    </div>
  );
}
