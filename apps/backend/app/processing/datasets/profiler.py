"""Automatic data understanding, semantic column inference, quality scoring, and profiling."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd

from app.processing.datasets.ingestion import (
    LoadedDatasetPayload,
    load_universal_dataset,
)

# Backwards-compatible exports cleanly bridged to engine module later


def _safe_float(value: Any, *, digits: int = 4) -> float | None:
    if value is None:
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(num) or math.isinf(num):
        return None
    return round(num, digits)


def _json_cell(value: Any) -> str | int | float | bool | None:
    if value is None:
        return None
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        return None
    if pd.isna(value):
        return None
    if isinstance(value, (bool, np.bool_)):
        return bool(value)
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        num = float(value)
        return None if (math.isnan(num) or math.isinf(num)) else round(num, 4)
    if isinstance(value, pd.Timestamp):
        return str(value.isoformat())
    return str(value)


def load_dataframe(
    raw_bytes: bytes,
    file_format: str,
    *,
    selected_sheet: str | None = None,
) -> pd.DataFrame:
    """Parse any supported dataset bytes cleanly into a Pandas DataFrame."""
    return load_universal_dataset(raw_bytes, file_format, selected_sheet=selected_sheet).dataframe


def load_dataset_payload(
    raw_bytes: bytes,
    file_format: str,
    *,
    selected_sheet: str | None = None,
) -> LoadedDatasetPayload:
    """Load dataset plus multi-sheet/table metadata and non-fatal parser notices."""
    return load_universal_dataset(raw_bytes, file_format, selected_sheet=selected_sheet)


def _infer_column_type(series: pd.Series) -> tuple[str, int]:
    non_null = series.dropna()
    if non_null.empty:
        return "string", 0
    if pd.api.types.is_bool_dtype(series):
        return "boolean", 0
    if pd.api.types.is_numeric_dtype(series):
        return "number", 0
    if pd.api.types.is_datetime64_any_dtype(series):
        return "date", 0

    as_str = non_null.astype(str).str.strip()
    lowered = as_str.str.lower()
    if float(lowered.isin({"true", "false", "yes", "no"}).mean()) > 0.9:
        return "boolean", 0

    # Strip currency symbols/commas carefully when testing numeric strings
    cleaned_num_str = as_str.str.replace(r"[$,₹€£\s]", "", regex=True)
    numeric_parsed = pd.to_numeric(cleaned_num_str, errors="coerce")
    numeric_ratio = float(numeric_parsed.notna().mean())
    if numeric_ratio >= 0.8:
        invalid_count = int(numeric_parsed.isna().sum())
        return "number", invalid_count

    # Avoid parsing pure short numeric strings as dates
    if not as_str.str.fullmatch(r"\d{1,6}").all():
        date_parsed = pd.to_datetime(as_str, errors="coerce", format="mixed")
        if float(date_parsed.notna().mean()) >= 0.8:
            invalid_count = int(date_parsed.isna().sum())
            return "date", invalid_count

    return "string", 0


def _infer_semantic_role(
    *,
    col_name: str,
    physical_type: str,
    unique_count: int,
    row_count: int,
    sample_values: list[str],
) -> tuple[str, bool, bool]:
    """Infer business semantic role, identifier flag, and potential sensitivity flag."""
    name = col_name.lower()
    non_empty = [v.strip() for v in sample_values if v and v.strip()]
    uniqueness_ratio = (unique_count / max(1, row_count)) if row_count > 0 else 0.0

    # 1. PII / sensitive patterns
    has_email = (
        bool(non_empty)
        and (
            sum(1 for v in non_empty[:25] if re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", v))
            / max(1, min(len(non_empty), 25))
        )
        >= 0.7
    )
    if has_email or "email" in name or "e_mail" in name:
        return "email_contact", False, True
    if any(
        k in name for k in ("phone", "mobile", "contact_no", "ssn", "passport", "salary", "wage")
    ):
        return "sensitive_pii", False, True

    # 2. Identifier detection
    is_id_name = bool(re.search(r"(^id$|_id$|uuid|sku|invoice_no|order_no|order_code|rep$)", name))
    is_id = False
    if is_id_name:
        is_id = True
        if "customer" in name:
            return "customer_id", True, False
        return "identifier", True, False

    if physical_type == "date" or any(
        k in name for k in ("date", "timestamp", "created_at", "month", "year")
    ):
        if physical_type == "date":
            return "date", False, False

    if physical_type == "boolean" or name.startswith(("is_", "has_", "can_")):
        return "boolean_flag", False, False

    if physical_type == "number":
        if any(k in name for k in ("profit", "margin_inr", "ebitda", "net_income")):
            return "profit", False, False
        if any(
            k in name
            for k in ("revenue", "net_sales", "gross_sales", "sales_amt", "sales_inr", "sales_usd")
        ):
            return "revenue", False, False
        if any(k in name for k in ("cost", "expense", "spend", "cogs")):
            return "expense", False, False
        if any(k in name for k in ("discount_pct", "pct", "percent", "rate", "ratio", "margin")):
            return "percentage", False, False
        if any(
            k in name for k in ("price", "discount_inr", "amount", "total", "budget", "inr", "usd")
        ):
            return "currency", False, False
        if any(k in name for k in ("quantity", "qty", "units", "count", "volume", "items")):
            return "quantity", False, False
        if any(k in name for k in ("rating", "score", "satisfaction", "nps")):
            return "rating", False, False
        if any(k in name for k in ("days", "duration", "latency", "time_")):
            return "duration", False, False
        return "numeric_metric", False, False

    # String semantic roles
    if any(
        k in name for k in ("region", "country", "state", "city", "territory", "market", "location")
    ):
        return "location", False, False
    if any(k in name for k in ("segment", "channel", "tier")):
        return "segment", False, False
    if any(k in name for k in ("category", "sub_category", "department", "type", "group")):
        return "category", False, False
    if any(k in name for k in ("product", "item", "service", "sku_name")):
        return "product", False, False
    if any(k in name for k in ("status", "state", "stage")):
        return "status", False, False
    if any(k in name for k in ("payment", "method", "mode")):
        return "payment_method", False, False
    if uniqueness_ratio > 0.95 and row_count >= 25:
        is_id = True
        return "high_cardinality_key", is_id, False

    return "category" if unique_count <= max(50, int(row_count * 0.25)) else "text", False, False


@dataclass(frozen=True, slots=True)
class ProfiledDataset:
    row_count: int
    column_count: int
    duplicate_count: int
    completeness_pct: float
    columns: list[dict[str, Any]]
    preview_rows: list[dict[str, Any]]
    summary_stats: dict[str, Any]
    quality_report: dict[str, Any]
    source_metadata: dict[str, Any]


def _detect_quality_issues(
    df: pd.DataFrame,
    columns_meta: list[dict[str, Any]],
    duplicate_count: int,
) -> tuple[float, dict[str, float], list[dict[str, Any]], list[str]]:
    row_count = max(1, len(df))
    col_count = max(1, len(df.columns))
    issues: list[dict[str, Any]] = []
    recommendations: list[str] = []

    total_missing = sum(c["missing_count"] for c in columns_meta)
    total_invalid = sum(c["invalid_count"] for c in columns_meta)
    total_cells = row_count * col_count

    completeness_ratio = 1.0 - (total_missing / max(1, total_cells))
    duplicate_ratio = duplicate_count / row_count
    validity_ratio = 1.0 - (total_invalid / max(1, total_cells))

    if duplicate_count > 0:
        issues.append(
            {
                "id": "duplicate_rows",
                "severity": "medium" if duplicate_ratio < 0.05 else "high",
                "category": "Duplicates",
                "column": None,
                "affected_records": duplicate_count,
                "message": f"{duplicate_count} exact duplicate row(s) detected ({round(duplicate_ratio * 100, 2)}% of dataset).",
                "recommended_action": "Remove duplicate records into a cleaned version while preserving raw file.",
            }
        )
        recommendations.append(
            f"Deduplicate {duplicate_count} repeated row(s) into a separate cleaned dataset version."
        )

    casing_issues = 0
    extreme_outlier_cols = 0

    for col_meta in columns_meta:
        col_name = col_meta["name"]
        missing = col_meta["missing_count"]
        invalid = col_meta["invalid_count"]
        inferred = col_meta["inferred_type"]
        semantic = col_meta["semantic_type"]
        stats = col_meta["stats"]

        if missing > 0:
            pct = round((missing / row_count) * 100.0, 2)
            issues.append(
                {
                    "id": f"missing_{col_name}",
                    "severity": "high" if pct > 15 else ("medium" if pct > 2 else "low"),
                    "category": "Missing Values",
                    "column": col_name,
                    "affected_records": missing,
                    "message": f"Column '{col_name}' is missing {missing} value(s) ({pct}%).",
                    "recommended_action": (
                        "Impute numeric column with median or inspect source feed."
                        if inferred == "number"
                        else "Fill empty categories with 'Unknown' or review incomplete records."
                    ),
                }
            )

        if invalid > 0:
            issues.append(
                {
                    "id": f"invalid_{col_name}",
                    "severity": "medium",
                    "category": "Type / Format Mismatch",
                    "column": col_name,
                    "affected_records": invalid,
                    "message": f"{invalid} non-conforming value(s) detected inside '{col_name}' ({inferred}).",
                    "recommended_action": f"Standardize formatting inside '{col_name}'.",
                }
            )

        if inferred == "number":
            out_cnt = int(stats.get("iqr_outliers", 0) or 0)
            if out_cnt > 0:
                extreme_outlier_cols += 1
                issues.append(
                    {
                        "id": f"outliers_{col_name}",
                        "severity": "low" if (out_cnt / row_count) < 0.05 else "medium",
                        "category": "Extreme Values / Outliers",
                        "column": col_name,
                        "affected_records": out_cnt,
                        "message": f"'{col_name}' has {out_cnt} IQR outlier value(s) beyond [Q1 - 1.5*IQR, Q3 + 1.5*IQR].",
                        "recommended_action": "Verify whether outliers reflect bulk/enterprise orders or entry errors.",
                    }
                )
            # Check impossible negatives on intrinsically non-negative concepts
            min_v = stats.get("min")
            if (
                min_v is not None
                and min_v < 0
                and semantic in {"quantity", "currency", "revenue", "duration", "rating"}
            ):
                neg_cnt = int((pd.to_numeric(df[col_name], errors="coerce") < 0).sum())
                if neg_cnt > 0:
                    issues.append(
                        {
                            "id": f"negative_{col_name}",
                            "severity": "high",
                            "category": "Suspicious / Impossible Values",
                            "column": col_name,
                            "affected_records": neg_cnt,
                            "message": f"{neg_cnt} negative value(s) detected in '{col_name}' (semantic role: {semantic}).",
                            "recommended_action": f"Review negative entries in '{col_name}' for refunds or unit sign errors.",
                        }
                    )
        elif inferred == "string":
            non_null_str = df[col_name].dropna().astype(str)
            if not non_null_str.empty and len(non_null_str) <= 50000:
                unique_raw = non_null_str.nunique()
                unique_norm = non_null_str.str.strip().str.lower().nunique()
                if unique_raw > unique_norm:
                    diff = unique_raw - unique_norm
                    casing_issues += diff
                    issues.append(
                        {
                            "id": f"casing_{col_name}",
                            "severity": "low",
                            "category": "Inconsistent Categories",
                            "column": col_name,
                            "affected_records": diff,
                            "message": f"'{col_name}' has {diff} category variation(s) differing only by whitespace or capitalization.",
                            "recommended_action": "Normalize whitespace and capitalization before grouping.",
                        }
                    )

    if any(i["category"] == "Missing Values" for i in issues):
        recommendations.append(
            "Use Create Cleaned Version to impute or filter missing fields safely."
        )

    # Transparent weighted quality score (0-100)
    completeness_pts = round(completeness_ratio * 45.0, 2)
    uniqueness_pts = round(max(0.0, (1.0 - min(1.0, duplicate_ratio * 3.0))) * 25.0, 2)
    validity_pts = round(validity_ratio * 20.0, 2)
    consistency_penalty = min(10.0, casing_issues * 0.5 + min(5.0, extreme_outlier_cols * 0.8))
    consistency_pts = round(max(0.0, 10.0 - consistency_penalty), 2)
    overall_score = round(
        min(100.0, completeness_pts + uniqueness_pts + validity_pts + consistency_pts), 1
    )

    breakdown = {
        "completeness_points": completeness_pts,
        "completeness_max": 45.0,
        "uniqueness_points": uniqueness_pts,
        "uniqueness_max": 25.0,
        "validity_points": validity_pts,
        "validity_max": 20.0,
        "consistency_points": consistency_pts,
        "consistency_max": 10.0,
        "formula": "Completeness (45%) + Uniqueness (25%) + Type Validity (20%) + Consistency (10%)",
    }
    return overall_score, breakdown, issues, list(dict.fromkeys(recommendations))


def _build_suggested_questions(
    columns_meta: list[dict[str, Any]],
) -> list[str]:
    """Generate actionable beginner-friendly questions strictly from real column names/roles."""
    by_role: dict[str, str] = {}
    num_cols: list[str] = []
    cat_cols: list[str] = []
    date_cols: list[str] = []
    for c in columns_meta:
        role = c["semantic_type"]
        if role not in by_role:
            by_role[role] = c["name"]
        if c["inferred_type"] == "number":
            num_cols.append(c["name"])
        elif c["inferred_type"] == "date" or role == "date":
            date_cols.append(c["name"])
        elif c["inferred_type"] == "string" and not c["is_identifier"]:
            cat_cols.append(c["name"])

    questions: list[str] = []
    rev = by_role.get("revenue") or by_role.get("currency")
    profit = by_role.get("profit")
    region = by_role.get("location")
    category = by_role.get("category") or by_role.get("segment")
    product = by_role.get("product")
    bool_flag = by_role.get("boolean_flag")

    if rev:
        questions.append(f"What is total {rev} and overall performance?")
    if date_cols and (rev or num_cols):
        metric = rev or num_cols[0]
        questions.append(f"How did {metric} trend month by month?")
    if region and (rev or num_cols):
        metric = rev or num_cols[0]
        questions.append(f"Which {region} performed best by {metric}?")
    if category and (profit or rev):
        metric = profit or rev or ""
        questions.append(f"Compare {metric} across {category}")
    if product and (rev or profit):
        metric = rev or profit or ""
        questions.append(f"Show top 10 {product} by {metric}")
    if profit:
        questions.append("Which records or items have negative profit?")
    if bool_flag:
        questions.append(f"What is the {bool_flag} rate across categories?")
    if len(num_cols) >= 2:
        questions.append(f"Are there correlations between {num_cols[0]} and {num_cols[1]}?")
    questions.append("Identify missing values, duplicates, and data quality issues")

    return questions[:8]


def profile_dataframe(df: pd.DataFrame, *, preview_limit: int = 100) -> ProfiledDataset:
    """Compute deep schema, semantic roles, statistics, date ranges, quality score, and suggestions."""
    row_count = int(len(df))
    col_count = int(len(df.columns))
    duplicate_count = int(df.duplicated().sum())
    total_cells = max(1, row_count * col_count)
    non_null_cells = int(df.notna().sum().sum())
    completeness_pct = round((non_null_cells / total_cells) * 100.0, 2)

    columns_meta: list[dict[str, Any]] = []
    numeric_df = pd.DataFrame()
    outlier_summary: dict[str, int] = {}
    date_ranges: dict[str, dict[str, Any]] = {}
    business_roles_detected: dict[str, list[str]] = {}

    for idx, col_name in enumerate(df.columns):
        series = df[col_name]
        inferred, invalid_count = _infer_column_type(series)
        missing_count = int(series.isna().sum())
        null_pct = round((missing_count / max(1, row_count)) * 100.0, 2)
        unique_count = int(series.nunique(dropna=True))
        col_dup_count = max(0, (row_count - missing_count) - unique_count)
        samples = [str(v) for v in series.dropna().head(25).tolist()]

        semantic_type, is_id, is_sensitive = _infer_semantic_role(
            col_name=col_name,
            physical_type=inferred,
            unique_count=unique_count,
            row_count=row_count,
            sample_values=samples,
        )
        business_roles_detected.setdefault(semantic_type, []).append(col_name)

        stats: dict[str, Any] = {}
        distribution: dict[str, Any] = {}

        if inferred == "number":
            cleaned = series
            if not pd.api.types.is_numeric_dtype(series):
                cleaned = series.astype(str).str.replace(r"[$,₹€£\s]", "", regex=True)
            numeric_vals = pd.to_numeric(cleaned, errors="coerce").dropna()
            if not numeric_vals.empty:
                numeric_df[col_name] = pd.to_numeric(cleaned, errors="coerce")
                q10 = _safe_float(numeric_vals.quantile(0.10))
                q25 = _safe_float(numeric_vals.quantile(0.25))
                q75 = _safe_float(numeric_vals.quantile(0.75))
                q90 = _safe_float(numeric_vals.quantile(0.90))
                outlier_count = 0
                lower = None
                upper = None
                if q25 is not None and q75 is not None:
                    iqr = q75 - q25
                    lower = round(q25 - 1.5 * iqr, 4)
                    upper = round(q75 + 1.5 * iqr, 4)
                    outlier_count = int(((numeric_vals < lower) | (numeric_vals > upper)).sum())
                outlier_summary[col_name] = outlier_count
                mode_series = numeric_vals.mode()
                stats = {
                    "sum": _safe_float(numeric_vals.sum()),
                    "mean": _safe_float(numeric_vals.mean()),
                    "median": _safe_float(numeric_vals.median()),
                    "mode": _safe_float(mode_series.iloc[0]) if not mode_series.empty else None,
                    "min": _safe_float(numeric_vals.min()),
                    "max": _safe_float(numeric_vals.max()),
                    "std_dev": _safe_float(numeric_vals.std(ddof=1))
                    if len(numeric_vals) > 1
                    else 0.0,
                    "variance": _safe_float(numeric_vals.var(ddof=1))
                    if len(numeric_vals) > 1
                    else 0.0,
                    "p10": q10,
                    "q25": q25,
                    "q75": q75,
                    "p90": q90,
                    "iqr_outliers": outlier_count,
                }
                distribution = {
                    "lower_fence": lower,
                    "upper_fence": upper,
                    "p10": q10,
                    "q25": q25,
                    "median": stats["median"],
                    "q75": q75,
                    "p90": q90,
                }
        elif inferred == "date":
            dt = pd.to_datetime(series, errors="coerce", format="mixed").dropna()
            if not dt.empty:
                min_dt = dt.min()
                max_dt = dt.max()
                span_days = int((max_dt - min_dt).days)
                date_ranges[col_name] = {
                    "min_date": min_dt.strftime("%Y-%m-%d"),
                    "max_date": max_dt.strftime("%Y-%m-%d"),
                    "span_days": span_days,
                }
                top_months = dt.dt.to_period("M").astype(str).value_counts().head(6)
                stats = {
                    "min_date": min_dt.strftime("%Y-%m-%d"),
                    "max_date": max_dt.strftime("%Y-%m-%d"),
                    "span_days": span_days,
                    "top_values": [
                        {"value": str(k), "count": int(v)} for k, v in top_months.items()
                    ],
                }
                distribution = {"periods_present": int(dt.dt.to_period("M").nunique())}
        else:
            vc = series.dropna().astype(str).value_counts()
            top_vals = vc.head(8)
            stats = {
                "top_values": [{"value": str(k), "count": int(v)} for k, v in top_vals.items()],
            }
            distribution = {
                "top_categories": [
                    {
                        "value": str(k),
                        "count": int(v),
                        "pct": round((int(v) / max(1, row_count - missing_count)) * 100.0, 2),
                    }
                    for k, v in top_vals.items()
                ]
            }

        columns_meta.append(
            {
                "column_index": idx,
                "name": col_name,
                "inferred_type": inferred,
                "semantic_type": semantic_type,
                "is_identifier": is_id,
                "is_sensitive": is_sensitive,
                "missing_count": missing_count,
                "null_pct": null_pct,
                "invalid_count": invalid_count,
                "unique_count": unique_count,
                "duplicate_count": col_dup_count,
                "stats": stats,
                "distribution": distribution,
            }
        )

    correlations: dict[str, dict[str, float | None]] = {}
    if len(numeric_df.columns) >= 2:
        corr_matrix = numeric_df.corr()
        for r_col in corr_matrix.columns:
            correlations[r_col] = {
                c_col: _safe_float(corr_matrix.loc[r_col, c_col]) for c_col in corr_matrix.columns
            }

    quality_score, quality_breakdown, quality_issues, recommendations = _detect_quality_issues(
        df, columns_meta, duplicate_count
    )

    preview_records: list[dict[str, Any]] = [
        {str(k): _json_cell(v) for k, v in row.items()}
        for row in df.head(preview_limit).to_dict(orient="records")
    ]

    missing_by_col = {c["name"]: c["missing_count"] for c in columns_meta}
    invalid_by_col = {c["name"]: c["invalid_count"] for c in columns_meta}
    suggested_questions = _build_suggested_questions(columns_meta)

    primary_date_range: dict[str, Any] | None = None
    if date_ranges:
        first_date_col = next(iter(date_ranges))
        primary_date_range = {"column": first_date_col, **date_ranges[first_date_col]}

    return ProfiledDataset(
        row_count=row_count,
        column_count=col_count,
        duplicate_count=duplicate_count,
        completeness_pct=completeness_pct,
        columns=columns_meta,
        preview_rows=preview_records,
        summary_stats={
            "numeric_columns": list(numeric_df.columns),
            "correlations": correlations,
            "outliers": outlier_summary,
            "date_ranges": date_ranges,
            "primary_date_range": primary_date_range,
            "business_roles": business_roles_detected,
        },
        quality_report={
            "row_count": row_count,
            "column_count": col_count,
            "duplicate_rows": duplicate_count,
            "completeness_pct": completeness_pct,
            "quality_score": quality_score,
            "quality_breakdown": quality_breakdown,
            "issues": quality_issues,
            "recommendations": recommendations,
            "missing_by_column": missing_by_col,
            "invalid_by_column": invalid_by_col,
            "outliers_by_column": outlier_summary,
        },
        source_metadata={
            "suggested_questions": suggested_questions,
            "primary_date_range": primary_date_range,
            "sensitive_columns": [c["name"] for c in columns_meta if c["is_sensitive"]],
            "identifier_columns": [c["name"] for c in columns_meta if c["is_identifier"]],
        },
    )


def __getattr__(name: str) -> Any:
    """Lazy re-export of engine symbols for existing imports without circular loading."""
    if name in {"AnalysisOperationRegistry", "build_chart_series"}:
        from app.processing.datasets import engine

        return getattr(engine, name)
    raise AttributeError(name)
