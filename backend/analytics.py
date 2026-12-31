"""In-memory analytics engine with non-destructive INR -> USD conversion."""
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from backend.config import DEFAULT_INR_TO_USD_RATE


_DF_CACHE: Dict[str, Tuple[float, pd.DataFrame]] = {}


def load_cached_df(parquet_path: str) -> pd.DataFrame:
    """Load Parquet DataFrame with mtime-aware in-memory caching for instant filtering."""
    p = Path(parquet_path)
    if not p.exists():
        raise FileNotFoundError(f"Cached dataset not found: {parquet_path}")
    mtime = p.stat().st_mtime
    cached = _DF_CACHE.get(parquet_path)
    if cached and cached[0] == mtime:
        return cached[1].copy()
    df = pd.read_parquet(p, engine="pyarrow")
    _DF_CACHE[parquet_path] = (mtime, df)
    return df.copy()


def evict_cached_df(parquet_path: str) -> None:
    _DF_CACHE.pop(parquet_path, None)


def apply_fx_conversion(df: pd.DataFrame, fx_rate: float) -> pd.DataFrame:
    """Non-destructively compute `amount_usd` in memory from `invoice_value_orig` and `currency`."""
    out = df.copy()
    rate = fx_rate if fx_rate and fx_rate > 0 else DEFAULT_INR_TO_USD_RATE
    curr = out["currency"].astype(str).str.upper().str.strip()
    orig = pd.to_numeric(out["invoice_value_orig"], errors="coerce").fillna(0.0)
    is_inr = curr == "INR"
    out["amount_usd"] = np.where(is_inr, orig / rate, orig)
    out["is_converted_inr"] = is_inr
    return out


def bucket_sort_key(label: str) -> Tuple[int, int, str]:
    """Sort aging buckets naturally (0-30, 31-60, 61-90, 91-120, 120+, >120, etc.)."""
    s = str(label or "").strip().lower()
    if not s or s == "unspecified":
        return (9999, 9999, s)
    if "not due" in s or "current" in s:
        return (-1, 0, s)
    nums = [int(x) for x in re.findall(r"\d+", s)]
    if not nums:
        return (5000, 0, s)
    if ">" in s or "above" in s or "over" in s or "+" in s:
        return (nums[0] + 1, 9999, s)
    if "<" in s or "below" in s or "under" in s:
        return (0, nums[0], s)
    if len(nums) >= 2:
        return (nums[0], nums[1], s)
    return (nums[0], nums[0], s)


def is_bucket_over_90(bucket: str, ageing_days: Any) -> bool:
    """Check >90 days using Ageing Days-2 first, falling back to bucket text."""
    try:
        if ageing_days is not None and not pd.isna(ageing_days):
            return float(ageing_days) > 90.0
    except (TypeError, ValueError):
        pass
    s = str(bucket or "").lower()
    nums = [int(x) for x in re.findall(r"\d+", s)]
    if not nums:
        return False
    if "<" in s or "below" in s or "under" in s:
        return False
    if ">" in s or "over" in s or "above" in s or "+" in s:
        return nums[0] >= 90
    if len(nums) >= 2:
        return nums[0] >= 91 or (nums[1] > 90 and nums[0] >= 90)
    return nums[0] > 90


def is_bucket_120_plus(bucket: str) -> bool:
    s = str(bucket or "").lower()
    nums = [int(x) for x in re.findall(r"\d+", s)]
    if not nums:
        return False
    if "<" in s or "below" in s or "under" in s:
        return False
    if ">" in s or "over" in s or "above" in s or "+" in s:
        return nums[0] >= 120
    return nums[0] >= 120 or (len(nums) >= 2 and nums[1] > 120)


FIXED_AGING_BUCKETS = [
    "0 to 30",
    "31 to 60",
    "61 to 90",
    "91-100",
    "101 to 120",
    "120+ above",
]


