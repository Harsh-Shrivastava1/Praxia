import { useQueryClient } from "@tanstack/react-query";
import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { AppLayout } from "@/app/layouts/AppLayout";
import { LoadingState } from "@/components/shared/StateBlocks";
import {
  refreshSessionToken,
  registerUnauthorizedHandler,
} from "@/lib/apiClient";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";

const LoginPage = lazy(() => import("@/features/workspace/auth/LoginPage"));
const RegisterPage = lazy(() => import("@/features/workspace/auth/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("@/features/workspace/auth/ForgotPasswordPage"));

const DashboardPage = lazy(() => import("@/features/dashboard/DashboardPage"));
const MyWorkPage = lazy(() => import("@/features/workspace/MyWorkPage"));
const ProjectsPage = lazy(() => import("@/features/projects/ProjectsPage"));
const ProjectDetailPage = lazy(() => import("@/features/projects/ProjectDetailPage"));
const AssistantPage = lazy(() => import("@/features/assistant/AssistantPage"));

const DocsPage = lazy(() => import("@/features/docs/DocsPage"));
const DocumentDetailPage = lazy(() => import("@/features/docs/DocumentDetailPage"));
const DataPage = lazy(() => import("@/features/data/DataPage"));
const DatasetDetailPage = lazy(() => import("@/features/data/DatasetDetailPage"));
const ResearchPage = lazy(() => import("@/features/research/ResearchPage"));
const ResearchDetailPage = lazy(() => import("@/features/research/ResearchDetailPage"));
const AgentsPage = lazy(() => import("@/features/agents/AgentsPage"));
const AgentDetailPage = lazy(() => import("@/features/agents/AgentDetailPage"));
const FlowPage = lazy(() => import("@/features/flow/FlowPage"));
const WorkflowBuilderPage = lazy(() => import("@/features/flow/WorkflowBuilderPage"));
const InsightsPage = lazy(() => import("@/features/insights/InsightsPage"));

const WorkspacePage = lazy(() => import("@/features/workspace/WorkspacePage"));
const TeamPage = lazy(() => import("@/features/workspace/TeamPage"));
const ActivityPage = lazy(() => import("@/features/workspace/ActivityPage"));
const NotificationsPage = lazy(() => import("@/features/workspace/NotificationsPage"));
const SettingsPage = lazy(() => import("@/features/settings/SettingsPage"));

function AuthSessionGuard() {
  const location = useLocation();
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const isAuthInitialized = useAppStore((s) => s.isAuthInitialized);

  if (!isAuthInitialized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <LoadingState label="Restoring Praxia workspace session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    const redirectTarget = `${location.pathname}${location.search}`;
    const redirectParam =
      redirectTarget && redirectTarget !== "/login"
        ? `?redirect=${encodeURIComponent(redirectTarget)}`
        : "";
    return <Navigate to={`/login${redirectParam}`} replace />;
  }

  return <Outlet />;
}

export function AppRouter() {
  const queryClient = useQueryClient();
  const setAuthenticated = useAppStore((s) => s.setAuthenticated);
  const clearAuthSession = useAppStore((s) => s.clearAuthSession);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      queryClient.clear();
      clearAuthSession();
    });

    let cancelled = false;
    const isCancelled = (): boolean => cancelled;
    void (async () => {
      const token = await refreshSessionToken();
      if (isCancelled()) {
        return;
      }
      if (!token) {
        clearAuthSession();
        return;
      }
      try {
        const me = await praxiaService.auth.me();
        if (isCancelled()) {
          return;
        }
        const storedOrgId = useAppStore.getState().activeOrganizationId;
        const hasStoredMembership =
          Boolean(storedOrgId) && me.memberships.some((m) => m.organization_id === storedOrgId);
        const resolvedOrgId = hasStoredMembership
          ? storedOrgId
          : me.settings.default_organization_id ??
            me.memberships[0]?.organization_id ??
            "";
        setAuthenticated(true, resolvedOrgId);
      } catch {
        if (!isCancelled()) {
          clearAuthSession();
        }
      }
    })();

    return () => {
      cancelled = true;
      registerUnauthorizedHandler(null);
    };
  }, [clearAuthSession, queryClient, setAuthenticated]);

  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingState label="Loading workspace module..." />}>
        <Routes>
          {/* Public Authentication Routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />

          {/* Authenticated Application Shell */}
          <Route element={<AuthSessionGuard />}>
            <Route element={<AppLayout />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/my-work" element={<MyWorkPage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/projects/:projectId" element={<ProjectDetailPage />} />
              <Route path="/assistant" element={<AssistantPage />} />

              <Route path="/docs" element={<DocsPage />} />
              <Route path="/docs/:documentId" element={<DocumentDetailPage />} />
              <Route path="/data" element={<DataPage />} />
              <Route path="/data/:datasetId" element={<DatasetDetailPage />} />
              <Route path="/research" element={<ResearchPage />} />
              <Route path="/research/:researchId" element={<ResearchDetailPage />} />
              <Route path="/agents" element={<AgentsPage />} />
              <Route path="/agents/:agentId" element={<AgentDetailPage />} />
              <Route path="/flow" element={<FlowPage />} />
              <Route path="/flow/:workflowId/builder" element={<WorkflowBuilderPage />} />
              <Route path="/insights" element={<InsightsPage />} />

              <Route path="/workspace" element={<WorkspacePage />} />
              <Route path="/team" element={<TeamPage />} />
              <Route path="/activity" element={<ActivityPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
