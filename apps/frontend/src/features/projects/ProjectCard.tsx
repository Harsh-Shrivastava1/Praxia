import {
  Archive,
  Bot,
  Compass,
  Database,
  FileText,
  FolderOpen,
  MoreHorizontal,
  Trash2,
  Workflow,
} from "lucide-react";
import { Link } from "react-router";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Member, Project } from "@/types/entities";
import { formatRelativeTime } from "@/utils/formatters";

interface ProjectCardProps {
  project: Project;
  members: Member[];
  canWrite: boolean;
  onArchive: (project: Project) => void;
  onDelete: (project: Project) => void;
  onOpen: (projectId: string) => void;
}

export function ProjectCard({
  project,
  members,
  canWrite,
  onArchive,
  onDelete,
  onOpen,
}: ProjectCardProps) {
  const assignedMembers = members.filter((m) => project.memberIds.includes(m.userId));

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <Card className="flex flex-col justify-between border-border shadow-none transition-colors hover:border-zinc-300">
          <CardHeader className="space-y-2 pb-3">
            <div className="flex items-start justify-between gap-2">
              <Link
                to={`/projects/${project.id}`}
                className="flex min-w-0 items-center gap-2 hover:underline"
              >
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: project.color }}
                />
                <span className="truncate text-sm font-semibold text-foreground">
                  {project.name}
                </span>
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 shrink-0"
                    aria-label={`Actions for ${project.name}`}
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => {
                      onOpen(project.id);
                    }}
                  >
                    <FolderOpen className="mr-2 size-4" />
                    Open project
                  </DropdownMenuItem>
                  {canWrite ? (
                    <>
                      <DropdownMenuItem
                        onClick={() => {
                          onArchive(project);
                        }}
                      >
                        <Archive className="mr-2 size-4" />
                        {project.status === "archived" ? "Restore active" : "Archive project"}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => {
                          onDelete(project);
                        }}
                        className="text-destructive focus:text-destructive"
                      >
                        <Trash2 className="mr-2 size-4" />
                        Delete project
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={project.status} />
              <span className="text-[11px] text-muted-foreground capitalize">
                {project.visibility} access
              </span>
            </div>
            <p className="line-clamp-2 text-xs text-muted-foreground">{project.description}</p>
          </CardHeader>

          <CardContent className="pb-3">
            <div className="grid grid-cols-5 gap-1.5 rounded-md border border-border bg-muted/30 p-2 text-center text-[11px] text-muted-foreground">
              <div className="flex flex-col items-center gap-0.5" title="Documents">
                <FileText className="size-3.5" />
                <span className="font-medium text-foreground tabular-nums">
                  {project.documentCount}
                </span>
              </div>
              <div className="flex flex-col items-center gap-0.5" title="Datasets">
                <Database className="size-3.5" />
                <span className="font-medium text-foreground tabular-nums">
                  {project.datasetCount}
                </span>
              </div>
              <div className="flex flex-col items-center gap-0.5" title="Research">
                <Compass className="size-3.5" />
                <span className="font-medium text-foreground tabular-nums">
                  {project.researchCount}
                </span>
              </div>
              <div className="flex flex-col items-center gap-0.5" title="Agents">
                <Bot className="size-3.5" />
                <span className="font-medium text-foreground tabular-nums">
                  {project.agentCount}
                </span>
              </div>
              <div className="flex flex-col items-center gap-0.5" title="Workflows">
                <Workflow className="size-3.5" />
                <span className="font-medium text-foreground tabular-nums">
                  {project.workflowCount}
                </span>
              </div>
            </div>
          </CardContent>

          <CardFooter className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <div className="flex -space-x-1.5">
                {assignedMembers.slice(0, 3).map((member) => {
                  const initials = member.name
                    .split(" ")
                    .map((p) => p[0])
                    .join("")
                    .slice(0, 2);
                  return (
                    <Avatar key={member.id} className="size-6 border border-background">
                      <AvatarFallback className="bg-muted text-[10px] font-medium">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                  );
                })}
              </div>
              <span className="truncate text-[11px]">{project.ownerName}</span>
            </div>
            <span className="shrink-0 text-[11px]">{formatRelativeTime(project.updatedAt)}</span>
          </CardFooter>
        </Card>
      </ContextMenuTrigger>

      <ContextMenuContent>
        <ContextMenuItem
          onClick={() => {
            onOpen(project.id);
          }}
        >
          Open project
        </ContextMenuItem>
        {canWrite ? (
          <>
            <ContextMenuItem
              onClick={() => {
                onArchive(project);
              }}
            >
              {project.status === "archived" ? "Restore active" : "Archive project"}
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() => {
                onDelete(project);
              }}
              className="text-destructive focus:text-destructive"
            >
              Delete project
            </ContextMenuItem>
          </>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
