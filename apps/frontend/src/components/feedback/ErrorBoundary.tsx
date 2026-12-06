import { AlertTriangle } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    message: "",
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || "Unexpected rendering error." };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Praxia ErrorBoundary caught:", error, info);
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[280px] flex-col items-center justify-center rounded-lg border border-red-200 bg-card p-8 text-center">
          <AlertTriangle className="size-7 text-red-700" />
          <h2 className="mt-3 text-base font-semibold text-foreground">Something went wrong</h2>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">{this.state.message}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => {
              this.setState({ hasError: false, message: "" });
            }}
          >
            Reset View
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