def _match_aging_bucket_mask(df: pd.DataFrame, bucket_label: str) -> pd.Series:
    """Match a standard aging range using numeric `ageing_days`, with bucket-text fallback."""
    label = str(bucket_label or "").strip().lower()
    days = pd.to_numeric(df["ageing_days"], errors="coerce")
    has_days = days.notna()
    btxt = df["ageing_bucket"].astype(str).str.strip().str.lower()
    exact = btxt == label

    if label == "0 to 30":
        return (
            (has_days & (days <= 30))
            | (~has_days & btxt.str.contains(r"(?:^0\s*(?:to|-|–)\s*30\b|<\s*=?\s*30\b|below\s*30|under\s*30|current|not due)", regex=True, na=False))
            | exact
        )
    if label == "31 to 60":
        return (
            (has_days & (days >= 31) & (days <= 60))
            | (~has_days & btxt.str.contains(r"(?:\b31\s*(?:to|-|–)\s*60\b|\b30\s*(?:to|-|–)\s*60\b)", regex=True, na=False))
            | exact
        )
    if label == "61 to 90":
        return (
            (has_days & (days >= 61) & (days <= 90))
            | (~has_days & btxt.str.contains(r"(?:\b61\s*(?:to|-|–)\s*90\b|\b60\s*(?:to|-|–)\s*90\b)", regex=True, na=False))
            | exact
        )
    if label == "91-100":
        return (
            (has_days & (days >= 91) & (days <= 100))
            | (~has_days & btxt.str.contains(r"(?:\b91\s*(?:to|-|–)\s*100\b|\b90\s*(?:to|-|–)\s*100\b)", regex=True, na=False))
            | exact
        )
    if label == "101 to 120":
        return (
            (has_days & (days >= 101) & (days <= 120))
            | (~has_days & btxt.str.contains(r"(?:\b101\s*(?:to|-|–)\s*120\b|\b100\s*(?:to|-|–)\s*120\b)", regex=True, na=False))
            | exact
        )
    if label == "120+ above":
        return (
            (has_days & (days > 120))
            | (~has_days & btxt.str.contains(r"(?:120\s*\+|>\s*=?\s*120|120\s*(?:and\s*)?above|above\s*120|over\s*120|\b121\b)", regex=True, na=False))
            | exact
        )
    return exact


def apply_filters(
    df: pd.DataFrame,
    aging_buckets: Optional[List[str]] = None,
    cost_centers: Optional[List[str]] = None,
    categories: Optional[List[str]] = None,
    types: Optional[List[str]] = None,
) -> pd.DataFrame:
    mask = pd.Series(True, index=df.index)
    if aging_buckets:
        b_mask = pd.Series(False, index=df.index)
        for b in aging_buckets:
            b_mask |= _match_aging_bucket_mask(df, b)
        mask &= b_mask
    if cost_centers:
        mask &= df["cost_center_group_2"].isin(cost_centers)
    if categories:
        mask &= df["category"].isin(categories)
    if types:
        mask &= df["type_of"].isin(types)
    return df.loc[mask].copy()


def get_filter_options(df: pd.DataFrame) -> Dict[str, List[str]]:
    cost_centers = sorted(
        [v for v in df["cost_center_group_2"].dropna().astype(str).str.strip().unique().tolist() if v]
    )
    categories = sorted(
        [v for v in df["category"].dropna().astype(str).str.strip().unique().tolist() if v]
    )
    types = sorted(
        [v for v in df["type_of"].dropna().astype(str).str.strip().unique().tolist() if v]
    )
    return {
        "aging_buckets": list(FIXED_AGING_BUCKETS),
        "cost_centers": cost_centers,
        "categories": categories,
        "types": types,
    }


def _compute_kpis(df: pd.DataFrame) -> Dict[str, Any]:
    total_invoices = int(len(df))
    total_value_usd = float(df["amount_usd"].sum()) if total_invoices else 0.0
    inr_rows = int(df["is_converted_inr"].sum()) if total_invoices else 0

    if total_invoices:
        over90_mask = [
            is_bucket_over_90(b, d)
            for b, d in zip(df["ageing_bucket"].tolist(), df["ageing_days"].tolist())
        ]
        over90_df = df.loc[over90_mask]
        over_90_value_usd = float(over90_df["amount_usd"].sum())
        over_90_count = int(len(over90_df))
        over_90_pct = (over_90_value_usd / total_value_usd * 100.0) if total_value_usd > 0 else 0.0
    else:
        over_90_value_usd = 0.0
        over_90_count = 0
        over_90_pct = 0.0

    other_currencies = sorted(
        set(df["currency"].astype(str).str.upper().str.strip().tolist()) - {"USD", "INR", ""}
    ) if total_invoices else []

    return {
        "total_invoices": total_invoices,
        "total_value_usd": round(total_value_usd, 2),
        "over_90_value_usd": round(over_90_value_usd, 2),
        "over_90_count": over_90_count,
        "over_90_pct": round(over_90_pct, 2),
        "inr_row_count": inr_rows,
        "unmapped_currencies": other_currencies,
    }


