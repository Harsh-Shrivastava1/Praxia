import { create } from "zustand";
import type { Report } from "@/types/entities";

const ACTIVE_ORG_STORAGE_KEY = "praxia_active_organization_id";
const ACTIVE_PROJECT_STORAGE_KEY = "praxia_active_project_id";
const RECENT_ITEMS_STORAGE_KEY = "praxia_recent_items_v1";
const ONBOARDING_COMPLETED_KEY = "praxia_onboarding_completed_v1";

export type RecentWorkItemType =
  | "project"
  | "document"
  | "dataset"
  | "research"
  | "agent"
  | "workflow"
  | "report";

export interface RecentWorkItem {
  id: string;
  organizationId: string;
  projectId?: string | null;
  type: RecentWorkItemType;
  title: string;
  subtitle: string;
  route: string;
  visitedAt: string;
}

export type GlobalCreateAction =
  | "project"
  | "document"
  | "dataset"
  | "research"
  | "agent"
  | "workflow"
  | "report";

export interface GlobalCreateContext {
  action: GlobalCreateAction;
  projectId?: string;
  sourceModule?: Report["sourceModule"];
  suggestedTitle?: string;
}

function getInitialOrgId(): string {
  if (typeof window !== "undefined") {
    return window.localStorage.getItem(ACTIVE_ORG_STORAGE_KEY) ?? "";
  }
  return "";
}

function getInitialProjectId(): string {
  if (typeof window !== "undefined") {
    return window.localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY) ?? "";
  }
  return "";
}

function getInitialRecentItems(): RecentWorkItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_ITEMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as RecentWorkItem[]) : [];
  } catch {
    return [];
  }
}

function getInitialOnboardingCompleted(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(ONBOARDING_COMPLETED_KEY) === "true";
}

interface AppUIState {
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  commandMenuOpen: boolean;
  assistantDrawerOpen: boolean;
  activeOrganizationId: string;
  activeProjectId: string;
  isAuthenticated: boolean;
  isAuthInitialized: boolean;
  recentItems: RecentWorkItem[];
  globalCreate: GlobalCreateContext | null;
  onboardingOpen: boolean;
  onboardingCompleted: boolean;
  helpSpotlightPending: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setMobileSidebarOpen: (open: boolean) => void;
  setCommandMenuOpen: (open: boolean) => void;
  setAssistantDrawerOpen: (open: boolean) => void;
  setActiveOrganizationId: (organizationId: string) => void;
  setActiveProjectId: (projectId: string) => void;
  setAuthenticated: (authenticated: boolean, organizationId?: string | null) => void;
  setAuthInitialized: (initialized: boolean) => void;
  recordRecentItem: (item: Omit<RecentWorkItem, "visitedAt">) => void;
  openGlobalCreate: (
    action: GlobalCreateAction,
    opts?: Omit<GlobalCreateContext, "action">,
  ) => void;
  closeGlobalCreate: () => void;
  setOnboardingOpen: (open: boolean) => void;
  completeOnboarding: () => void;
  consumeHelpSpotlight: () => void;
  clearAuthSession: () => void;
}

export const useAppStore = create<AppUIState>((set) => ({
  sidebarCollapsed: false,
  mobileSidebarOpen: false,
  commandMenuOpen: false,
  assistantDrawerOpen: false,
  activeOrganizationId: getInitialOrgId(),
  activeProjectId: getInitialProjectId(),
  isAuthenticated: false,
  isAuthInitialized: false,
  recentItems: getInitialRecentItems(),
  globalCreate: null,
  onboardingOpen: false,
  onboardingCompleted: getInitialOnboardingCompleted(),
  helpSpotlightPending: false,

  setSidebarCollapsed: (collapsed) => {
    set({ sidebarCollapsed: collapsed });
  },
  toggleSidebar: () => {
    set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed }));
  },
  setMobileSidebarOpen: (open) => {
    set({ mobileSidebarOpen: open });
  },
  setCommandMenuOpen: (open) => {
    set({ commandMenuOpen: open });
  },
  setAssistantDrawerOpen: (open) => {
    set({ assistantDrawerOpen: open });
  },
  setActiveOrganizationId: (organizationId) => {
    set((state) => {
      const changed = organizationId !== state.activeOrganizationId;
      if (typeof window !== "undefined") {
        if (organizationId) {
          window.localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, organizationId);
        } else {
          window.localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
        }
        if (changed) {
          window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
        }
      }
      return {
        activeOrganizationId: organizationId,
        activeProjectId: changed ? "" : state.activeProjectId,
      };
    });
  },
  setActiveProjectId: (projectId) => {
    if (typeof window !== "undefined") {
      if (projectId) {
        window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, projectId);
      } else {
        window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
      }
    }
    set({ activeProjectId: projectId });
  },
  setAuthenticated: (authenticated, organizationId) => {
    set((state) => {
      const nextOrgId =
        organizationId !== undefined ? (organizationId ?? "") : state.activeOrganizationId;
      const orgChanged = nextOrgId !== state.activeOrganizationId;
      if (typeof window !== "undefined") {
        if (nextOrgId) {
          window.localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, nextOrgId);
        } else {
          window.localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
        }
        if (orgChanged) {
          window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
        }
      }
      const isExplicitLoginPath =
        typeof window !== "undefined" &&
        (window.location.pathname.startsWith("/login") ||
          window.location.pathname.startsWith("/register"));
      const triggerSpotlight =
        authenticated && !state.isAuthenticated && (state.isAuthInitialized || isExplicitLoginPath);

      return {
        isAuthenticated: authenticated,
        isAuthInitialized: true,
        activeOrganizationId: nextOrgId,
        activeProjectId: orgChanged ? "" : state.activeProjectId,
        helpSpotlightPending: triggerSpotlight ? true : state.helpSpotlightPending,
      };
    });
  },
  setAuthInitialized: (initialized) => {
    set({ isAuthInitialized: initialized });
  },
  recordRecentItem: (item) => {
    if (!item.organizationId || !item.id) return;
    set((state) => {
      const nextEntry: RecentWorkItem = {
        ...item,
        visitedAt: new Date().toISOString(),
      };
      const nextList = [
        nextEntry,
        ...state.recentItems.filter(
          (existing) => !(existing.id === item.id && existing.type === item.type),
        ),
      ].slice(0, 16);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(RECENT_ITEMS_STORAGE_KEY, JSON.stringify(nextList));
        } catch {
          // Ignore quota issues cleanly
        }
      }
      return { recentItems: nextList };
    });
  },
  openGlobalCreate: (action, opts) => {
    set({
      globalCreate: {
        action,
        projectId: opts?.projectId,
        sourceModule: opts?.sourceModule,
        suggestedTitle: opts?.suggestedTitle,
      },
    });
  },
  closeGlobalCreate: () => {
    set({ globalCreate: null });
  },
  setOnboardingOpen: (open) => {
    set({ onboardingOpen: open });
  },
  completeOnboarding: () => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ONBOARDING_COMPLETED_KEY, "true");
    }
    set({ onboardingCompleted: true, onboardingOpen: false });
  },
  consumeHelpSpotlight: () => {
    set({ helpSpotlightPending: false });
  },
  clearAuthSession: () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
      window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    }
    set({
      isAuthenticated: false,
      isAuthInitialized: true,
      activeOrganizationId: "",
      activeProjectId: "",
      globalCreate: null,
      assistantDrawerOpen: false,
      helpSpotlightPending: false,
    });
  },
}));
