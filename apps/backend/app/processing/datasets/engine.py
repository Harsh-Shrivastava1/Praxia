"""Deterministic DuckDB & Pandas analytical engine, chart intelligence, PNG/SVG rendering."""

from __future__ import annotations

import html
import io
import re
import time
from typing import Any

import duckdb
import numpy as np
import pandas as pd
from PIL import Image, ImageDraw, ImageFont

from app.core.exceptions.errors import ValidationFailedError
from app.processing.datasets.profiler import _json_cell, _safe_float, profile_dataframe

SUPPORTED_CHART_TYPES: frozenset[str] = frozenset(
    {
        "bar",
        "horizontal_bar",
        "grouped_bar",
        "stacked_bar",
        "stacked_pct",
        "pie",
        "donut",
        "treemap",
        "line",
        "area",
        "stacked_area",
        "multi_line",
        "scatter",
        "bubble",
        "heatmap",
        "histogram",
        "boxplot",
        "waterfall",
        "funnel",
        "pareto",
        "radar",
        "kpi_cards",
        "ranking_table",
    }
)

PALETTE = [
    "#1d4ed8",  # Primary blue
    "#0f766e",  # Teal
    "#475569",  # Slate
    "#d97706",  # Amber
    "#6366f1",  # Indigo
    "#0284c7",  # Sky
    "#059669",  # Emerald
    "#7c3aed",  # Violet
]


def _quote_ident(col_name: str, allowed_cols: set[str]) -> str:
    if col_name not in allowed_cols:
        raise ValidationFailedError(f"Column '{col_name}' does not exist in dataset")
    return '"' + col_name.replace('"', '""') + '"'


def _normalize_numeric_col(df: pd.DataFrame, col: str) -> pd.Series:
    s = df[col]
    if pd.api.types.is_numeric_dtype(s):
        return pd.Series(pd.to_numeric(s, errors="coerce"), index=df.index)
    cleaned = s.astype(str).str.replace(r"[$,₹€£%\s]", "", regex=True)
    return pd.Series(pd.to_numeric(cleaned, errors="coerce"), index=df.index)


def _apply_validated_filters(
    df: pd.DataFrame, filters: list[dict[str, Any]] | None
) -> tuple[pd.DataFrame, list[str]]:
    """Safely filter DataFrame via allowlisted operators without executing code."""
    if not filters:
        return df, []
    work = df
    applied_labels: list[str] = []
    allowed = set(df.columns)
    for f in filters:
        col = str(f.get("column", ""))
        op = str(f.get("op", "eq")).lower()
        val = f.get("value")
        if col not in allowed or val is None or val == "":
            continue
        if op == "eq":
            work = work[work[col].astype(str).str.lower() == str(val).lower()]
        elif op == "neq":
            work = work[work[col].astype(str).str.lower() != str(val).lower()]
        elif op == "contains":
            work = work[
                work[col]
                .astype(str)
                .str.lower()
                .str.contains(str(val).lower(), regex=False, na=False)
            ]
        elif op in {"gt", "gte", "lt", "lte"}:
            try:
                num_val = float(val)
            except (TypeError, ValueError) as exc:
                raise ValidationFailedError(
                    f"Filter '{col} {op} {val}' requires numeric value."
                ) from exc
            num_s = _normalize_numeric_col(work, col)
            if op == "gt":
                work = work[num_s > num_val]
            elif op == "gte":
                work = work[num_s >= num_val]
            elif op == "lt":
                work = work[num_s < num_val]
            else:
                work = work[num_s <= num_val]
        else:
            continue
        applied_labels.append(f"{col} {op} {val}")
    return work, applied_labels


def _detect_columns_by_role(df: pd.DataFrame) -> dict[str, list[str]]:
    roles: dict[str, list[str]] = {
        "numeric": [],
        "date": [],
        "categorical": [],
        "boolean": [],
        "revenue": [],
        "profit": [],
        "expense": [],
        "quantity": [],
        "location": [],
        "category": [],
        "product": [],
        "rating": [],
    }
    for col in df.columns:
        low = col.lower()
        s = df[col]
        is_bool = pd.api.types.is_bool_dtype(s) or (
            s.dropna().astype(str).str.lower().isin({"true", "false", "yes", "no"}).mean() > 0.9
            if not s.dropna().empty
            else False
        )
        if is_bool:
            roles["boolean"].append(col)
            continue

        is_num = pd.api.types.is_numeric_dtype(s)
        if not is_num and not s.dropna().empty:
            num_ratio = float(
                pd.to_numeric(
                    s.dropna().astype(str).str.replace(r"[$,₹€£\s]", "", regex=True),
                    errors="coerce",
                )
                .notna()
                .mean()
            )
            is_num = num_ratio >= 0.85

        if is_num:
            roles["numeric"].append(col)
            if any(
                k in low for k in ("net_sales", "revenue", "gross_sales", "sales_inr", "sales_usd")
            ):
                roles["revenue"].append(col)
            if any(k in low for k in ("profit", "ebitda", "net_income")):
                roles["profit"].append(col)
            if any(k in low for k in ("cost", "expense", "spend", "discount_inr")):
                roles["expense"].append(col)
            if any(k in low for k in ("quantity", "qty", "units")):
                roles["quantity"].append(col)
            if any(k in low for k in ("rating", "satisfaction", "score")):
                roles["rating"].append(col)
            continue

        is_date = pd.api.types.is_datetime64_any_dtype(s)
        if (
            not is_date
            and not s.dropna().empty
            and not s.dropna().astype(str).str.fullmatch(r"\d{1,6}").all()
        ):
            dt = pd.to_datetime(s.dropna().head(50), errors="coerce", format="mixed")
            is_date = float(dt.notna().mean()) >= 0.85

        if is_date:
            roles["date"].append(col)
        else:
            roles["categorical"].append(col)
            if any(k in low for k in ("region", "city", "country", "state", "location", "market")):
                roles["location"].append(col)
            if any(k in low for k in ("category", "segment", "channel")):
                roles["category"].append(col)
            if any(k in low for k in ("product", "item", "sku_name")):
                roles["product"].append(col)
    return roles