def compute_summary(df: pd.DataFrame) -> Dict[str, Any]:
    kpis = _compute_kpis(df)
    total_val = kpis["total_value_usd"] or 0.0

    # Chart 1: Issue Category Exposure (USD)
    cat_grp = (
        df.groupby("category", as_index=False)
        .agg(amount_usd=("amount_usd", "sum"), count=("amount_usd", "count"))
        .sort_values("amount_usd", ascending=False)
    )
    category_exposure = [
        {
            "category": row["category"],
            "amount_usd": round(float(row["amount_usd"]), 2),
            "count": int(row["count"]),
            "pct": round(float(row["amount_usd"]) / total_val * 100.0, 2) if total_val > 0 else 0.0,
        }
        for _, row in cat_grp.iterrows()
    ]

    # Chart 2: Resolution Ownership (Action Owner)
    owner_grp = (
        df.groupby("action_owner", as_index=False)
        .agg(amount_usd=("amount_usd", "sum"), count=("amount_usd", "count"))
        .sort_values("amount_usd", ascending=False)
    )
    ownership = [
        {
            "owner": row["action_owner"],
            "amount_usd": round(float(row["amount_usd"]), 2),
            "count": int(row["count"]),
            "pct": round(float(row["amount_usd"]) / total_val * 100.0, 2) if total_val > 0 else 0.0,
        }
        for _, row in owner_grp.iterrows()
    ]

    # Chart 3: Ageing Buckets
    all_buckets = sorted(df["ageing_bucket"].dropna().unique().tolist(), key=bucket_sort_key)
    bucket_grp = (
        df.groupby("ageing_bucket", as_index=False)
        .agg(amount_usd=("amount_usd", "sum"), count=("amount_usd", "count"))
    )
    bucket_map = {r["ageing_bucket"]: r for _, r in bucket_grp.iterrows()}
    aging_buckets = []
    for b in all_buckets:
        r = bucket_map.get(b)
        amt = float(r["amount_usd"]) if r is not None else 0.0
        cnt = int(r["count"]) if r is not None else 0
        severity = "normal"
        if is_bucket_120_plus(b):
            severity = "critical"
        elif is_bucket_over_90(b, None):
            severity = "warning"
        aging_buckets.append(
            {
                "bucket": b,
                "amount_usd": round(amt, 2),
                "count": cnt,
                "pct": round(amt / total_val * 100.0, 2) if total_val > 0 else 0.0,
                "severity": severity,
            }
        )

    # Chart 4: Material vs. Services across Ageing Buckets
    type_values = sorted(df["type_of"].dropna().unique().tolist())
    pivot_type = (
        df.pivot_table(
            index="ageing_bucket",
            columns="type_of",
            values="amount_usd",
            aggfunc="sum",
            fill_value=0.0,
        )
    )
    pivot_type_cnt = (
        df.pivot_table(
            index="ageing_bucket",
            columns="type_of",
            values="invoice_no",
            aggfunc="count",
            fill_value=0,
        )
    )
    type_by_bucket = []
    for b in all_buckets:
        row_obj: Dict[str, Any] = {"bucket": b}
        counts_obj: Dict[str, int] = {}
        bucket_sum = 0.0
        for t in type_values:
            val = float(pivot_type.loc[b, t]) if (b in pivot_type.index and t in pivot_type.columns) else 0.0
            cnt = int(pivot_type_cnt.loc[b, t]) if (b in pivot_type_cnt.index and t in pivot_type_cnt.columns) else 0
            row_obj[t] = round(val, 2)
            counts_obj[t] = cnt
            bucket_sum += val
        row_obj["_counts"] = counts_obj
        row_obj["_total"] = round(bucket_sum, 2)
        type_by_bucket.append(row_obj)

    return {
        "kpis": kpis,
        "category_exposure": category_exposure,
        "ownership": ownership,
        "aging_buckets": aging_buckets,
        "type_series": type_values,
        "type_by_bucket": type_by_bucket,
    }


