import { Download } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip as RechartsTooltip,
  Treemap,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import type { SmartChartSpec } from "@/types/entities";

const PALETTE = [
  "#1d4ed8",
  "#0f766e",
  "#475569",
  "#d97706",
  "#6366f1",
  "#0284c7",
  "#059669",
  "#7c3aed",
];

function formatCompact(val: unknown): string {
  if (typeof val !== "number" || !Number.isFinite(val)) {
    if (val === null || val === undefined) return "";
    if (typeof val === "string" || typeof val === "boolean") return String(val);
    return JSON.stringify(val);
  }
  return new Intl.NumberFormat(undefined, {
    notation: Math.abs(val) >= 10000 ? "compact" : "standard",
    maximumFractionDigits: 2,
  }).format(val);
}

interface SmartChartRendererProps {
  spec: SmartChartSpec;
  height?: number;
  onExport?: (fmt: "png" | "svg" | "csv") => void;
}

export function SmartChartRenderer({
  spec,
  height = 320,
  onExport,
}: SmartChartRendererProps) {
  const kind = (spec.chart_type || "bar").toLowerCase();
  const series = spec.series;
  const xKey = spec.x_key || "name";
  const yKey = spec.y_key || "value";
  const seriesKeys = spec.series_keys?.length ? spec.series_keys : [yKey];

  return (
    <div className="space-y-2.5 rounded-lg border border-border bg-card p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          {spec.title ? (
            <h4 className="text-sm font-semibold text-foreground">{spec.title}</h4>
          ) : null}
          {spec.subtitle ? (
            <p className="text-[11px] text-muted-foreground">{spec.subtitle}</p>
          ) : null}
        </div>
        {onExport ? (
          <div className="flex items-center gap-1">
            {(["png", "svg", "csv"] as const).map((fmt) => (
              <Button
                key={fmt}
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-[11px] uppercase"
                onClick={() => {
                  onExport(fmt);
                }}
              >
                <Download className="mr-1 size-3" />
                {fmt}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      {series.length === 0 ? (
        <div className="flex h-48 items-center justify-center rounded border border-dashed border-border text-xs text-muted-foreground">
          No chart data points available for selected columns.
        </div>
      ) : kind === "heatmap" && spec.columns ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                <th className="border border-border bg-muted/40 px-2 py-1 text-left font-medium">
                  Column
                </th>
                {spec.columns.map((c) => (
                  <th key={c} className="border border-border bg-muted/40 px-2 py-1 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {series.map((row, ri) => (
                <tr key={ri}>
                  <td className="border border-border bg-muted/20 px-2 py-1 font-mono font-medium">
                    {String(row.row ?? "")}
                  </td>
                  {spec.columns?.map((c) => {
                    const raw = Number(row[c] ?? 0);
                    const alpha = Math.min(0.85, Math.max(0.08, Math.abs(raw) * 0.75));
                    const bg =
                      raw >= 0
                        ? `rgba(29, 78, 216, ${String(alpha)})`
                        : `rgba(220, 38, 38, ${String(alpha)})`;
                    return (
                      <td
                        key={c}
                        style={{
                          backgroundColor: bg,
                          color: Math.abs(raw) > 0.52 ? "#ffffff" : "#09090b",
                        }}
                        className="border border-border px-2 py-1 text-center font-mono tabular-nums"
                      >
                        {raw.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : kind === "boxplot" ? (
        <div className="overflow-x-auto rounded border border-border">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left">
                <th className="px-3 py-2 font-medium">Group</th>
                <th className="px-3 py-2 text-right font-medium">Min</th>
                <th className="px-3 py-2 text-right font-medium">Q1 (25%)</th>
                <th className="px-3 py-2 text-right font-medium">Median</th>
                <th className="px-3 py-2 text-right font-medium">Q3 (75%)</th>
                <th className="px-3 py-2 text-right font-medium">Max</th>
                <th className="px-3 py-2 text-right font-medium">Records</th>
              </tr>
            </thead>
            <tbody>
              {series.map((r, i) => (
                <tr key={i} className="border-b border-border/60 last:border-0">
                  <td className="px-3 py-1.5 font-medium">{String(r.name ?? "")}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatCompact(r.min)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatCompact(r.q1)}</td>
                  <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-primary">
                    {formatCompact(r.median)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatCompact(r.q3)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatCompact(r.max)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatCompact(r.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ height }} className="w-full">
          <ResponsiveContainer width="100%" height="100%">
            {kind === "line" || kind === "multi_line" ? (
              <LineChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={formatCompact} tick={{ fontSize: 11 }} />
                <RechartsTooltip />
                <Legend />
                {seriesKeys.map((sk, i) => (
                  <Line
                    key={sk}
                    type="monotone"
                    dataKey={sk}
                    stroke={PALETTE[i % PALETTE.length]}
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                  />
                ))}
              </LineChart>
            ) : kind === "area" || kind === "stacked_area" ? (
              <AreaChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={formatCompact} tick={{ fontSize: 11 }} />
                <RechartsTooltip />
                <Legend />
                {seriesKeys.map((sk, i) => (
                  <Area
                    key={sk}
                    type="monotone"
                    dataKey={sk}
                    stackId={kind === "stacked_area" ? "a" : undefined}
                    stroke={PALETTE[i % PALETTE.length]}
                    fill={PALETTE[i % PALETTE.length]}
                    fillOpacity={0.18}
                  />
                ))}
              </AreaChart>
            ) : kind === "pie" || kind === "donut" ? (
              <PieChart>
                <Pie
                  data={series.slice(0, 8)}
                  dataKey={yKey}
                  nameKey={xKey}
                  cx="50%"
                  cy="50%"
                  innerRadius={kind === "donut" ? 56 : 0}
                  outerRadius={105}
                  label
                >
                  {series.slice(0, 8).map((_, i) => (
                    <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                  ))}
                </Pie>
                <RechartsTooltip />
                <Legend />
              </PieChart>
            ) : kind === "treemap" ? (
              <Treemap
                data={series}
                dataKey={yKey}
                nameKey={xKey}
                stroke="#ffffff"
                fill="#1d4ed8"
              />
            ) : kind === "scatter" || kind === "bubble" ? (
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis type="number" dataKey={xKey} name={xKey} tick={{ fontSize: 11 }} />
                <YAxis type="number" dataKey={yKey} name={yKey} tick={{ fontSize: 11 }} />
                {kind === "bubble" && spec.z_key ? (
                  <ZAxis type="number" dataKey={spec.z_key} range={[40, 420]} name={spec.z_key} />
                ) : null}
                <RechartsTooltip cursor={{ strokeDasharray: "3 3" }} />
                <Legend />
                <Scatter name={`${xKey} vs ${yKey}`} data={series} fill="#1d4ed8" />
              </ScatterChart>
            ) : kind === "radar" ? (
              <RadarChart data={series.slice(0, 10)}>
                <PolarGrid />
                <PolarAngleAxis dataKey={xKey} tick={{ fontSize: 11 }} />
                <Radar dataKey={yKey} stroke="#1d4ed8" fill="#1d4ed8" fillOpacity={0.25} />
                <RechartsTooltip />
              </RadarChart>
            ) : kind === "pareto" ? (
              <ComposedChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tickFormatter={formatCompact} tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <RechartsTooltip />
                <Legend />
                <Bar yAxisId="left" dataKey={yKey} fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey={spec.secondary_y_key || "cumulative_pct"}
                  stroke="#d97706"
                  strokeWidth={2}
                />
              </ComposedChart>
            ) : kind === "horizontal_bar" || kind === "funnel" ? (
              <BarChart data={series} layout="vertical" margin={{ left: 30, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis type="number" tickFormatter={formatCompact} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey={xKey} width={115} tick={{ fontSize: 11 }} />
                <RechartsTooltip />
                <Bar dataKey={yKey} fill="#1d4ed8" radius={[0, 4, 4, 0]} />
              </BarChart>
            ) : (
              <BarChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={formatCompact} tick={{ fontSize: 11 }} />
                <RechartsTooltip />
                <Legend />
                {seriesKeys.map((sk, i) => (
                  <Bar
                    key={sk}
                    dataKey={sk}
                    stackId={
                      kind === "stacked_bar" || kind === "stacked_pct" ? "s" : undefined
                    }
                    fill={PALETTE[i % PALETTE.length]}
                    radius={[4, 4, 0, 0]}
                  />
                ))}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
