"""In-memory analytics engine with non-destructive INR -> USD conversion."""
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd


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
    rate = fx_rate if fx_rate and fx_rate > 0 else 94.46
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
    if ">" in s or "over" in s or "above" in s or "+" in s:
        return nums[0] >= 90
    if len(nums) >= 2:
        return nums[0] >= 91 or nums[1] > 90 and nums[0] >= 90
    return nums[0] > 90


def is_bucket_120_plus(bucket: str) -> bool:
    s = str(bucket or "").lower()
    nums = [int(x) for x in re.findall(r"\d+", s)]
    if not nums:
        return False
    if ">" in s or "over" in s or "above" in s or "+" in s:
        return nums[0] >= 120
    return nums[0] >= 120 or (len(nums) >= 2 and nums[1] > 120)


def apply_filters(
    df: pd.DataFrame,
    aging_buckets: Optional[List[str]] = None,
    cost_centers: Optional[List[str]] = None,
    categories: Optional[List[str]] = None,
    types: Optional[List[str]] = None,
) -> pd.DataFrame:
    mask = pd.Series(True, index=df.index)
    if aging_buckets:
        mask &= df["ageing_bucket"].isin(aging_buckets)
    if cost_centers:
        mask &= df["cost_center_group_2"].isin(cost_centers)
    if categories:
        mask &= df["category"].isin(categories)
    if types:
        mask &= df["type_of"].isin(types)
    return df.loc[mask].copy()


def get_filter_options(df: pd.DataFrame) -> Dict[str, List[str]]:
    buckets = sorted(df["ageing_bucket"].dropna().unique().tolist(), key=bucket_sort_key)
    cost_centers = sorted(df["cost_center_group_2"].dropna().unique().tolist())
    categories = sorted(df["category"].dropna().unique().tolist())
    types = sorted(df["type_of"].dropna().unique().tolist())
    return {
        "aging_buckets": buckets,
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
        return {"kpis": _compute_kpis(df), "categories": [], "chart_rows": [], "table_rows": []}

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

    return {
        "kpis": _compute_kpis(df),
        "categories": all_categories,
        "chart_rows": chart_rows,
        "table_rows": table_rows,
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