def _build_heatmap(df: pd.DataFrame, row_col: str, all_buckets: List[str]) -> Dict[str, Any]:
    if df.empty:
        return {"buckets": [], "rows": [], "max_value": 0.0, "total_value": 0.0}

    piv_val = df.pivot_table(
        index=row_col, columns="ageing_bucket", values="amount_usd", aggfunc="sum", fill_value=0.0
    )
    piv_cnt = df.pivot_table(
        index=row_col, columns="ageing_bucket", values="amount_usd", aggfunc="count", fill_value=0
    )

    grand_total = float(df["amount_usd"].sum())
    max_val = 0.0
    rows_out = []

    row_totals = piv_val.sum(axis=1).sort_values(ascending=False)
    for row_label in row_totals.index:
        cells = []
        r_total = float(row_totals[row_label])
        r_count = int(piv_cnt.loc[row_label].sum())
        for b in all_buckets:
            val = float(piv_val.loc[row_label, b]) if b in piv_val.columns else 0.0
            cnt = int(piv_cnt.loc[row_label, b]) if b in piv_cnt.columns else 0
            if val > max_val:
                max_val = val
            cells.append(
                {
                    "bucket": b,
                    "amount_usd": round(val, 2),
                    "count": cnt,
                    "pct_of_total": round(val / grand_total * 100.0, 2) if grand_total > 0 else 0.0,
                    "pct_of_row": round(val / r_total * 100.0, 2) if r_total > 0 else 0.0,
                    "is_critical": is_bucket_120_plus(b),
                    "is_warning": is_bucket_over_90(b, None) and not is_bucket_120_plus(b),
                }
            )
        rows_out.append(
            {
                "label": str(row_label),
                "total_usd": round(r_total, 2),
                "total_count": r_count,
                "pct_of_total": round(r_total / grand_total * 100.0, 2) if grand_total > 0 else 0.0,
                "cells": cells,
            }
        )

    col_totals = []
    for b in all_buckets:
        val = float(piv_val[b].sum()) if b in piv_val.columns else 0.0
        cnt = int(piv_cnt[b].sum()) if b in piv_cnt.columns else 0
        col_totals.append(
            {
                "bucket": b,
                "amount_usd": round(val, 2),
                "count": cnt,
                "pct_of_total": round(val / grand_total * 100.0, 2) if grand_total > 0 else 0.0,
                "is_critical": is_bucket_120_plus(b),
                "is_warning": is_bucket_over_90(b, None) and not is_bucket_120_plus(b),
            }
        )

    return {
        "buckets": all_buckets,
        "rows": rows_out,
        "col_totals": col_totals,
        "max_value": round(max_val, 2),
        "total_value": round(grand_total, 2),
    }


def compute_heatmaps(df: pd.DataFrame) -> Dict[str, Any]:
    all_buckets = sorted(df["ageing_bucket"].dropna().unique().tolist(), key=bucket_sort_key)
    return {
        "kpis": _compute_kpis(df),
        "category_matrix": _build_heatmap(df, "category", all_buckets),
        "cost_center_matrix": _build_heatmap(df, "cost_center_group_2", all_buckets),
    }


