import type { DatasetColumn, DatasetRow } from "@/types/entities";

export interface NumericStatsSummary {
  columnName: string;
  count: number;
  missing: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  stdDev: number;
}

export interface HistogramBin {
  range: string;
  count: number;
}

export function computeNumericColumnStats(
  rows: DatasetRow[],
  columnName: string,
): NumericStatsSummary | null {
  const values: number[] = [];
  let missing = 0;

  for (const row of rows) {
    const raw = row[columnName];
    if (raw === null || raw === undefined || raw === "") {
      missing += 1;
      continue;
    }
    const num = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(num)) {
      values.push(num);
    }
  }

  if (values.length === 0) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / count;
  const mid = Math.floor(count / 2);
  const median =
    count % 2 === 0
      ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
      : (sorted[mid] ?? 0);
  const min = sorted[0] ?? 0;
  const max = sorted[count - 1] ?? 0;
  const variance = sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / count;
  const stdDev = Math.sqrt(variance);

  return {
    columnName,
    count,
    missing,
    mean,
    median,
    min,
    max,
    stdDev,
  };
}

export function buildHistogramBins(
  rows: DatasetRow[],
  columnName: string,
  binCount = 6,
): HistogramBin[] {
  const values: number[] = [];
  for (const row of rows) {
    const raw = row[columnName];
    if (raw === null || raw === undefined || raw === "") continue;
    const num = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(num)) values.push(num);
  }
  if (values.length === 0) return [];

  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) {
    return [{ range: String(min), count: values.length }];
  }

  const step = (max - min) / binCount;
  const counts = Array.from({ length: binCount }, () => 0);

  for (const val of values) {
    const rawIdx = Math.floor((val - min) / step);
    const idx = Math.min(Math.max(rawIdx, 0), binCount - 1);
    counts[idx] = (counts[idx] ?? 0) + 1;
  }

  return counts.map((count, i) => {
    const start = min + i * step;
    const end = min + (i + 1) * step;
    return {
      range: `${start.toFixed(0)}–${end.toFixed(0)}`,
      count,
    };
  });
}

export function parseCsvPreview(csvText: string, maxRows = 100): {
  columns: DatasetColumn[];
  rows: DatasetRow[];
  totalRows: number;
  duplicateCount: number;
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return { columns: [], rows: [], totalRows: 0, duplicateCount: 0 };
  }

  const splitCsvLine = (line: string): string[] => {
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else if (ch !== undefined) {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitCsvLine(lines[0] ?? "").map((h, idx) =>
    h.length > 0 ? h : `column_${String(idx + 1)}`,
  );
  const dataLines = lines.slice(1);
  const seenSignatures = new Set<string>();
  let duplicateCount = 0;

  const parsedRows: DatasetRow[] = [];
  for (const line of dataLines) {
    if (seenSignatures.has(line)) duplicateCount += 1;
    seenSignatures.add(line);

    if (parsedRows.length >= maxRows) continue;
    const values = splitCsvLine(line);
    const row: DatasetRow = {};
    headers.forEach((header, idx) => {
      const raw = values[idx] ?? "";
      if (raw === "") {
        row[header] = null;
      } else {
        const asNumber = Number(raw);
        row[header] = Number.isFinite(asNumber) ? asNumber : raw;
      }
    });
    parsedRows.push(row);
  }

  const columns: DatasetColumn[] = headers.map((name) => {
    const nonNullValues = parsedRows
      .map((r) => r[name])
      .filter((v): v is string | number | boolean => v !== null && v !== undefined);
    const missingCount = parsedRows.length - nonNullValues.length;
    const isNumeric =
      nonNullValues.length > 0 && nonNullValues.every((v) => typeof v === "number");
    const uniqueCount = new Set(nonNullValues.map((v) => String(v))).size;
    const stats = isNumeric ? computeNumericColumnStats(parsedRows, name) : null;

    return {
      name,
      inferredType: isNumeric ? "number" : "string",
      missingCount,
      invalidCount: 0,
      uniqueCount,
      ...(stats
        ? {
            mean: stats.mean,
            median: stats.median,
            min: stats.min,
            max: stats.max,
            stdDev: stats.stdDev,
          }
        : {}),
    };
  });

  return {
    columns,
    rows: parsedRows,
    totalRows: dataLines.length,
    duplicateCount,
  };
}