def build_chart_series(
    df: pd.DataFrame,
    *,
    chart_type: str,
    x_column: str,
    y_column: str | None = None,
    group_column: str | None = None,
    agg: str = "sum",
    bins: int = 12,
    limit: int = 25,
    title: str | None = None,
    subtitle: str | None = None,
) -> dict[str, Any]:
    """Generate validated Recharts-ready & exportable series across 23 visualization types."""
    allowed_cols = set(df.columns)
    kind = chart_type.lower().strip()
    if kind not in SUPPORTED_CHART_TYPES:
        raise ValidationFailedError(f"Unsupported chart type '{chart_type}'")
    if x_column not in allowed_cols:
        raise ValidationFailedError(f"Column '{x_column}' does not exist in dataset")
    if y_column and y_column not in allowed_cols:
        raise ValidationFailedError(f"Column '{y_column}' does not exist in dataset")
    if group_column and group_column not in allowed_cols:
        raise ValidationFailedError(f"Column '{group_column}' does not exist in dataset")

    resolved_title = title or f"{y_column or 'Count'} by {x_column}"

    if kind == "histogram":
        num_s = _normalize_numeric_col(df, x_column).dropna()
        if num_s.empty:
            raise ValidationFailedError(f"Column '{x_column}' has no numeric values for histogram.")
        counts, edges = np.histogram(
            np.asarray(num_s.to_numpy(), dtype=float),
            bins=max(3, min(bins, 30)),
        )
        series = [
            {
                "label": f"{round(float(edges[i]), 2)}-{round(float(edges[i + 1]), 2)}",
                "count": int(counts[i]),
            }
            for i in range(len(counts))
        ]
        return {
            "chart_type": kind,
            "title": title or f"Distribution of {x_column}",
            "subtitle": subtitle or f"{len(num_s)} non-null numeric records",
            "x_key": "label",
            "y_key": "count",
            "series": series,
        }

    if kind == "boxplot":
        target_col = y_column or x_column
        num_s = _normalize_numeric_col(df, target_col)
        if group_column or (y_column and x_column != y_column):
            grp_col = group_column or x_column
            work = pd.DataFrame({grp_col: df[grp_col], "_val": num_s}).dropna()
            box_rows = []
            for grp_val, grp_df in work.groupby(grp_col, sort=False):
                vals = grp_df["_val"]
                if len(vals) < 2:
                    continue
                q1 = _safe_float(vals.quantile(0.25)) or 0.0
                q3 = _safe_float(vals.quantile(0.75)) or 0.0
                box_rows.append(
                    {
                        "name": str(grp_val),
                        "min": _safe_float(vals.min()) or 0.0,
                        "q1": q1,
                        "median": _safe_float(vals.median()) or 0.0,
                        "q3": q3,
                        "max": _safe_float(vals.max()) or 0.0,
                        "count": int(len(vals)),
                    }
                )
                if len(box_rows) >= limit:
                    break
            return {
                "chart_type": "boxplot",
                "title": title or f"{target_col} spread by {grp_col}",
                "subtitle": subtitle or "Minimum, Q1, Median, Q3, and Maximum quartiles",
                "x_key": "name",
                "y_key": "median",
                "series": box_rows,
            }
        clean = num_s.dropna()
        if clean.empty:
            raise ValidationFailedError(f"Column '{target_col}' has no numeric values.")
        return {
            "chart_type": "boxplot",
            "title": title or f"{target_col} Quartile Spread",
            "subtitle": subtitle or f"Overall quartiles across {len(clean)} records",
            "x_key": "name",
            "y_key": "median",
            "series": [
                {
                    "name": target_col,
                    "min": _safe_float(clean.min()) or 0.0,
                    "q1": _safe_float(clean.quantile(0.25)) or 0.0,
                    "median": _safe_float(clean.median()) or 0.0,
                    "q3": _safe_float(clean.quantile(0.75)) or 0.0,
                    "max": _safe_float(clean.max()) or 0.0,
                    "count": int(len(clean)),
                }
            ],
        }

    if kind in {"scatter", "bubble"}:
        if not y_column:
            raise ValidationFailedError(f"{kind.title()} plot requires both x_column and y_column")
        cols_to_pull = [x_column, y_column] + ([group_column] if group_column else [])
        sub = df[cols_to_pull].copy()
        sub[x_column] = _normalize_numeric_col(sub, x_column)
        sub[y_column] = _normalize_numeric_col(sub, y_column)
        if group_column:
            sub[group_column] = _normalize_numeric_col(sub, group_column).fillna(1.0)
        sub = sub.dropna(subset=[x_column, y_column])
        if len(sub) > 300:
            sub = sub.sample(n=300, random_state=42)
        series = []
        for _, r in sub.iterrows():
            pt: dict[str, Any] = {
                x_column: _safe_float(r[x_column]),
                y_column: _safe_float(r[y_column]),
            }
            if group_column:
                pt[group_column] = _safe_float(r[group_column])
            series.append(pt)
        return {
            "chart_type": kind,
            "title": title or f"{y_column} vs {x_column}",
            "subtitle": subtitle or f"Sampled {len(series)} points",
            "x_key": x_column,
            "y_key": y_column,
            "z_key": group_column,
            "series": series,
        }

    if kind == "heatmap":
        num_cols = [
            c for c in df.columns if pd.api.types.is_numeric_dtype(_normalize_numeric_col(df, c))
        ][:10]
        if len(num_cols) < 2:
            raise ValidationFailedError("Heatmap requires at least 2 numeric columns.")
        corr_df = pd.DataFrame({c: _normalize_numeric_col(df, c) for c in num_cols}).corr().round(3)
        series = []
        for r_col in corr_df.columns:
            row_dict: dict[str, Any] = {"row": str(r_col)}
            for c_col in corr_df.columns:
                row_dict[str(c_col)] = _safe_float(corr_df.loc[r_col, c_col], digits=3) or 0.0
            series.append(row_dict)
        return {
            "chart_type": "heatmap",
            "title": title or "Numeric Correlation Matrix",
            "subtitle": subtitle or f"Pearson r across {len(corr_df.columns)} columns",
            "x_key": "row",
            "y_key": "value",
            "columns": [str(c) for c in corr_df.columns],
            "series": series,
        }

    if (
        kind in {"grouped_bar", "stacked_bar", "stacked_pct", "stacked_area", "multi_line"}
        and group_column
    ):
        work = df[[x_column, group_column]].copy()
        val_col = y_column
        if val_col:
            work["_val"] = _normalize_numeric_col(df, val_col)
        else:
            work["_val"] = 1.0
        work = work.dropna(subset=[x_column, group_column, "_val"])
        top_groups = list(
            work.groupby(group_column)["_val"].sum().sort_values(ascending=False).head(6).index
        )
        work = work[work[group_column].isin(top_groups)]
        agg_fn = "mean" if agg == "mean" else "sum"
        piv = work.pivot_table(
            index=x_column,
            columns=group_column,
            values="_val",
            aggfunc=agg_fn,
            fill_value=0.0,
        )
        if kind in {"grouped_bar", "stacked_bar", "stacked_pct"}:
            piv = piv.loc[piv.sum(axis=1).sort_values(ascending=False).head(limit).index]
        else:
            piv = piv.sort_index().head(limit)
        if kind == "stacked_pct":
            row_sums = piv.sum(axis=1).replace(0, np.nan)
            piv = (piv.div(row_sums, axis=0) * 100.0).fillna(0.0)
        series_keys = [str(k) for k in piv.columns]
        series = []
        for idx_val, row in piv.iterrows():
            rec: dict[str, Any] = {x_column: _json_cell(idx_val)}
            for k in piv.columns:
                rec[str(k)] = _safe_float(row[k], digits=2) or 0.0
            series.append(rec)
        return {
            "chart_type": kind,
            "title": resolved_title,
            "subtitle": subtitle or f"Broken down by {group_column}",
            "x_key": x_column,
            "y_key": series_keys[0] if series_keys else "value",
            "series_keys": series_keys,
            "series": series,
        }

    # Single-metric aggregations (bar, horizontal_bar, line, area, pie, donut, pareto, etc.)
    if y_column:
        work = pd.DataFrame(
            {"_grp": df[x_column], "_val": _normalize_numeric_col(df, y_column)}
        ).dropna()
        con = duckdb.connect(":memory:")
        try:
            con.register("t", work)
            if kind in {"line", "area"}:
                if agg == "mean":
                    agg_df = con.execute(
                        "SELECT _grp AS label, AVG(_val) AS val "
                        "FROM t GROUP BY _grp ORDER BY _grp ASC LIMIT ?",
                        [int(limit)],
                    ).fetchdf()
                elif agg == "count":
                    agg_df = con.execute(
                        "SELECT _grp AS label, COUNT(_val) AS val "
                        "FROM t GROUP BY _grp ORDER BY _grp ASC LIMIT ?",
                        [int(limit)],
                    ).fetchdf()
                else:
                    agg_df = con.execute(
                        "SELECT _grp AS label, SUM(_val) AS val "
                        "FROM t GROUP BY _grp ORDER BY _grp ASC LIMIT ?",
                        [int(limit)],
                    ).fetchdf()
            else:
                if agg == "mean":
                    agg_df = con.execute(
                        "SELECT _grp AS label, AVG(_val) AS val "
                        "FROM t GROUP BY _grp ORDER BY val DESC LIMIT ?",
                        [int(limit)],
                    ).fetchdf()
                elif agg == "count":
                    agg_df = con.execute(
                        "SELECT _grp AS label, COUNT(_val) AS val "
                        "FROM t GROUP BY _grp ORDER BY val DESC LIMIT ?",
                        [int(limit)],
                    ).fetchdf()
                else:
                    agg_df = con.execute(
                        "SELECT _grp AS label, SUM(_val) AS val "
                        "FROM t GROUP BY _grp ORDER BY val DESC LIMIT ?",
                        [int(limit)],
                    ).fetchdf()
        finally:
            con.close()

        effective_kind = kind
        if kind in {"pie", "donut"} and len(agg_df) > 8:
            effective_kind = "horizontal_bar"

        if effective_kind in {"pie", "donut", "treemap"}:
            series = [
                {
                    "name": str(_json_cell(r["label"]) or "Unknown"),
                    "value": abs(_safe_float(r["val"], digits=2) or 0.0),
                }
                for _, r in agg_df.iterrows()
            ]
            return {
                "chart_type": effective_kind,
                "title": resolved_title,
                "subtitle": subtitle or f"Top {len(series)} categories",
                "x_key": "name",
                "y_key": "value",
                "series": series,
            }

        if effective_kind == "pareto":
            total_val = max(1e-9, float(agg_df["val"].clip(lower=0).sum()))
            cum = 0.0
            series = []
            for _, r in agg_df.iterrows():
                val = _safe_float(r["val"], digits=2) or 0.0
                cum += max(0.0, val)
                series.append(
                    {
                        x_column: _json_cell(r["label"]),
                        y_column: val,
                        "cumulative_pct": round((cum / total_val) * 100.0, 2),
                    }
                )
            return {
                "chart_type": "pareto",
                "title": title or f"Pareto Analysis of {y_column} by {x_column}",
                "subtitle": subtitle or "Ranked contribution with cumulative % line",
                "x_key": x_column,
                "y_key": y_column,
                "secondary_y_key": "cumulative_pct",
                "series": series,
            }

        series = [
            {x_column: _json_cell(r["label"]), y_column: _safe_float(r["val"], digits=2) or 0.0}
            for _, r in agg_df.iterrows()
        ]
        return {
            "chart_type": effective_kind,
            "title": resolved_title,
            "subtitle": subtitle or f"Computed across {len(work):,} records",
            "x_key": x_column,
            "y_key": y_column,
            "series": series,
        }

    # Count-only fallback
    counts = df[x_column].dropna().astype(str).value_counts().head(limit)
    effective_kind = kind
    if kind in {"pie", "donut"} and len(counts) > 8:
        effective_kind = "horizontal_bar"
    if effective_kind in {"pie", "donut", "treemap"}:
        series = [{"name": str(k), "value": int(v)} for k, v in counts.items()]
        return {
            "chart_type": effective_kind,
            "title": title or f"Share by {x_column}",
            "subtitle": subtitle or f"{int(counts.sum()):,} records",
            "x_key": "name",
            "y_key": "value",
            "series": series,
        }
    series = [{x_column: str(k), "count": int(v)} for k, v in counts.items()]
    return {
        "chart_type": effective_kind,
        "title": title or f"Count by {x_column}",
        "subtitle": subtitle or f"{int(counts.sum()):,} records",
        "x_key": x_column,
        "y_key": "count",
        "series": series,
    }