def compute_top_vendors(df: pd.DataFrame, limit: int = 25) -> Dict[str, Any]:
    if df.empty:
        return {
            "kpis": _compute_kpis(df),
            "categories": [],
            "chart_rows": [],
            "table_rows": [],
            "sbg_groups": [],
            "combined_rows": [],
            "grand_total_usd": 0.0,
            "grand_total_count": 0,
        }

    total_val = float(df["amount_usd"].sum())
    vendor_totals = (
        df.groupby("vendor_name", as_index=False)
        .agg(amount_usd=("amount_usd", "sum"), count=("amount_usd", "count"))
        .sort_values("amount_usd", ascending=False)
        .head(limit)
    )
    top_names = vendor_totals["vendor_name"].tolist()
    top_df = df[df["vendor_name"].isin(top_names)].copy()
    all_categories = sorted(top_df["category"].dropna().unique().tolist())

    # Chart rows: grouped by Cost Center (primary cost center per vendor) and colored by Issue Category
    vendor_primary_cc = (
        top_df.groupby(["vendor_name", "cost_center_group_2"], as_index=False)["amount_usd"]
        .sum()
        .sort_values("amount_usd", ascending=False)
        .drop_duplicates(subset=["vendor_name"])
        .set_index("vendor_name")["cost_center_group_2"]
        .to_dict()
    )

    piv_cat = top_df.pivot_table(
        index="vendor_name", columns="category", values="amount_usd", aggfunc="sum", fill_value=0.0
    )

    chart_rows = []
    for _, vrow in vendor_totals.iterrows():
        vname = vrow["vendor_name"]
        cc = vendor_primary_cc.get(vname, "Unspecified")
        entry: Dict[str, Any] = {
            "vendor_name": vname,
            "cost_center": cc,
            "label": f"{vname}",
            "total_usd": round(float(vrow["amount_usd"]), 2),
            "count": int(vrow["count"]),
            "pct": round(float(vrow["amount_usd"]) / total_val * 100.0, 2) if total_val > 0 else 0.0,
        }
        for c in all_categories:
            val = float(piv_cat.loc[vname, c]) if (vname in piv_cat.index and c in piv_cat.columns) else 0.0
            entry[c] = round(val, 2)
        chart_rows.append(entry)

    # Sort chart visually by Cost Center group then descending total value
    chart_rows.sort(key=lambda r: (r["cost_center"], -r["total_usd"]))

    # Expandable drill-down table: Vendor -> Category / Subcategory / Cost Center
    sub_grp = (
        top_df.groupby(["vendor_name", "subcategory", "category", "cost_center_group_2"], as_index=False)
        .agg(amount_usd=("amount_usd", "sum"), count=("amount_usd", "count"))
        .sort_values("amount_usd", ascending=False)
    )
    sub_map: Dict[str, List[Dict[str, Any]]] = {}
    for _, srow in sub_grp.iterrows():
        vname = srow["vendor_name"]
        sub_map.setdefault(vname, []).append(
            {
                "subcategory": srow["subcategory"],
                "category": srow["category"],
                "cost_center": srow["cost_center_group_2"],
                "amount_usd": round(float(srow["amount_usd"]), 2),
                "count": int(srow["count"]),
            }
        )

    table_rows = []
    for _, vrow in vendor_totals.iterrows():
        vname = vrow["vendor_name"]
        table_rows.append(
            {
                "vendor_name": vname,
                "primary_cost_center": vendor_primary_cc.get(vname, "Unspecified"),
                "amount_usd": round(float(vrow["amount_usd"]), 2),
                "count": int(vrow["count"]),
                "pct": round(float(vrow["amount_usd"]) / total_val * 100.0, 2) if total_val > 0 else 0.0,
                "subcategories": sub_map.get(vname, []),
            }
        )

    # SBG -> Vendor -> Category -> Subcategory grouped table structure (Top 25 vendors)
    sbg_leaf = (
        top_df.groupby(["cost_center_group_2", "vendor_name", "category", "subcategory"], as_index=False)
        .agg(amount_usd=("amount_usd", "sum"), count=("amount_usd", "count"))
        .sort_values(["cost_center_group_2", "vendor_name", "category", "subcategory"], ascending=True)
    )
    sbg_map: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}
    for _, lrow in sbg_leaf.iterrows():
        sbg_name = str(lrow["cost_center_group_2"])
        vname = str(lrow["vendor_name"])
        sbg_map.setdefault(sbg_name, {}).setdefault(vname, []).append(
            {
                "category": str(lrow["category"]),
                "subcategory": str(lrow["subcategory"]),
                "amount_usd": round(float(lrow["amount_usd"]), 2),
                "count": int(lrow["count"]),
            }
        )
    sbg_groups: List[Dict[str, Any]] = []
    for sbg_name in sorted(sbg_map.keys()):
        vendor_dict = sbg_map[sbg_name]
        vendors_list: List[Dict[str, Any]] = []
        sbg_usd = 0.0
        sbg_cnt = 0
        for vname in sorted(vendor_dict.keys()):
            rows_list = vendor_dict[vname]
            v_usd = sum(r["amount_usd"] for r in rows_list)
            v_cnt = sum(r["count"] for r in rows_list)
            sbg_usd += v_usd
            sbg_cnt += v_cnt
            vendors_list.append(
                {
                    "vendor_name": vname,
                    "total_usd": round(v_usd, 2),
                    "total_count": int(v_cnt),
                    "rows": rows_list,
                }
            )
        sbg_groups.append(
            {
                "sbg": sbg_name,
                "total_usd": round(sbg_usd, 2),
                "total_count": int(sbg_cnt),
                "vendors": vendors_list,
            }
        )
    grand_total_usd = round(float(top_df["amount_usd"].sum()), 2)
    grand_total_count = int(len(top_df))

    # Combined ranked rows: Top 25 vendors strictly in descending vendor total order (NOT separated by SBG)
    combined_grp = (
        top_df.groupby(["vendor_name", "cost_center_group_2", "category", "subcategory"], as_index=False)
        .agg(amount_usd=("amount_usd", "sum"), count=("amount_usd", "count"))
        .sort_values(["vendor_name", "amount_usd", "category", "subcategory"], ascending=[True, False, True, True])
    )
    combined_by_vendor: Dict[str, List[Dict[str, Any]]] = {}
    for _, crow in combined_grp.iterrows():
        vname = str(crow["vendor_name"])
        combined_by_vendor.setdefault(vname, []).append(
            {
                "sbg": str(crow["cost_center_group_2"]),
                "vendor_name": vname,
                "category": str(crow["category"]),
                "subcategory": str(crow["subcategory"]),
                "amount_usd": round(float(crow["amount_usd"]), 2),
                "count": int(crow["count"]),
            }
        )
    combined_rows: List[Dict[str, Any]] = []
    for rank, (_, vrow) in enumerate(vendor_totals.iterrows(), start=1):
        vname = str(vrow["vendor_name"])
        v_total_usd = round(float(vrow["amount_usd"]), 2)
        v_total_cnt = int(vrow["count"])
        for detail in combined_by_vendor.get(vname, []):
            combined_rows.append(
                {
                    "vendor_rank": rank,
                    "vendor_total_usd": v_total_usd,
                    "vendor_total_count": v_total_cnt,
                    **detail,
                }
            )

    return {
        "kpis": _compute_kpis(df),
        "categories": all_categories,
        "chart_rows": chart_rows,
        "table_rows": table_rows,
        "sbg_groups": sbg_groups,
        "combined_rows": combined_rows,
        "grand_total_usd": grand_total_usd,
        "grand_total_count": grand_total_count,
    }


