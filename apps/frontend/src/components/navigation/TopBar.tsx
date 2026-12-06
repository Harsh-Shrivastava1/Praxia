import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, FolderKanban, LogOut, Menu, Search, Settings, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { GlobalCreateMenu } from "@/components/navigation/GlobalCreateMenu";
import { GlobalSearchDialog } from "@/components/navigation/GlobalSearchDialog";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useResolvedBreadcrumbs } from "@/hooks/useResolvedBreadcrumbs";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import { formatRelativeTime } from "@/utils/formatters";

export function TopBar() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeOrganizationId } = useWorkspaceContext();
  const { activeProject, routeProjectId, setActiveProjectId } = useActiveProjectContext();
  const breadcrumbs = useResolvedBreadcrumbs();

  const setMobileSidebarOpen = useAppStore((s) => s.setMobileSidebarOpen);
  const setAssistantDrawerOpen = useAppStore((s) => s.setAssistantDrawerOpen);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const clearAuthSession = useAppStore((s) => s.clearAuthSession);

  const [searchOpen, setSearchOpen] = useState(false);

  const { data: user } = useQuery({
    queryKey: ["current-user"],
    queryFn: praxiaService.user.getProfile,
    enabled: isAuthenticated,
  });

  const { data: notifications = [] } = useQuery({
    queryKey: queryKeys.notifications.all(activeOrganizationId),
    queryFn: () => praxiaService.notifications.list(activeOrganizationId),
    enabled: isAuthenticated && Boolean(activeOrganizationId),
  });

  const markAllMutation = useMutation({
    mutationFn: () => praxiaService.notifications.markAllRead(activeOrganizationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.all(activeOrganizationId),
      });
    },
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const initials = (user?.fullName ?? "EV")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <header className="sticky top-0 z-20 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 sm:px-4 lg:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            variant="ghost"
            size="icon"
            data-spotlight-target="mobile-nav-trigger"
            aria-label="Open navigation menu"
            className="lg:hidden"
            onClick={() => {
              setMobileSidebarOpen(true);
            }}
          >
            <Menu className="size-4" />
          </Button>

          <Breadcrumbs items={breadcrumbs} className="hidden md:block" />

          {activeProject ? (
            <div className="hidden items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] sm:inline-flex">
              <FolderKanban className="size-3 text-primary" />
              <Link
                to={`/projects/${activeProject.id}`}
                className="max-w-[130px] truncate font-medium text-foreground hover:underline"
              >
                {activeProject.name}
              </Link>
              {!routeProjectId ? (
                <button
                  type="button"
                  aria-label="Clear active project filter"
                  onClick={() => {
                    setActiveProjectId("");
                  }}
                  className="ml-0.5 rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-2.5" />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <GlobalCreateMenu />

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchOpen(true);
            }}
            className="h-8 gap-1.5 border-border bg-background px-2.5 text-xs font-normal text-muted-foreground"
            aria-label="Search workspace"
          >
            <Search className="size-3.5" />
            <span className="hidden lg:inline">Search...</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setAssistantDrawerOpen(true);
            }}
            className="h-8 gap-1.5 border-primary/25 bg-primary/5 px-2.5 text-xs font-medium text-primary hover:bg-primary/10"
            aria-label="Open Ask Praxia AI assistant"
          >
            <Sparkles className="size-3.5" />
            <span className="hidden sm:inline">Ask AI</span>
          </Button>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" className="relative size-8" aria-label="Notifications">
                <Bell className="size-4" />
                {unreadCount > 0 ? (
                  <span className="absolute top-1 right-1 flex size-2 rounded-full bg-primary" />
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 p-0">
              <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
                <span className="text-xs font-semibold">
                  Notifications ({unreadCount} unread)
                </span>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      markAllMutation.mutate();
                    }}
                    className="text-[11px] font-medium text-primary hover:underline"
                  >
                    Mark all read
                  </button>
                ) : null}
              </div>
              <div className="max-h-72 divide-y divide-border overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                    You have no notifications right now.
                  </div>
                ) : (
                  notifications.slice(0, 5).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        void navigate(n.actionRoute ?? "/notifications");
                      }}
                      className="flex w-full flex-col gap-0.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-foreground">
                          {n.title}
                        </span>
                        {!n.isRead ? <span className="size-1.5 shrink-0 rounded-full bg-primary" /> : null}
                      </div>
                      <p className="line-clamp-2 text-[11px] text-muted-foreground">{n.body}</p>
                      <span className="text-[10px] text-muted-foreground">
                        {formatRelativeTime(n.createdAt)}
                      </span>
                    </button>
                  ))
                )}
              </div>
              <div className="border-t border-border p-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-xs"
                  onClick={() => {
                    void navigate("/notifications");
                  }}
                >
                  View all notifications
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8 rounded-full" aria-label="User menu">
                <Avatar className="size-7 border border-border">
                  <AvatarFallback className="bg-muted text-[11px] font-medium">
                    {initials}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel>
                <div className="text-xs font-medium">{user?.fullName ?? "Praxia User"}</div>
                <div className="text-[11px] font-normal text-muted-foreground">
                  {user?.email ?? "Authenticated"}
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  void navigate("/settings");
                }}
              >
                <Settings className="mr-2 size-4" />
                Settings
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
      </header>

      <GlobalSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
