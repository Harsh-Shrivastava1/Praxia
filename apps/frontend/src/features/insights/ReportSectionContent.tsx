import { SmartChartRenderer } from "@/components/charts/SmartChartRenderer";
import type { ReportSection, SmartChartSpec } from "@/types/entities";

interface KpiMetaItem {
  label?: string;
  value?: string;
  sublabel?: string;
}

interface TableMetaItem {
  title?: string;
  columns?: string[];
  rows?: unknown[][];
}

export function ReportSectionContent({ section }: { section: ReportSection }) {
  const meta = section.metadata ?? {};
  const kpis = Array.isArray(meta.kpis) ? (meta.kpis as KpiMetaItem[]) : [];
  const tables = Array.isArray(meta.tables) ? (meta.tables as TableMetaItem[]) : [];
  const charts = Array.isArray(meta.charts) ? (meta.charts as SmartChartSpec[]) : [];

  return (
    <div className="space-y-2.5">
      {kpis.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {kpis.slice(0, 6).map((kpi, idx) => (
            <div
              key={`${kpi.label ?? "kpi"}-${String(idx)}`}
              className="rounded-md border border-border bg-card px-3 py-2"
            >
              <div className="text-[11px] text-muted-foreground">{kpi.label ?? "Metric"}</div>
              <div className="text-sm font-semibold tabular-nums text-foreground">
                {kpi.value ?? "—"}
              </div>
              {kpi.sublabel ? (
                <div className="truncate text-[10px] text-muted-foreground">{kpi.sublabel}</div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
        {section.content}
      </p>

      {tables.length > 0 ? (
        <div className="space-y-3 pt-1">
          {tables.slice(0, 2).map((tbl, tIdx) => {
            const cols = Array.isArray(tbl.columns) ? tbl.columns : [];
            const rows = Array.isArray(tbl.rows) ? tbl.rows : [];
            if (cols.length === 0 || rows.length === 0) return null;
            return (
              <div
                key={`${tbl.title ?? "table"}-${String(tIdx)}`}
                className="overflow-x-auto rounded-md border border-border bg-background"
              >
                {tbl.title ? (
                  <div className="border-b border-border bg-muted/30 px-3 py-1.5 text-[11px] font-medium text-foreground">
                    {tbl.title}
                  </div>
                ) : null}
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-border bg-muted/20 text-muted-foreground">
                    <tr>
                      {cols.map((col, cIdx) => (
                        <th key={`${col}-${String(cIdx)}`} className="px-2.5 py-1.5 font-medium">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {rows.slice(0, 8).map((row, rIdx) => (
                      <tr key={String(rIdx)}>
                        {cols.map((_, cIdx) => (
                          <td key={String(cIdx)} className="px-2.5 py-1.5 tabular-nums text-foreground">
                            {row[cIdx] === null || row[cIdx] === undefined
                              ? "—"
                              : typeof row[cIdx] === "string" ||
                                  typeof row[cIdx] === "number" ||
                                  typeof row[cIdx] === "boolean"
                                ? String(row[cIdx])
                                : JSON.stringify(row[cIdx])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      ) : null}

      {charts.length > 0 ? (
        <div className="grid gap-3 pt-1 md:grid-cols-2">
          {charts.slice(0, 4).map((chart, cIdx) => (
            <SmartChartRenderer key={`${chart.title ?? "chart"}-${String(cIdx)}`} spec={chart} height={220} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
