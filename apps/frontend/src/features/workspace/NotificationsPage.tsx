import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Notification, NotificationCategory } from "@/types/entities";
import { formatDateTime, formatRelativeTime } from "@/utils/formatters";

const CATEGORIES: Array<"all" | NotificationCategory> = [
  "all",
  "system",
  "documents",
  "research",
  "agents",
  "workflows",
  "team",
];

export default function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeOrganizationId } = useWorkspaceContext();
  const [category, setCategory] = useState<"all" | NotificationCategory>("all");
  const [selected, setSelected] = useState<Notification | null>(null);

  const {
    data: items = [],
    isLoading,
    isError,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.notifications.all(activeOrganizationId),
    queryFn: () => praxiaService.notifications.list(activeOrganizationId),
    enabled: Boolean(activeOrganizationId),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => praxiaService.notifications.markRead(activeOrganizationId, id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.all(activeOrganizationId),
      });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update notification.");
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => praxiaService.notifications.markAllRead(activeOrganizationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.all(activeOrganizationId),
      });
      toast.success("All notifications marked as read.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to mark all read.");
    },
  });

  const filtered = useMemo(
    () => (category === "all" ? items : items.filter((n) => n.category === category)),
    [items, category],
  );

  if (isLoading) return <LoadingState rows={5} />;
  if (isError) {
    return (
      <ErrorState
        title="Unable to load notifications"
        message={loadError instanceof Error ? loadError.message : "Request failed."}
        onRetry={() => void refetch()}
      />
    );
  }

  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Operational alerts for documents, research, agent approvals, workflows, and team updates."
        badge={`${String(unreadCount)} Unread`}
        primaryAction={
          <Button
            variant="outline"
            size="sm"
            disabled={unreadCount === 0 || markAllMutation.isPending}
            onClick={() => {
              markAllMutation.mutate();
            }}
          >
            <CheckCheck className="mr-1.5 size-4" />
            Mark all as read
          </Button>
        }
      />

      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((cat) => (
          <Button
            key={cat}
            size="sm"
            variant={category === cat ? "default" : "outline"}
            className="h-7 px-2.5 text-xs capitalize"
            onClick={() => {
              setCategory(cat);
            }}
          >
            {cat}
          </Button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications in this category"
          description="Operational alerts and workflow approval requests will appear here."
        />
      ) : (
        <div className="space-y-2">
          {filtered.map((item) => (
            <Card
              key={item.id}
              className={`cursor-pointer border-border shadow-none transition-colors hover:bg-muted/30 ${
                !item.isRead ? "border-l-4 border-l-primary" : ""
              }`}
              onClick={() => {
                setSelected(item);
                if (!item.isRead) markReadMutation.mutate(item.id);
              }}
            >
              <CardContent className="flex flex-col justify-between gap-2 p-4 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{item.title}</span>
                    <Badge variant="secondary" className="text-[10px] capitalize">
                      {item.category}
                    </Badge>
                    {!item.isRead ? (
                      <Badge variant="default" className="text-[10px]">
                        New
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">{item.body}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {formatRelativeTime(item.createdAt)}
                  </span>
                  {!item.isRead ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        markReadMutation.mutate(item.id);
                      }}
                    >
                      Mark read
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent>
          {selected ? (
            <div className="space-y-4">
              <SheetHeader>
                <Badge variant="secondary" className="w-fit capitalize">
                  {selected.category}
                </Badge>
                <SheetTitle>{selected.title}</SheetTitle>
                <SheetDescription>{formatDateTime(selected.createdAt)}</SheetDescription>
              </SheetHeader>
              <p className="text-sm text-foreground">{selected.body}</p>
              <div className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                {selected.details}
              </div>
              {selected.actionRoute ? (
                <Button
                  size="sm"
                  onClick={() => {
                    const route = selected.actionRoute ?? "/dashboard";
                    setSelected(null);
                    void navigate(route);
                  }}
                >
                  Open related module
                </Button>
              ) : null}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