def compute_vendor_requester_summary(df: pd.DataFrame) -> Dict[str, Any]:
    if df.empty:
        return {"kpis": _compute_kpis(df), "vendors": [], "requesters": []}

    total_val = float(df["amount_usd"].sum())

    v_grp = (
        df.groupby("vendor_name", as_index=False)
        .agg(amount_usd=("amount_usd", "sum"), count=("amount_usd", "count"))
        .sort_values("amount_usd", ascending=False)
    )
    vendors = [
        {
            "rank": idx + 1,
            "name": row["vendor_name"],
            "count": int(row["count"]),
            "amount_usd": round(float(row["amount_usd"]), 2),
            "pct_share": round(float(row["amount_usd"]) / total_val * 100.0, 2) if total_val > 0 else 0.0,
        }
        for idx, (_, row) in enumerate(v_grp.iterrows())
    ]

    r_grp = (
        df.groupby("eid_hid", as_index=False)
        .agg(
            amount_usd=("amount_usd", "sum"),
            count=("amount_usd", "count"),
            requestor=("requestor", "first"),
        )
        .sort_values("amount_usd", ascending=False)
    )
    requesters = [
        {
            "rank": idx + 1,
            "eid_hid": row["eid_hid"],
            "requestor": row["requestor"],
            "count": int(row["count"]),
            "amount_usd": round(float(row["amount_usd"]), 2),
            "pct_share": round(float(row["amount_usd"]) / total_val * 100.0, 2) if total_val > 0 else 0.0,
        }
        for idx, (_, row) in enumerate(r_grp.iterrows())
    ]

    return {
        "kpis": _compute_kpis(df),
        "vendors": vendors,
        "requesters": requesters,
    }


