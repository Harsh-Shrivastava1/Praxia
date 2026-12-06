import { useQuery } from "@tanstack/react-query";
import { AgentWizardDialog } from "@/features/agents/AgentWizardDialog";
import { DatasetUploadDialog } from "@/features/data/DatasetUploadDialog";
import { DocumentUploadDialog } from "@/features/docs/DocumentUploadDialog";
import { SimpleWorkflowWizard } from "@/features/flow/SimpleWorkflowWizard";
import { GuidedReportDialog } from "@/features/insights/GuidedReportDialog";
import { OnboardingDialog } from "@/features/onboarding/OnboardingDialog";
import { CreateProjectDialog } from "@/features/projects/CreateProjectDialog";
import { CreateResearchDialog } from "@/features/research/CreateResearchDialog";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";

export function GlobalCreateHost() {
  const { activeOrganizationId } = useWorkspaceContext();
  const { projects, activeProjectId } = useActiveProjectContext();

  const globalCreate = useAppStore((s) => s.globalCreate);
  const closeGlobalCreate = useAppStore((s) => s.closeGlobalCreate);
  const onboardingOpen = useAppStore((s) => s.onboardingOpen);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);

  const hasOrg = Boolean(activeOrganizationId);
  const action = globalCreate?.action;
  const targetProjectId = globalCreate?.projectId ?? (activeProjectId || undefined);

  const { data: members = [] } = useQuery({
    queryKey: queryKeys.workspace.members(activeOrganizationId),
    queryFn: () => praxiaService.workspace.listMembers(activeOrganizationId),
    enabled: hasOrg && action === "project",
  });

  const { data: folders = [] } = useQuery({
    queryKey: queryKeys.docs.folders(activeOrganizationId),
    queryFn: () => praxiaService.docs.listFolders(activeOrganizationId),
    enabled: hasOrg && action === "document",
  });

  const { data: documents = [] } = useQuery({
    queryKey: queryKeys.docs.all(activeOrganizationId),
    queryFn: () => praxiaService.docs.list(activeOrganizationId),
    enabled: hasOrg && action === "agent",
  });

  const { data: datasets = [] } = useQuery({
    queryKey: queryKeys.data.all(activeOrganizationId),
    queryFn: () => praxiaService.data.list(activeOrganizationId),
    enabled: hasOrg && action === "agent",
  });

  const { data: templates = [] } = useQuery({
    queryKey: queryKeys.flow.templates(activeOrganizationId),
    queryFn: () => praxiaService.flow.listTemplates(activeOrganizationId),
    enabled: hasOrg && action === "workflow",
  });

  return (
    <>
      {hasOrg ? (
        <>
          <CreateProjectDialog
            open={action === "project"}
            onOpenChange={(open) => {
              if (!open) closeGlobalCreate();
            }}
            organizationId={activeOrganizationId}
            members={members}
          />

          <DocumentUploadDialog
            open={action === "document"}
            onOpenChange={(open) => {
              if (!open) closeGlobalCreate();
            }}
            organizationId={activeOrganizationId}
            projects={projects}
            folders={folders}
            defaultFolderId={null}
            defaultProjectId={targetProjectId}
          />

          <DatasetUploadDialog
            open={action === "dataset"}
            onOpenChange={(open) => {
              if (!open) closeGlobalCreate();
            }}
            organizationId={activeOrganizationId}
            projects={projects}
            defaultProjectId={targetProjectId}
          />

          <CreateResearchDialog
            open={action === "research"}
            onOpenChange={(open) => {
              if (!open) closeGlobalCreate();
            }}
            organizationId={activeOrganizationId}
            projects={projects}
            defaultProjectId={targetProjectId}
          />

          <AgentWizardDialog
            open={action === "agent"}
            onOpenChange={(open) => {
              if (!open) closeGlobalCreate();
            }}
            organizationId={activeOrganizationId}
            projects={projects}
            documents={documents}
            datasets={datasets}
            defaultProjectId={targetProjectId}
          />

          <SimpleWorkflowWizard
            open={action === "workflow"}
            onOpenChange={(open) => {
              if (!open) closeGlobalCreate();
            }}
            organizationId={activeOrganizationId}
            projects={projects}
            templates={templates}
            defaultProjectId={targetProjectId}
          />

          <GuidedReportDialog
            open={action === "report"}
            onOpenChange={(open) => {
              if (!open) closeGlobalCreate();
            }}
            organizationId={activeOrganizationId}
            projects={projects}
            defaultProjectId={targetProjectId}
            defaultSourceModule={globalCreate?.sourceModule}
            defaultTitle={globalCreate?.suggestedTitle}
          />
        </>
      ) : null}

      <OnboardingDialog
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
        projects={projects}
      />
    </>
  );
}
