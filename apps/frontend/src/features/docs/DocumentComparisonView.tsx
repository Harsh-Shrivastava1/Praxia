import { useMutation } from "@tanstack/react-query";
import { AlertCircle, GitCompare } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Document, DocumentComparison } from "@/types/entities";

interface DocumentComparisonViewProps {
  organizationId: string;
  documents: Document[];
}

export function DocumentComparisonView({
  organizationId,
  documents,
}: DocumentComparisonViewProps) {
  const [leftId, setLeftId] = useState(documents[0]?.id ?? "");
  const [rightId, setRightId] = useState(documents[1]?.id ?? "");
  const [comparison, setComparison] = useState<DocumentComparison | null>(null);

  useEffect(() => {
    if (documents.length === 0) return;
    if (!leftId || !documents.some((d) => d.id === leftId)) {
      setLeftId(documents[0]?.id ?? "");
    }
    if (!rightId || !documents.some((d) => d.id === rightId) || rightId === leftId) {
      const nextRight = documents.find((d) => d.id !== (leftId || documents[0]?.id));
      setRightId(nextRight?.id ?? "");
    }
  }, [documents, leftId, rightId]);

  const compareMutation = useMutation({
    mutationFn: () => praxiaService.docs.compare(organizationId, leftId, rightId),
    onSuccess: (result) => {
      setComparison(result);
    },
  });

  const leftDoc = documents.find((d) => d.id === leftId);
  const rightDoc = documents.find((d) => d.id === rightId);

  return (
    <div className="space-y-4">
      <Card className="border-border shadow-none">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Document Comparison</CardTitle>
              <CardDescription className="text-xs">
                Select two documents to compare clauses, differences, and shared themes.
              </CardDescription>
            </div>
            <Badge variant="outline" className="text-[11px] font-normal">
              Document Comparison
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1">
            <label className="text-xs font-medium">Baseline Document</label>
            <Select value={leftId} onValueChange={setLeftId}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Choose left document" />
              </SelectTrigger>
              <SelectContent>
                {documents.map((doc) => (
                  <SelectItem key={doc.id} value={doc.id}>
                    {doc.filename}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 space-y-1">
            <label className="text-xs font-medium">Comparison Document</label>
            <Select value={rightId} onValueChange={setRightId}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Choose right document" />
              </SelectTrigger>
              <SelectContent>
                {documents.map((doc) => (
                  <SelectItem key={doc.id} value={doc.id}>
                    {doc.filename}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            size="sm"
            disabled={!leftId || !rightId || leftId === rightId || compareMutation.isPending}
            onClick={() => {
              compareMutation.mutate();
            }}
          >
            <GitCompare className="mr-1.5 size-4" />
            {compareMutation.isPending ? "Comparing..." : "Compare"}
          </Button>
        </CardContent>
      </Card>

      {compareMutation.isError ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription className="text-xs">
            {compareMutation.error instanceof Error
              ? compareMutation.error.message
              : "Document comparison failed."}
          </AlertDescription>
        </Alert>
      ) : null}

      {comparison ? (
        <div className="space-y-4">
          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">
                {comparison.isDemoResponse ? "Summary of Changes (Demo)" : "Summary of Changes"}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {comparison.summaryOfChanges}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="border-border shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Key Differences</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {comparison.differences.map((diff, idx) => (
                  <div
                    key={`${diff.topic}-${String(idx)}`}
                    className="space-y-2 rounded-md border border-border bg-muted/20 p-3 text-xs"
                  >
                    <div className="font-semibold text-foreground">{diff.topic}</div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="rounded border border-border bg-card p-2">
                        <div className="mb-1 text-[10px] font-medium uppercase text-muted-foreground">
                          {leftDoc?.filename}
                        </div>
                        <p className="text-muted-foreground">{diff.leftText}</p>
                      </div>
                      <div className="rounded border border-border bg-card p-2">
                        <div className="mb-1 text-[10px] font-medium uppercase text-muted-foreground">
                          {rightDoc?.filename}
                        </div>
                        <p className="text-muted-foreground">{diff.rightText}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="border-border shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Similarities</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                  {comparison.similarities.map((sim, idx) => (
                    <li key={`${sim}-${String(idx)}`}>{sim}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