def compute_comparison(
    file_a_meta: Dict[str, Any],
    df_a: pd.DataFrame,
    file_b_meta: Dict[str, Any],
    df_b: pd.DataFrame,
) -> Dict[str, Any]:
    sum_a = compute_summary(df_a)
    sum_b = compute_summary(df_b)

    ka = sum_a["kpis"]
    kb = sum_b["kpis"]

    deltas = {
        "invoice_count_delta": kb["total_invoices"] - ka["total_invoices"],
        "invoice_count_pct": round(
            ((kb["total_invoices"] - ka["total_invoices"]) / ka["total_invoices"] * 100.0)
            if ka["total_invoices"] > 0
            else 0.0,
            2,
        ),
        "value_usd_delta": round(kb["total_value_usd"] - ka["total_value_usd"], 2),
        "value_usd_pct": round(
            ((kb["total_value_usd"] - ka["total_value_usd"]) / ka["total_value_usd"] * 100.0)
            if ka["total_value_usd"] > 0
            else 0.0,
            2,
        ),
        "over_90_value_delta": round(kb["over_90_value_usd"] - ka["over_90_value_usd"], 2),
        "over_90_pct_delta": round(kb["over_90_pct"] - ka["over_90_pct"], 2),
    }

    # Merge aging buckets
    all_b = sorted(
        list(
            set([x["bucket"] for x in sum_a["aging_buckets"]])
            | set([x["bucket"] for x in sum_b["aging_buckets"]])
        ),
        key=bucket_sort_key,
    )
    map_a_b = {x["bucket"]: x["amount_usd"] for x in sum_a["aging_buckets"]}
    map_b_b = {x["bucket"]: x["amount_usd"] for x in sum_b["aging_buckets"]}
    bucket_compare = [
        {
            "bucket": b,
            "file_a": round(map_a_b.get(b, 0.0), 2),
            "file_b": round(map_b_b.get(b, 0.0), 2),
            "delta": round(map_b_b.get(b, 0.0) - map_a_b.get(b, 0.0), 2),
        }
        for b in all_b
    ]

    # Merge top categories
    all_c = sorted(
        list(
            set([x["category"] for x in sum_a["category_exposure"]])
            | set([x["category"] for x in sum_b["category_exposure"]])
        )
    )
    map_a_c = {x["category"]: x["amount_usd"] for x in sum_a["category_exposure"]}
    map_b_c = {x["category"]: x["amount_usd"] for x in sum_b["category_exposure"]}
    category_compare = sorted(
        [
            {
                "category": c,
                "file_a": round(map_a_c.get(c, 0.0), 2),
                "file_b": round(map_b_c.get(c, 0.0), 2),
                "delta": round(map_b_c.get(c, 0.0) - map_a_c.get(c, 0.0), 2),
            }
            for c in all_c
        ],
        key=lambda r: max(r["file_a"], r["file_b"]),
        reverse=True,
    )

    return {
        "file_a": {"id": file_a_meta["id"], "label": file_a_meta["label"], "kpis": ka},
        "file_b": {"id": file_b_meta["id"], "label": file_b_meta["label"], "kpis": kb},
        "deltas": deltas,
        "bucket_compare": bucket_compare,
        "category_compare": category_compare,
    }