def _wrap_time_period(dt_series: pd.Series, granularity: str) -> pd.Series:
    gran = granularity.lower()
    if gran == "day":
        return pd.Series(dt_series.dt.strftime("%Y-%m-%d"), index=dt_series.index)
    if gran == "week":
        return pd.Series(dt_series.dt.to_period("W").astype(str), index=dt_series.index)
    if gran == "quarter":
        return pd.Series(dt_series.dt.to_period("Q").astype(str), index=dt_series.index)
    if gran == "year":
        return pd.Series(dt_series.dt.strftime("%Y"), index=dt_series.index)
    return pd.Series(dt_series.dt.to_period("M").astype(str), index=dt_series.index)


class AnalysisOperationRegistry:
    """Validated deterministic DuckDB + Pandas/NumPy analytical operations (no arbitrary eval)."""

    ALLOWED_OPERATIONS: frozenset[str] = frozenset(
        {
            "overview_kpis",
            "describe",
            "correlations",
            "outliers",
            "group_sum",
            "group_mean",
            "group_count",
            "top_bottom",
            "time_series",
            "cross_tab",
            "waterfall_breakdown",
            "funnel_breakdown",
            "filter_summary",
            "quality_audit",
        }
    )

    @classmethod
    def infer_plan_from_question(
        cls,
        df: pd.DataFrame,
        question: str,
        *,
        prior_context: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Infer an accurate deterministic plan from NL question + follow-up context."""
        q = question.lower().strip()
        roles = _detect_columns_by_role(df)
        num_cols = roles["numeric"]
        cat_cols = roles["categorical"]
        date_cols = roles["date"]

        mentioned_num = [c for c in num_cols if c.lower() in q or c.lower().replace("_", " ") in q]
        mentioned_cat = [c for c in cat_cols if c.lower() in q or c.lower().replace("_", " ") in q]
        mentioned_bool = [
            c for c in roles["boolean"] if c.lower() in q or c.lower().replace("_", " ") in q
        ]

        # Resolve semantic keywords like revenue/sales/profit/region/product/return/satisfaction
        def _pick_metric() -> str | None:
            if mentioned_num:
                return mentioned_num[0]
            if "profit" in q or "losing" in q or "loss" in q or "margin" in q:
                return (roles["profit"] or num_cols)[0] if (roles["profit"] or num_cols) else None
            if "revenue" in q or "sales" in q:
                cand = roles["revenue"] or roles["profit"] or num_cols
                return cand[0] if cand else None
            if "expense" in q or "cost" in q or "spend" in q:
                cand = roles["expense"] or num_cols
                return cand[0] if cand else None
            if "discount" in q:
                disc = [c for c in num_cols if "discount" in c.lower()]
                if disc:
                    return disc[0]
            if "shipping" in q or "delivery" in q:
                ship = [c for c in num_cols if "ship" in c.lower() or "day" in c.lower()]
                if ship:
                    return ship[0]
            if "satisfaction" in q or "rating" in q or "nps" in q:
                if roles["rating"]:
                    return roles["rating"][0]
            if prior_context and prior_context.get("metric") in num_cols:
                return str(prior_context["metric"])
            cand = roles["revenue"] or num_cols
            return cand[0] if cand else None

        def _pick_group() -> str | None:
            if mentioned_cat:
                return mentioned_cat[0]
            if "region" in q:
                reg = [c for c in cat_cols if "region" in c.lower()]
                if reg:
                    return reg[0]
            if "city" in q:
                cty = [c for c in cat_cols if "city" in c.lower()]
                if cty:
                    return cty[0]
            if "product" in q or "item" in q:
                if roles["product"]:
                    return roles["product"][0]
            if "segment" in q:
                seg = [c for c in cat_cols if "segment" in c.lower()]
                if seg:
                    return seg[0]
            if "channel" in q:
                ch = [c for c in cat_cols if "channel" in c.lower()]
                if ch:
                    return ch[0]
            if "category" in q:
                if roles["category"]:
                    return roles["category"][0]
            if "status" in q:
                st = [c for c in cat_cols if "status" in c.lower()]
                if st:
                    return st[0]
            if "payment" in q:
                pm = [c for c in cat_cols if "payment" in c.lower()]
                if pm:
                    return pm[0]
            if prior_context and prior_context.get("group_by") in cat_cols:
                return str(prior_context["group_by"])
            cand = roles["location"] or roles["category"] or roles["product"] or cat_cols
            return cand[0] if cand else None

        if any(k in q for k in ("missing", "quality", "duplicate", "completeness", "invalid")):
            return {"operation": "quality_audit", "columns": list(df.columns)}

        if any(k in q for k in ("outlier", "unusual", "anomal", "extreme")):
            return {"operation": "outliers", "columns": mentioned_num or num_cols[:6]}

        if any(k in q for k in ("correlat", "relationship", "scatter", "versus", " vs ")):
            return {"operation": "correlations", "columns": mentioned_num or num_cols[:6]}

        if "return" in q and (roles["boolean"] or any("return" in c.lower() for c in df.columns)):
            ret_col = next(
                (c for c in df.columns if "return" in c.lower()),
                roles["boolean"][0] if roles["boolean"] else None,
            )
            grp = _pick_group()
            if ret_col:
                return {
                    "operation": "group_count" if not grp else "cross_tab",
                    "x_column": grp or ret_col,
                    "group_by": grp,
                    "secondary_group": ret_col,
                    "metric": _pick_metric(),
                    "focus": "return_rate",
                }

        if any(k in q for k in ("losing money", "negative profit", "loss", "unprofitable")):
            p_cand = roles["profit"] or num_cols
            profit_col = p_cand[0] if p_cand else None
            grp = _pick_group()
            if profit_col:
                return {
                    "operation": "filter_summary",
                    "filters": [{"column": profit_col, "op": "lt", "value": 0}],
                    "group_by": grp,
                    "metric": profit_col,
                    "focus": "negative_profit",
                }

        if date_cols and any(
            k in q
            for k in (
                "month",
                "monthly",
                "trend",
                "over time",
                "weekly",
                "daily",
                "quarterly",
                "yearly",
                "year",
                "declining",
                "growth",
            )
        ):
            granularity = "month"
            if "daily" in q or "day by day" in q:
                granularity = "day"
            elif "week" in q:
                granularity = "week"
            elif "quarter" in q:
                granularity = "quarter"
            elif "year" in q:
                granularity = "year"
            metric_col = _pick_metric()
            # If question also mentions a region/category ("which region is declining")
            grp = (
                _pick_group()
                if any(w in q for w in ("region", "category", "channel", "segment", "product"))
                else None
            )
            return {
                "operation": "time_series",
                "date_column": date_cols[0],
                "metric": metric_col,
                "granularity": granularity,
                "group_by": grp,
            }

        if any(
            k in q
            for k in (
                "waterfall",
                "breakdown of profit",
                "margin breakdown",
                "income versus expense",
                "income vs expense",
            )
        ):
            return {"operation": "waterfall_breakdown"}

        if any(
            k in q for k in ("top ", "bottom ", "highest", "lowest", "best", "worst", "ranking")
        ):
            metric_col = _pick_metric()
            grp = _pick_group()
            num_m = re.search(r"\btop\s+(\d+)|\bbottom\s+(\d+)", q)
            top_n = int(num_m.group(1) or num_m.group(2)) if num_m else 10
            if grp and metric_col:
                return {
                    "operation": "top_bottom",
                    "group_by": grp,
                    "metric": metric_col,
                    "agg": "mean"
                    if ("margin" in q or "average" in q or "mean" in q or "satisfaction" in q)
                    else "sum",
                    "limit": min(25, max(3, top_n)),
                }

        if len(mentioned_cat) >= 2 and _pick_metric():
            return {
                "operation": "cross_tab",
                "group_by": mentioned_cat[0],
                "secondary_group": mentioned_cat[1],
                "metric": _pick_metric(),
            }

        if mentioned_cat or any(
            k in q
            for k in (
                "by ",
                "per ",
                "compare",
                "across",
                "segment",
                "region",
                "channel",
                "category",
                "distribution",
                "product",
            )
        ):
            grp = _pick_group()
            metric_col = _pick_metric()
            if grp and metric_col:
                op = (
                    "group_mean"
                    if any(k in q for k in ("average", "mean", "satisfaction", "rating"))
                    else "group_sum"
                )
                return {
                    "operation": op,
                    "group_by": grp,
                    "metric": metric_col,
                    "limit": 15,
                }
            if grp:
                return {"operation": "group_count", "group_by": grp, "limit": 15}

        if mentioned_bool and _pick_group():
            return {
                "operation": "cross_tab",
                "group_by": _pick_group(),
                "secondary_group": mentioned_bool[0],
                "metric": _pick_metric(),
            }

        if any(
            k in q
            for k in (
                "total",
                "overall",
                "summary",
                "kpi",
                "revenue",
                "profit",
                "expense",
                "how many",
                "average",
            )
        ):
            if (
                "total revenue" in q
                or "total sales" in q
                or "overall" in q
                or "summary" in q
                or "kpi" in q
            ):
                return {"operation": "overview_kpis"}
            return {"operation": "describe", "columns": mentioned_num or num_cols[:8]}

        return {"operation": "overview_kpis"}

    @classmethod
    def execute_plan(
        cls, df: pd.DataFrame, plan: dict[str, Any]
    ) -> tuple[dict[str, Any], str, int]:
        """Backwards-compatible 3-tuple wrapper returning (metrics, summary, elapsed_ms)."""
        metrics, summary, _chart, elapsed_ms = cls.execute_plan_with_chart(df, plan)
        return metrics, summary, elapsed_ms

    @classmethod
    def execute_plan_with_chart(
        cls, df: pd.DataFrame, plan: dict[str, Any]
    ) -> tuple[dict[str, Any], str, dict[str, Any] | None, int]:
        """Execute validated analytical plan via DuckDB/Pandas & return (metrics, summary, chart_spec, ms)."""
        started = time.perf_counter()
        raw_filters = plan.get("filters")
        work_df, filter_labels = _apply_validated_filters(
            df, raw_filters if isinstance(raw_filters, list) else None
        )

        operation = str(plan.get("operation", "overview_kpis"))
        if operation not in cls.ALLOWED_OPERATIONS:
            raise ValidationFailedError(
                f"Operation '{operation}' is not permitted in AnalysisOperationRegistry"
            )

        roles = _detect_columns_by_role(work_df if not work_df.empty else df)
        metrics: dict[str, Any] = {
            "operation": operation,
            "record_count": int(len(work_df)),
            "applied_filters": filter_labels,
        }
        summary = ""
        chart_spec: dict[str, Any] | None = None

        if work_df.empty:
            elapsed = int((time.perf_counter() - started) * 1000)
            return (
                metrics,
                f"No records matched applied filters ({', '.join(filter_labels) or 'none'}).",
                None,
                elapsed,
            )

        if operation == "quality_audit":
            prof = profile_dataframe(work_df, preview_limit=5)
            metrics["quality"] = prof.quality_report
            issues = prof.quality_report.get("issues", [])
            summary = (
                f"Quality Score: {prof.quality_report['quality_score']}/100. "
                f"Rows: {prof.row_count:,}, Columns: {prof.column_count}, "
                f"Duplicates: {prof.duplicate_count:,}, Completeness: {prof.completeness_pct}%, "
                f"Issues detected: {len(issues)}."
            )

        elif operation == "overview_kpis":
            kpis: dict[str, Any] = {
                "record_count": int(len(work_df)),
                "column_count": int(len(work_df.columns)),
            }
            for rev_col in roles["revenue"][:2]:
                s = _normalize_numeric_col(work_df, rev_col).dropna()
                if not s.empty:
                    kpis[f"total_{rev_col}"] = _safe_float(s.sum(), digits=2)
                    kpis[f"avg_{rev_col}"] = _safe_float(s.mean(), digits=2)
            for p_col in roles["profit"][:1]:
                s = _normalize_numeric_col(work_df, p_col).dropna()
                if not s.empty:
                    kpis[f"total_{p_col}"] = _safe_float(s.sum(), digits=2)
                    kpis[f"avg_{p_col}"] = _safe_float(s.mean(), digits=2)
                    if roles["revenue"]:
                        rev_sum = float(_normalize_numeric_col(work_df, roles["revenue"][0]).sum())
                        if rev_sum != 0:
                            kpis["profit_margin_pct"] = round((float(s.sum()) / rev_sum) * 100.0, 2)
            for e_col in roles["expense"][:2]:
                s = _normalize_numeric_col(work_df, e_col).dropna()
                if not s.empty:
                    kpis[f"total_{e_col}"] = _safe_float(s.sum(), digits=2)
            for q_col in roles["quantity"][:1]:
                s = _normalize_numeric_col(work_df, q_col).dropna()
                if not s.empty:
                    kpis[f"total_{q_col}"] = _safe_float(s.sum(), digits=2)
            for r_col in roles["rating"][:1]:
                s = _normalize_numeric_col(work_df, r_col).dropna()
                if not s.empty:
                    kpis[f"avg_{r_col}"] = _safe_float(s.mean(), digits=2)
            for b_col in roles["boolean"][:1]:
                rate = float(
                    work_df[b_col].astype(str).str.lower().isin({"true", "yes", "1"}).mean() * 100.0
                )
                kpis[f"{b_col}_rate_pct"] = round(rate, 2)

            metrics["kpis"] = kpis
            # Also add quick top breakdown for default visualization
            grp_cand = roles["location"] or roles["category"] or roles["categorical"]
            grp = grp_cand[0] if grp_cand else None
            met_cand = roles["revenue"] or roles["profit"] or roles["numeric"]
            met = met_cand[0] if met_cand else None
            if grp and met:
                chart_spec = build_chart_series(
                    work_df,
                    chart_type="bar",
                    x_column=grp,
                    y_column=met,
                    limit=12,
                    title=f"{met} by {grp}",
                )
            headline_parts = [f"Records: {kpis['record_count']:,}"]
            for k, v in list(kpis.items())[2:6]:
                headline_parts.append(f"{k}: {v:,.2f}" if isinstance(v, float) else f"{k}: {v}")
            summary = " | ".join(headline_parts)

        elif operation == "correlations":
            cols = [c for c in plan.get("columns", []) if c in work_df.columns] or roles["numeric"][
                :8
            ]
            num_df = pd.DataFrame({c: _normalize_numeric_col(work_df, c) for c in cols})
            corr = num_df.corr().round(4)
            corr_dict = {
                str(r): {str(c): _safe_float(corr.loc[r, c]) for c in corr.columns}
                for r in corr.columns
            }
            pairs = []
            col_list = list(corr.columns)
            for i in range(len(col_list)):
                for j in range(i + 1, len(col_list)):
                    val = _safe_float(corr.iloc[i, j], digits=4)
                    if val is not None:
                        pairs.append(
                            {
                                "column_a": col_list[i],
                                "column_b": col_list[j],
                                "pearson_r": val,
                                "strength": "strong"
                                if abs(val) >= 0.7
                                else ("moderate" if abs(val) >= 0.4 else "weak"),
                            }
                        )
            pairs.sort(key=lambda p: abs(float(p["pearson_r"])), reverse=True)
            metrics["correlations"] = corr_dict
            metrics["top_pairs"] = pairs[:12]
            if len(col_list) >= 2:
                chart_spec = build_chart_series(work_df, chart_type="heatmap", x_column=col_list[0])
            top_pair_text = (
                f" Strongest pair: {pairs[0]['column_a']} vs {pairs[0]['column_b']} (r={pairs[0]['pearson_r']})."
                if pairs
                else ""
            )
            summary = f"Computed Pearson correlation matrix across {len(col_list)} numeric columns.{top_pair_text}"

        elif operation == "outliers":
            cols = [c for c in plan.get("columns", []) if c in work_df.columns] or roles["numeric"][
                :8
            ]
            outliers: dict[str, Any] = {}
            for col in cols:
                s = _normalize_numeric_col(work_df, col).dropna()
                if s.empty:
                    continue
                q25 = float(s.quantile(0.25))
                q75 = float(s.quantile(0.75))
                iqr = q75 - q25
                lower = q25 - 1.5 * iqr
                upper = q75 + 1.5 * iqr
                mask = (s < lower) | (s > upper)
                count = int(mask.sum())
                std = float(s.std(ddof=1)) if len(s) > 1 else 0.0
                z_cnt = int(((s - float(s.mean())).abs() > 3 * std).sum()) if std > 0 else 0
                outliers[col] = {
                    "iqr_outlier_count": count,
                    "zscore_3sigma_count": z_cnt,
                    "pct_outliers": round((count / max(1, len(s))) * 100.0, 2),
                    "min": _safe_float(s.min()),
                    "q25": round(q25, 4),
                    "median": _safe_float(s.median()),
                    "q75": round(q75, 4),
                    "max": _safe_float(s.max()),
                    "lower_fence": round(lower, 4),
                    "upper_fence": round(upper, 4),
                }
            metrics["outliers"] = outliers
            target_out_col = (
                max(outliers, key=lambda c: outliers[c]["iqr_outlier_count"]) if outliers else None
            )
            if target_out_col:
                chart_spec = build_chart_series(
                    work_df,
                    chart_type="histogram",
                    x_column=target_out_col,
                    bins=14,
                    title=f"Distribution & Outliers for {target_out_col}",
                )
            total_flagged = sum(v["iqr_outlier_count"] for v in outliers.values())
            summary = f"Evaluated IQR and 3-sigma outlier bounds across {len(outliers)} numeric column(s); {total_flagged:,} total IQR extreme values flagged."

        elif operation == "time_series":
            date_col = str(plan.get("date_column") or (roles["date"][0] if roles["date"] else ""))
            metric_col = str(
                plan.get("metric") or ((roles["revenue"] or roles["numeric"] or [""])[0])
            )
            gran = str(plan.get("granularity", "month")).lower()
            grp_col = plan.get("group_by")
            if date_col not in work_df.columns:
                raise ValidationFailedError(
                    "No valid date column available for time-series analysis."
                )

            dt = pd.to_datetime(work_df[date_col], errors="coerce", format="mixed")
            valid_mask = dt.notna()
            ts_work = work_df[valid_mask].copy()
            ts_work["_period"] = _wrap_time_period(dt[valid_mask], gran)
            if metric_col and metric_col in ts_work.columns:
                ts_work["_val"] = _normalize_numeric_col(ts_work, metric_col)
                ts_work = ts_work.dropna(subset=["_val"])
                agg_series = ts_work.groupby("_period")["_val"].sum().sort_index()
            else:
                metric_col = "record_count"
                agg_series = ts_work.groupby("_period").size().sort_index()

            periods = list(agg_series.index)
            vals = [float(v) for v in agg_series.values]
            ma3 = pd.Series(vals).rolling(3, min_periods=1).mean().tolist()
            trend_rows = []
            for idx, (per, val) in enumerate(zip(periods, vals, strict=True)):
                prev_val = vals[idx - 1] if idx > 0 else None
                growth = (
                    round(((val - prev_val) / abs(prev_val)) * 100.0, 2)
                    if prev_val and prev_val != 0
                    else None
                )
                trend_rows.append(
                    {
                        "period": str(per),
                        metric_col: _safe_float(val, digits=2),
                        "moving_avg_3": _safe_float(ma3[idx], digits=2),
                        "period_change_pct": growth,
                    }
                )

            overall_growth = (
                round(((vals[-1] - vals[0]) / abs(vals[0])) * 100.0, 2)
                if len(vals) >= 2 and vals[0] != 0
                else None
            )
            seasonality_note = (
                "Sufficient history (>= 12 periods) to inspect seasonal variation."
                if len(vals) >= 12
                else f"Only {len(vals)} period(s) available; insufficient length for reliable seasonal decomposition."
            )
            metrics["time_series"] = trend_rows
            metrics["granularity"] = gran
            metrics["period_count"] = len(trend_rows)
            metrics["overall_change_pct"] = overall_growth
            metrics["seasonality_note"] = seasonality_note

            if grp_col and str(grp_col) in ts_work.columns:
                # Also compute group breakdown across period / growth
                top_grps = (
                    ts_work.groupby(str(grp_col))["_val"]
                    .sum()
                    .sort_values(ascending=False)
                    .head(6)
                    .index
                )
                piv = (
                    ts_work[ts_work[str(grp_col)].isin(top_grps)]
                    .pivot_table(
                        index="_period",
                        columns=str(grp_col),
                        values="_val",
                        aggfunc="sum",
                        fill_value=0.0,
                    )
                    .sort_index()
                )
                piv_series = []
                for per_idx, r in piv.iterrows():
                    item: dict[str, Any] = {"period": str(per_idx)}
                    for c in piv.columns:
                        item[str(c)] = _safe_float(r[c], digits=2) or 0.0
                    piv_series.append(item)
                metrics["grouped_trends"] = piv_series
                chart_spec = {
                    "chart_type": "multi_line",
                    "title": f"{metric_col} ({gran}) by {grp_col}",
                    "subtitle": f"{len(trend_rows)} periods analyzed",
                    "x_key": "period",
                    "y_key": str(piv.columns[0]) if len(piv.columns) else metric_col,
                    "series_keys": [str(c) for c in piv.columns],
                    "series": piv_series,
                }
            else:
                chart_spec = {
                    "chart_type": "line",
                    "title": f"{metric_col} Trend ({gran.title()})",
                    "subtitle": seasonality_note,
                    "x_key": "period",
                    "y_key": metric_col,
                    "series": trend_rows,
                }

            summary = (
                f"Computed {gran}ly time series for '{metric_col}' across {len(trend_rows)} periods "
                f"({periods[0]} to {periods[-1]})."
                + (
                    f" Overall start-to-end change: {overall_growth}%."
                    if overall_growth is not None
                    else ""
                )
            )

        elif operation in {"group_sum", "group_mean", "group_count", "top_bottom"}:
            group_col = str(plan.get("group_by") or "")
            metric_col = str(plan.get("metric") or "")
            limit = int(plan.get("limit", 15))
            if group_col not in work_df.columns:
                raise ValidationFailedError("Invalid group_by column in analysis plan")

            if operation == "group_count" or not metric_col or metric_col not in work_df.columns:
                vc = work_df[group_col].dropna().astype(str).value_counts()
                total = max(1, int(vc.sum()))
                rows = [
                    {
                        group_col: str(k),
                        "count": int(v),
                        "share_pct": round((int(v) / total) * 100.0, 2),
                    }
                    for k, v in vc.head(limit).items()
                ]
                metrics["groups"] = rows
                chart_spec = build_chart_series(
                    work_df,
                    chart_type="horizontal_bar" if len(rows) > 6 else "bar",
                    x_column=group_col,
                    limit=limit,
                    title=f"Distribution by {group_col}",
                )
                summary = (
                    f"Counted {total:,} records across {len(vc)} '{group_col}' categories "
                    f"(top {len(rows)} shown)."
                )
            else:
                agg_mode = (
                    "mean" if (operation == "group_mean" or plan.get("agg") == "mean") else "sum"
                )
                clean_df = pd.DataFrame(
                    {
                        "_grp": work_df[group_col],
                        "_val": _normalize_numeric_col(work_df, metric_col),
                    }
                ).dropna()
                con = duckdb.connect(":memory:")
                try:
                    con.register("t", clean_df)
                    if agg_mode == "mean":
                        res_df = con.execute(
                            "SELECT _grp AS grp, COUNT(_val) AS cnt, AVG(_val) AS val, "
                            "SUM(_val) AS total_val FROM t GROUP BY _grp ORDER BY val DESC"
                        ).fetchdf()
                    else:
                        res_df = con.execute(
                            "SELECT _grp AS grp, COUNT(_val) AS cnt, SUM(_val) AS val, "
                            "SUM(_val) AS total_val FROM t GROUP BY _grp ORDER BY val DESC"
                        ).fetchdf()
                finally:
                    con.close()

                grand_total = float(res_df["total_val"].sum()) if agg_mode == "sum" else None
                formatted_rows = []
                for _, r in res_df.head(limit).iterrows():
                    val = _safe_float(r["val"], digits=2) or 0.0
                    entry: dict[str, Any] = {
                        group_col: _json_cell(r["grp"]),
                        metric_col: val,
                        "records": int(r["cnt"]),
                    }
                    if grand_total and grand_total != 0:
                        entry["share_pct"] = round((float(r["total_val"]) / grand_total) * 100.0, 2)
                    formatted_rows.append(entry)

                # Legacy compatibility shape alongside rich table rows
                metrics["groups"] = [{str(r[group_col]): r[metric_col]} for r in formatted_rows]
                metrics["group_table"] = formatted_rows
                if operation == "top_bottom" and len(res_df) > 3:
                    metrics["bottom_performers"] = [
                        {
                            group_col: _json_cell(r["grp"]),
                            metric_col: _safe_float(r["val"], digits=2),
                        }
                        for _, r in res_df.tail(min(5, len(res_df))).iterrows()
                    ]
                chart_spec = build_chart_series(
                    work_df,
                    chart_type="horizontal_bar" if len(formatted_rows) > 6 else "bar",
                    x_column=group_col,
                    y_column=metric_col,
                    agg=agg_mode,
                    limit=limit,
                    title=f"{agg_mode.title()} {metric_col} by {group_col}",
                )
                top_item = formatted_rows[0] if formatted_rows else None
                summary = (
                    f"Computed {agg_mode} of '{metric_col}' across {len(res_df)} '{group_col}' groups"
                    + (
                        f"; leader is {top_item[group_col]} ({top_item[metric_col]:,.2f})."
                        if top_item
                        else "."
                    )
                )

        elif operation == "cross_tab":
            g1 = str(plan.get("group_by") or roles["categorical"][0])
            g2 = str(
                plan.get("secondary_group")
                or roles["categorical"][min(1, len(roles["categorical"]) - 1)]
            )
            met_raw = plan.get("metric")
            if g1 not in work_df.columns or g2 not in work_df.columns:
                raise ValidationFailedError("Cross-tab requires two valid columns.")
            chart_spec = build_chart_series(
                work_df,
                chart_type="grouped_bar",
                x_column=g1,
                y_column=str(met_raw) if met_raw and str(met_raw) in work_df.columns else None,
                group_column=g2,
                limit=12,
                title=f"{met_raw or 'Count'} by {g1} and {g2}",
            )
            metrics["cross_tab"] = chart_spec["series"]
            # Special rate summary if g2 is boolean (e.g. is_returned)
            if g2 in roles["boolean"] or work_df[g2].nunique() <= 3:
                flagged = work_df.assign(
                    _flag=work_df[g2]
                    .astype(str)
                    .str.lower()
                    .isin({"true", "yes", "1"})
                    .astype(float)
                )
                rate_items = [
                    {
                        "group": str(k),
                        "records": int(len(sub)),
                        "rate_pct": round(float(sub["_flag"].mean()) * 100.0, 2),
                    }
                    for k, sub in flagged.groupby(g1)
                ]
                rate_items.sort(key=lambda item: float(str(item["rate_pct"])), reverse=True)
                metrics["rate_by_group"] = rate_items[:12]
            summary = f"Cross-tabulated '{g1}' against '{g2}' ({len(chart_spec['series'])} primary groups)."

        elif operation == "waterfall_breakdown":
            steps = []
            rev_c = roles["revenue"][0] if roles["revenue"] else None
            disc_c = next((c for c in roles["numeric"] if "discount_inr" in c.lower()), None)
            cost_c = next((c for c in roles["expense"] if "cost" in c.lower()), None)
            prof_c = roles["profit"][0] if roles["profit"] else None
            gross_c = next((c for c in roles["numeric"] if "gross" in c.lower()), rev_c)

            if gross_c and cost_c and prof_c:
                g_val = float(_normalize_numeric_col(work_df, gross_c).sum())
                steps.append({"stage": gross_c, "value": round(g_val, 2)})
                if disc_c and disc_c != gross_c:
                    d_val = float(_normalize_numeric_col(work_df, disc_c).sum())
                    steps.append({"stage": f"-{disc_c}", "value": round(-abs(d_val), 2)})
                c_val = float(_normalize_numeric_col(work_df, cost_c).sum())
                steps.append({"stage": f"-{cost_c}", "value": round(-abs(c_val), 2)})
                p_val = float(_normalize_numeric_col(work_df, prof_c).sum())
                steps.append({"stage": f"={prof_c}", "value": round(p_val, 2)})
                metrics["waterfall"] = steps
                chart_spec = {
                    "chart_type": "waterfall",
                    "title": "Revenue to Profit Waterfall",
                    "subtitle": f"Computed across {len(work_df):,} records",
                    "x_key": "stage",
                    "y_key": "value",
                    "series": steps,
                }
                summary = f"Computed profit bridge from {gross_c} ({g_val:,.2f}) to {prof_c} ({p_val:,.2f})."
            else:
                grp_cand = roles["category"] or roles["categorical"]
                grp = grp_cand[0] if grp_cand else None
                met = roles["numeric"][0] if roles["numeric"] else None
                if grp and met:
                    chart_spec = build_chart_series(
                        work_df, chart_type="pareto", x_column=grp, y_column=met, limit=10
                    )
                    metrics["pareto"] = chart_spec["series"]
                    summary = f"Computed contribution breakdown of {met} across {grp}."

        elif operation == "funnel_breakdown":
            st_col = next(
                (c for c in roles["categorical"] if "status" in c.lower()),
                roles["categorical"][0] if roles["categorical"] else "",
            )
            if not st_col:
                raise ValidationFailedError(
                    "No status/category column available for funnel breakdown."
                )
            vc = work_df[st_col].dropna().astype(str).value_counts().head(10)
            series = [{"stage": str(k), "count": int(v)} for k, v in vc.items()]
            metrics["funnel"] = series
            chart_spec = {
                "chart_type": "funnel",
                "title": f"Breakdown by {st_col}",
                "x_key": "stage",
                "y_key": "count",
                "series": series,
            }
            summary = f"Computed stage counts across {len(series)} values of '{st_col}'."

        elif operation == "filter_summary":
            grp_cand = roles["product"] or roles["category"]
            grp = plan.get("group_by") or (grp_cand[0] if grp_cand else None)
            met_cand = roles["profit"] or roles["numeric"]
            met = plan.get("metric") or (met_cand[0] if met_cand else None)
            kpis = {"matching_records": int(len(work_df))}
            if met and met in work_df.columns:
                s = _normalize_numeric_col(work_df, str(met)).dropna()
                kpis[f"total_{met}"] = _safe_float(s.sum(), digits=2) or 0
                kpis[f"avg_{met}"] = _safe_float(s.mean(), digits=2) or 0
            metrics["filter_kpis"] = kpis
            if grp and str(grp) in work_df.columns and met and str(met) in work_df.columns:
                chart_spec = build_chart_series(
                    work_df,
                    chart_type="horizontal_bar",
                    x_column=str(grp),
                    y_column=str(met),
                    limit=12,
                    title=f"Filtered {met} by {grp}",
                )
                metrics["top_filtered_groups"] = chart_spec["series"]
            summary = (
                f"Filtered subset contains {len(work_df):,} record(s) ({', '.join(filter_labels)})."
            )

        else:  # describe
            cols = [c for c in plan.get("columns", []) if c in work_df.columns] or roles["numeric"][
                :10
            ]
            desc: dict[str, Any] = {}
            for col in cols:
                s = _normalize_numeric_col(work_df, col).dropna()
                if not s.empty:
                    desc[col] = {
                        "count": int(s.count()),
                        "sum": _safe_float(s.sum(), digits=2),
                        "mean": _safe_float(s.mean()),
                        "median": _safe_float(s.median()),
                        "min": _safe_float(s.min()),
                        "max": _safe_float(s.max()),
                        "std_dev": _safe_float(s.std(ddof=1)) if len(s) > 1 else 0.0,
                        "variance": _safe_float(s.var(ddof=1)) if len(s) > 1 else 0.0,
                        "p10": _safe_float(s.quantile(0.10)),
                        "q25": _safe_float(s.quantile(0.25)),
                        "q75": _safe_float(s.quantile(0.75)),
                        "p90": _safe_float(s.quantile(0.90)),
                    }
            metrics["descriptive_stats"] = desc
            first_num = next(iter(desc), None)
            if first_num:
                chart_spec = build_chart_series(work_df, chart_type="histogram", x_column=first_num)
            summary = f"Computed descriptive statistics across {len(desc)} numeric column(s)."

        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return metrics, summary, chart_spec, elapsed_ms


def render_chart_png(chart_spec: dict[str, Any], *, width: int = 920, height: int = 440) -> bytes:
    """Render clean high-DPI PNG chart bytes with Pillow for downloads & PDF/DOCX embedding."""
    img = Image.new("RGB", (width, height), "#ffffff")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()

    title = str(chart_spec.get("title") or "Chart")
    subtitle = str(chart_spec.get("subtitle") or "")
    series = list(chart_spec.get("series") or [])
    kind = str(chart_spec.get("chart_type") or "bar").lower()
    x_key = str(chart_spec.get("x_key") or "name")
    y_key = str(chart_spec.get("y_key") or "value")

    # Outer frame & header
    draw.rectangle([(0, 0), (width - 1, height - 1)], outline="#e4e4e7", width=2)
    draw.text((28, 18), title[:80], fill="#09090b", font=font)
    if subtitle:
        draw.text((28, 36), subtitle[:95], fill="#71717a", font=font)

    if not series:
        draw.text(
            (width // 2 - 70, height // 2), "No chart data available", fill="#71717a", font=font
        )
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()

    plot_left, plot_top, plot_right, plot_bottom = 95, 72, width - 36, height - 68
    plot_w = max(100, plot_right - plot_left)
    plot_h = max(80, plot_bottom - plot_top)

    if kind in {"pie", "donut"}:
        cx = width // 2 - 90
        cy = plot_top + plot_h // 2
        radius = min(plot_w, plot_h) // 2 - 12
        total = max(
            1e-9, sum(max(0.0, float(r.get(y_key, r.get("value", 0)) or 0)) for r in series)
        )
        start_angle = -90.0
        for idx, row in enumerate(series[:8]):
            val = max(0.0, float(row.get(y_key, row.get("value", 0)) or 0))
            sweep = (val / total) * 360.0
            color = PALETTE[idx % len(PALETTE)]
            draw.pieslice(
                [(cx - radius, cy - radius), (cx + radius, cy + radius)],
                start=start_angle,
                end=start_angle + sweep,
                fill=color,
                outline="#ffffff",
                width=2,
            )
            start_angle += sweep
            ly = plot_top + 20 + idx * 24
            lx = cx + radius + 36
            draw.rectangle([(lx, ly), (lx + 12, ly + 12)], fill=color)
            lbl = str(row.get("name", row.get(x_key, f"Item {idx + 1}")))[:22]
            pct = round((val / total) * 100.0, 1)
            draw.text((lx + 18, ly), f"{lbl} ({pct}%)", fill="#18181b", font=font)
        if kind == "donut":
            inner_r = int(radius * 0.54)
            draw.ellipse(
                [(cx - inner_r, cy - inner_r), (cx + inner_r, cy + inner_r)],
                fill="#ffffff",
            )
    elif kind == "horizontal_bar":
        items = series[:12]
        vals = [float(r.get(y_key, 0) or 0) for r in items]
        max_v = max([abs(v) for v in vals] + [1.0])
        left_lbl_x = 190
        avail_w = max(80, plot_right - left_lbl_x - 60)
        row_h = max(16, min(28, plot_h // max(1, len(items)) - 4))
        for idx, (row, val) in enumerate(zip(items, vals, strict=True)):
            y0 = plot_top + idx * (row_h + 6)
            lbl = str(row.get(x_key, ""))[:22]
            draw.text((28, y0 + 3), lbl, fill="#18181b", font=font)
            bar_w = int((abs(val) / max_v) * avail_w)
            color = "#dc2626" if val < 0 else "#1d4ed8"
            draw.rectangle([(left_lbl_x, y0), (left_lbl_x + max(2, bar_w), y0 + row_h)], fill=color)
            draw.text((left_lbl_x + bar_w + 6, y0 + 3), f"{val:,.2f}", fill="#475569", font=font)
    elif kind in {"line", "area", "multi_line"}:
        items = series[:30]
        series_keys = list(chart_spec.get("series_keys") or [y_key])
        all_vals = [float(r.get(k, 0) or 0) for r in items for k in series_keys]
        min_v = min(all_vals + [0.0])
        max_v = max(all_vals + [1.0])
        span = max(1e-6, max_v - min_v)
        for g in range(5):
            gy = plot_bottom - int((g / 4) * plot_h)
            draw.line([(plot_left, gy), (plot_right, gy)], fill="#e4e4e7", width=1)
            tick_v = min_v + (g / 4) * span
            draw.text((16, gy - 6), f"{tick_v:,.0f}", fill="#71717a", font=font)

        step_x = plot_w / max(1, len(items) - 1)
        for s_idx, skey in enumerate(series_keys[:5]):
            color = PALETTE[s_idx % len(PALETTE)]
            pts = []
            for idx, r in enumerate(items):
                px = plot_left + int(idx * step_x)
                val = float(r.get(skey, 0) or 0)
                py = plot_bottom - int(((val - min_v) / span) * plot_h)
                pts.append((px, py))
            if len(pts) >= 2:
                draw.line(pts, fill=color, width=3)
            for px, py in pts:
                draw.ellipse([(px - 3, py - 3), (px + 3, py + 3)], fill=color)
        step_lbl = max(1, len(items) // 6)
        for idx in range(0, len(items), step_lbl):
            px = plot_left + int(idx * step_x)
            draw.text(
                (max(16, px - 18), plot_bottom + 10),
                str(items[idx].get(x_key, ""))[:12],
                fill="#52525b",
                font=font,
            )
    else:  # vertical bar / histogram / pareto / funnel / waterfall
        items = series[:16]
        val_key = (
            y_key
            if y_key in items[0]
            else (
                "count"
                if "count" in items[0]
                else next((k for k in items[0] if k != x_key), "value")
            )
        )
        vals = [float(r.get(val_key, 0) or 0) for r in items]
        min_v = min(0.0, min(vals))
        max_v = max(1.0, max(vals))
        span = max(1e-6, max_v - min_v)
        zero_y = plot_bottom - int(((0.0 - min_v) / span) * plot_h)
        for g in range(5):
            gy = plot_bottom - int((g / 4) * plot_h)
            draw.line([(plot_left, gy), (plot_right, gy)], fill="#e4e4e7", width=1)
            tick_v = min_v + (g / 4) * span
            draw.text((16, gy - 6), f"{tick_v:,.0f}", fill="#71717a", font=font)

        slot_w = plot_w / max(1, len(items))
        bar_w = max(8, min(46, int(slot_w * 0.64)))
        for idx, (row, val) in enumerate(zip(items, vals, strict=True)):
            cx = plot_left + int((idx + 0.5) * slot_w)
            vy = plot_bottom - int(((val - min_v) / span) * plot_h)
            y_top, y_bot = min(zero_y, vy), max(zero_y, vy)
            color = "#dc2626" if val < 0 else PALETTE[0]
            draw.rectangle(
                [(cx - bar_w // 2, y_top), (cx + bar_w // 2, max(y_top + 2, y_bot))], fill=color
            )
            lbl = str(row.get(x_key, ""))[:10]
            draw.text((max(10, cx - 20), plot_bottom + 10), lbl, fill="#52525b", font=font)

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def render_chart_svg(chart_spec: dict[str, Any], *, width: int = 860, height: int = 420) -> str:
    """Render lightweight clean vector SVG for direct browser/user download."""
    title = html.escape(str(chart_spec.get("title") or "Chart"))
    subtitle = html.escape(str(chart_spec.get("subtitle") or ""))
    series = list(chart_spec.get("series") or [])[:16]
    x_key = str(chart_spec.get("x_key") or "name")
    y_key = str(chart_spec.get("y_key") or "value")

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" style="background:#ffffff;font-family:Inter,Segoe UI,Arial,sans-serif;">',
        f'<rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="8" fill="#ffffff" stroke="#e4e4e7"/>',
        f'<text x="28" y="32" font-size="16" font-weight="600" fill="#09090b">{title}</text>',
        f'<text x="28" y="50" font-size="12" fill="#71717a">{subtitle}</text>',
    ]
    if series:
        sample = series[0]
        val_key = y_key if y_key in sample else next((k for k in sample if k != x_key), "value")
        vals = [float(r.get(val_key, 0) or 0) for r in series]
        max_v = max([abs(v) for v in vals] + [1.0])
        plot_l, plot_t, plot_r, plot_b = 76, 75, width - 28, height - 56
        plot_w, plot_h = plot_r - plot_l, plot_b - plot_t
        slot = plot_w / max(1, len(series))
        bw = max(10, min(42, slot * 0.62))
        for g in range(5):
            gy = plot_b - (g / 4) * plot_h
            parts.append(
                f'<line x1="{plot_l}" y1="{gy:.1f}" x2="{plot_r}" y2="{gy:.1f}" stroke="#e4e4e7" stroke-dasharray="3,3"/>'
            )
            parts.append(
                f'<text x="14" y="{gy + 4:.1f}" font-size="10" fill="#71717a">{(g / 4) * max_v:,.0f}</text>'
            )
        for i, (r, v) in enumerate(zip(series, vals, strict=True)):
            bh = (abs(v) / max_v) * plot_h
            bx = plot_l + (i + 0.5) * slot - bw / 2
            by = plot_b - bh
            lbl = html.escape(str(r.get(x_key, ""))[:12])
            parts.append(
                f'<rect x="{bx:.1f}" y="{by:.1f}" width="{bw:.1f}" height="{max(2.0, bh):.1f}" rx="3" fill="#1d4ed8"/>'
            )
            parts.append(
                f'<text x="{bx + bw / 2:.1f}" y="{plot_b + 16}" text-anchor="middle" font-size="10" fill="#52525b">{lbl}</text>'
            )
    parts.append("</svg>")
    return "\n".join(parts)
