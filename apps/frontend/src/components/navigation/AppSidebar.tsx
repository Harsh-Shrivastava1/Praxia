import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  HelpCircle,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  User as UserIcon,
} from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { NAV_GROUPS } from "@/components/navigation/navConfig";
import { PraxiaHelpGuideDialog } from "@/components/navigation/PraxiaHelpGuideDialog";
import { WorkspaceSwitcher } from "@/components/navigation/WorkspaceSwitcher";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";

function SidebarContent({
  collapsed,
  onNavigateItem,
}: {
  collapsed: boolean;
  onNavigateItem?: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const clearAuthSession = useAppStore((s) => s.clearAuthSession);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);
  const queryClient = useQueryClient();

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    home: true,
    workspace: true,
    automation: true,
    outputs: true,
    management: true,
  });
  const [helpOpen, setHelpOpen] = useState(false);

  const { data: user } = useQuery({
    queryKey: ["current-user"],
    queryFn: praxiaService.user.getProfile,
    enabled: isAuthenticated,
  });

  const isRouteActive = (to: string, prefixes?: string[]) => {
    const checkList = prefixes ?? [to];
    return checkList.some(
      (prefix) => location.pathname === prefix || location.pathname.startsWith(`${prefix}/`),
    );
  };

  const assistantActive = isRouteActive("/assistant");
  const settingsActive = isRouteActive("/settings");

  const initials = (user?.fullName ?? "EV")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      {/* Top: Brand + Collapse + Workspace Switcher + Prominent AI Assistant Entry */}
      <div className="shrink-0 space-y-2.5 border-b border-sidebar-border px-3 py-3">
        <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between")}>
          {!collapsed ? (
            <Link
              to="/dashboard"
              onClick={onNavigateItem}
              className="flex items-center gap-2 font-semibold tracking-tight text-foreground"
            >
              <span className="text-[15px] font-semibold tracking-[-0.02em]">PRAXIA</span>
            </Link>
          ) : null}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                className="hidden size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:inline-flex"
              >
                {collapsed ? (
                  <PanelLeftOpen className="size-4" />
                ) : (
                  <PanelLeftClose className="size-4" />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">
              {collapsed ? "Expand sidebar" : "Collapse sidebar"}
            </TooltipContent>
          </Tooltip>
        </div>

        <WorkspaceSwitcher collapsed={collapsed} />

        {/* Persistent, prominent AI Assistant entry */}
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                to="/assistant"
                onClick={onNavigateItem}
                aria-label="AI Assistant"
                className={cn(
                  "mx-auto flex size-9 items-center justify-center rounded-md border transition-colors",
                  assistantActive
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-primary/25 bg-primary/5 text-primary hover:bg-primary/10",
                )}
              >
                <Sparkles className="size-4" />
              </Link>
            </TooltipTrigger>
            <TooltipContent side="right">AI Assistant</TooltipContent>
          </Tooltip>
        ) : (
          <Link
            to="/assistant"
            onClick={onNavigateItem}
            className={cn(
              "flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
              assistantActive
                ? "border-primary bg-primary/10 text-primary"
                : "border-primary/25 bg-primary/5 text-foreground hover:bg-primary/10",
            )}
          >
            <span className="flex items-center gap-2">
              <Sparkles className="size-3.5 text-primary" />
              <span>AI Assistant</span>
            </span>
            <MessageSquare className="size-3 text-muted-foreground" />
          </Link>
        )}
      </div>

      {/* Main Navigation */}
      <ScrollArea className="min-h-0 flex-1 px-2 py-3">
        <nav aria-label="Primary Sidebar Navigation" className="space-y-3.5">
          {NAV_GROUPS.map((group) => {
            const isOpen = openGroups[group.id] ?? true;

            if (collapsed) {
              return (
                <div key={group.id} className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isRouteActive(item.to, item.matchPrefixes);
                    return (
                      <Tooltip key={item.id}>
                        <TooltipTrigger asChild>
                          <Link
                            to={item.to}
                            onClick={onNavigateItem}
                            aria-label={item.label}
                            className={cn(
                              "mx-auto flex size-9 items-center justify-center rounded-md transition-colors",
                              active
                                ? "bg-muted font-medium text-foreground"
                                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                            )}
                          >
                            <Icon className="size-4" />
                          </Link>
                        </TooltipTrigger>
                        <TooltipContent side="right">{item.label}</TooltipContent>
                      </Tooltip>
                    );
                  })}
                  <Separator className="my-2" />
                </div>
              );
            }

            return (
              <Collapsible
                key={group.id}
                open={isOpen}
                onOpenChange={(next) => {
                  setOpenGroups((prev) => ({ ...prev, [group.id]: next }));
                }}
              >
                <CollapsibleTrigger className="flex w-full items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
                  <span>{group.label}</span>
                  <ChevronDown
                    className={cn("size-3 transition-transform", !isOpen && "-rotate-90")}
                  />
                </CollapsibleTrigger>
                <CollapsibleContent className="mt-0.5 space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isRouteActive(item.to, item.matchPrefixes);
                    return (
                      <Link
                        key={item.id}
                        to={item.to}
                        onClick={onNavigateItem}
                        className={cn(
                          "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                          active
                            ? "bg-muted font-medium text-foreground"
                            : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-4 shrink-0",
                            active ? "text-primary" : "text-muted-foreground",
                          )}
                        />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </nav>
      </ScrollArea>

      {/* Bottom section: Settings, Getting Started / Help, User Account */}
      <div className="shrink-0 space-y-1 border-t border-sidebar-border p-2">
        {!collapsed ? (
          <>
            <Link
              to="/settings"
              onClick={onNavigateItem}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                settingsActive
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <Settings className="size-4" />
              <span>Settings</span>
            </Link>
            <button
              type="button"
              data-spotlight-target="help-quick-guide"
              onClick={() => {
                setHelpOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <HelpCircle className="size-4" />
              <span>Help & quick guide</span>
            </button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-1 pb-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  to="/settings"
                  onClick={onNavigateItem}
                  aria-label="Settings"
                  className={cn(
                    "flex size-8 items-center justify-center rounded-md transition-colors",
                    settingsActive
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Settings className="size-4" />
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">Settings</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-spotlight-target="help-quick-guide"
                  aria-label="Help & quick guide"
                  onClick={() => {
                    setHelpOpen(true);
                  }}
                  className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <HelpCircle className="size-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Help & quick guide</TooltipContent>
            </Tooltip>
          </div>
        )}

        <Separator className="my-1" />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Account menu"
              className={cn(
                "flex w-full items-center gap-2.5 rounded-md p-1.5 text-left transition-colors hover:bg-muted",
                collapsed && "justify-center",
              )}
            >
              <Avatar className="size-7 border border-border">
                <AvatarFallback className="bg-muted text-[11px] font-medium text-foreground">
                  {initials}
                </AvatarFallback>
              </Avatar>
              {!collapsed ? (
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-foreground">
                    {user?.fullName ?? "Praxia User"}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {user?.jobTitle ?? "Member"}
                  </div>
                </div>
              ) : null}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuLabel>
              <div className="text-xs font-medium">{user?.fullName ?? "Praxia User"}</div>
              <div className="text-[11px] font-normal text-muted-foreground">
                {user?.email ?? "Signed In"}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                onNavigateItem?.();
                void navigate("/settings");
              }}
            >
              <UserIcon className="mr-2 size-4" />
              Profile & Settings
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                onNavigateItem?.();
                setOnboardingOpen(true);
              }}
            >
              <Sparkles className="mr-2 size-4" />
              Workspace Getting Started
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                void (async () => {
                  try {
                    await praxiaService.auth.logout();
                  } finally {
                    queryClient.clear();
                    clearAuthSession();
                    toast.info("Signed out.");
                    void navigate("/login");
                  }
                })();
              }}
              className="text-destructive focus:text-destructive"
            >
              <LogOut className="mr-2 size-4" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <PraxiaHelpGuideDialog
        open={helpOpen}
        onOpenChange={setHelpOpen}
        onOpenOnboarding={() => {
          setHelpOpen(false);
          setOnboardingOpen(true);
        }}
      />
    </div>
  );
}

export function AppSidebar() {
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const mobileOpen = useAppStore((s) => s.mobileSidebarOpen);
  const setMobileOpen = useAppStore((s) => s.setMobileSidebarOpen);

  return (
    <>
      <aside
        className={cn(
          "hidden h-full shrink-0 border-r border-sidebar-border bg-sidebar transition-[width] duration-200 lg:block",
          collapsed ? "w-16" : "w-60",
        )}
      >
        <SidebarContent collapsed={collapsed} />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Praxia Navigation</SheetTitle>
          </SheetHeader>
          <SidebarContent
            collapsed={false}
            onNavigateItem={() => {
              setMobileOpen(false);
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