def compute_multi_comparison(
    files_with_dfs: List[Tuple[Dict[str, Any], pd.DataFrame]],
) -> Dict[str, Any]:
    """Compare 2 to 6 files side-by-side with current (last) vs previous deltas."""
    files_out: List[Dict[str, Any]] = []
    summaries: List[Tuple[Dict[str, Any], Dict[str, Any]]] = []
    all_buckets_set = set()
    all_cats_set = set()

    for meta, df in files_with_dfs:
        s = compute_summary(df)
        summaries.append((meta, s))
        files_out.append(
            {
                "id": meta["id"],
                "label": meta["label"],
                "uploaded_at": meta.get("uploaded_at", ""),
                "is_recent": bool(meta.get("is_recent", False)),
                "kpis": s["kpis"],
            }
        )
        for b in s["aging_buckets"]:
            all_buckets_set.add(b["bucket"])
        for c in s["category_exposure"]:
            all_cats_set.add(c["category"])

    # Current (last selected) vs Previous (second-to-last selected)
    prev_k = summaries[-2][1]["kpis"] if len(summaries) >= 2 else summaries[-1][1]["kpis"]
    curr_k = summaries[-1][1]["kpis"]
    prev_label = summaries[-2][0]["label"] if len(summaries) >= 2 else summaries[-1][0]["label"]
    curr_label = summaries[-1][0]["label"]
    prev_id = summaries[-2][0]["id"] if len(summaries) >= 2 else summaries[-1][0]["id"]
    curr_id = summaries[-1][0]["id"]

    deltas_vs_previous = {
        "current_label": curr_label,
        "previous_label": prev_label,
        "invoice_count": curr_k["total_invoices"] - prev_k["total_invoices"],
        "invoice_count_pct": round(
            ((curr_k["total_invoices"] - prev_k["total_invoices"]) / prev_k["total_invoices"] * 100.0)
            if prev_k["total_invoices"] > 0
            else 0.0,
            2,
        ),
        "value_usd": round(curr_k["total_value_usd"] - prev_k["total_value_usd"], 2),
        "value_usd_pct": round(
            ((curr_k["total_value_usd"] - prev_k["total_value_usd"]) / prev_k["total_value_usd"] * 100.0)
            if prev_k["total_value_usd"] > 0
            else 0.0,
            2,
        ),
        "over_90_value_usd": round(curr_k["over_90_value_usd"] - prev_k["over_90_value_usd"], 2),
        "over_90_pct": round(curr_k["over_90_pct"] - prev_k["over_90_pct"], 2),
    }

    # Ageing breakup matrix across all selected files
    sorted_buckets = sorted(list(all_buckets_set), key=bucket_sort_key)
    bucket_maps = {
        meta["id"]: {x["bucket"]: {"amount_usd": x["amount_usd"], "count": x["count"]} for x in s["aging_buckets"]}
        for meta, s in summaries
    }
    ageing_breakup = []
    for b in sorted_buckets:
        values = {}
        for meta, _ in summaries:
            fid = meta["id"]
            cell = bucket_maps[fid].get(b, {"amount_usd": 0.0, "count": 0})
            values[fid] = {"amount_usd": round(float(cell["amount_usd"]), 2), "count": int(cell["count"])}
        curr_cell = values.get(curr_id, {"amount_usd": 0.0, "count": 0})
        prev_cell = values.get(prev_id, {"amount_usd": 0.0, "count": 0})
        ageing_breakup.append(
            {
                "bucket": b,
                "values": values,
                "current_vs_prev_delta": round(curr_cell["amount_usd"] - prev_cell["amount_usd"], 2),
                "current_vs_prev_count_delta": int(curr_cell["count"] - prev_cell["count"]),
            }
        )

    # Category summary matrix across all selected files
    cat_maps = {
        meta["id"]: {x["category"]: {"amount_usd": x["amount_usd"], "count": x["count"]} for x in s["category_exposure"]}
        for meta, s in summaries
    }
    category_summary = []
    for c in sorted(list(all_cats_set)):
        values = {}
        max_amt = 0.0
        for meta, _ in summaries:
            fid = meta["id"]
            cell = cat_maps[fid].get(c, {"amount_usd": 0.0, "count": 0})
            amt = round(float(cell["amount_usd"]), 2)
            if amt > max_amt:
                max_amt = amt
            values[fid] = {"amount_usd": amt, "count": int(cell["count"])}
        curr_cell = values.get(curr_id, {"amount_usd": 0.0, "count": 0})
        prev_cell = values.get(prev_id, {"amount_usd": 0.0, "count": 0})
        category_summary.append(
            {
                "category": c,
                "values": values,
                "current_vs_prev_delta": round(curr_cell["amount_usd"] - prev_cell["amount_usd"], 2),
                "current_vs_prev_count_delta": int(curr_cell["count"] - prev_cell["count"]),
                "_sort_key": max_amt,
            }
        )
    category_summary.sort(key=lambda r: r["_sort_key"], reverse=True)
    for row in category_summary:
        row.pop("_sort_key", None)

    return {
        "files": files_out,
        "deltas_vs_previous": deltas_vs_previous,
        "ageing_breakup": ageing_breakup,
        "category_summary": category_summary,
    }


def compute_trend(files_with_dfs: List[Tuple[Dict[str, Any], pd.DataFrame]]) -> Dict[str, Any]:
    points = []
    for meta, df in files_with_dfs:
        kpis = _compute_kpis(df)
        points.append(
            {
                "file_id": meta["id"],
                "label": meta["label"],
                "uploaded_at": meta["uploaded_at"],
                "is_recent": meta["is_recent"],
                "total_invoices": kpis["total_invoices"],
                "total_value_usd": kpis["total_value_usd"],
                "over_90_value_usd": kpis["over_90_value_usd"],
                "over_90_pct": kpis["over_90_pct"],
            }
        )
    return {"points": points}
