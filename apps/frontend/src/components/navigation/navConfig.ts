import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  CheckSquare,
  Compass,
  Database,
  FileText,
  FolderKanban,
  LayoutDashboard,
  type LucideIcon,
  Users,
  Workflow,
} from "lucide-react";

export interface NavItemConfig {
  id: string;
  label: string;
  to: string;
  icon: LucideIcon;
  matchPrefixes?: string[];
}

export interface NavGroupConfig {
  id: string;
  label: string;
  items: NavItemConfig[];
}

export const NAV_GROUPS: NavGroupConfig[] = [
  {
    id: "home",
    label: "Home",
    items: [
      { id: "overview", label: "Overview", to: "/dashboard", icon: LayoutDashboard },
      { id: "my-work", label: "My Work", to: "/my-work", icon: CheckSquare },
      { id: "projects", label: "Projects", to: "/projects", icon: FolderKanban },
    ],
  },
  {
    id: "workspace",
    label: "Workspace",
    items: [
      { id: "docs", label: "Documents", to: "/docs", icon: FileText },
      { id: "data", label: "Data", to: "/data", icon: Database },
      { id: "research", label: "Research", to: "/research", icon: Compass },
    ],
  },
  {
    id: "automation",
    label: "Automation",
    items: [
      { id: "agents", label: "AI Agents", to: "/agents", icon: Bot },
      { id: "flow", label: "Workflows", to: "/flow", icon: Workflow },
    ],
  },
  {
    id: "outputs",
    label: "Outputs",
    items: [
      { id: "insights", label: "Reports & Dashboards", to: "/insights", icon: BarChart3 },
    ],
  },
  {
    id: "management",
    label: "Management",
    items: [
      { id: "activity", label: "Activity", to: "/activity", icon: Activity },
      { id: "team", label: "Team", to: "/team", icon: Users, matchPrefixes: ["/team", "/workspace"] },
      { id: "notifications", label: "Notifications", to: "/notifications", icon: Bell },
    ],
  },
];

export const ROUTE_TITLES: Record<string, string> = {
  dashboard: "Overview",
  "my-work": "My Work",
  projects: "Projects",
  assistant: "AI Assistant",
  docs: "Documents",
  data: "Data",
  research: "Research",
  agents: "AI Agents",
  flow: "Workflows",
  builder: "Visual Canvas",
  insights: "Reports & Dashboards",
  activity: "Activity",
  team: "Team",
  workspace: "Workspace",
  notifications: "Notifications",
  settings: "Settings",
};
