"""High-performance Excel parser with auto-detection of sheets and header rows."""
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import openpyxl
import pandas as pd

from backend.config import HEADER_SCAN_ROWS

try:
    from python_calamine import CalamineWorkbook
    HAS_CALAMINE = True
except ImportError:
    HAS_CALAMINE = False


# Column synonyms (normalized lowercase alphanumeric/single-space)
INVOICE_SCHEMA_ALIASES: Dict[str, List[str]] = {
    "po_number": ["po number", "po no", "purchase order", "po#", "po_number", "po num", "po"],
    "invoice_no": ["invoice no", "invoice number", "inv no", "inv number", "invoice_no", "invoice #", "document no"],
    "inv_date": ["inv date", "invoice date", "date format2", "date format 2", "inv_date", "doc date", "document date", "posting date"],
    "invoice_value": ["invoice value", "inv value", "invoice_value", "gross invoice value", "total invoice value"],
    "invoice_amount": ["invoice amount", "inv amount", "invoice_amount", "amount", "doc amount", "value"],
    "currency": ["currency", "curr", "crcy", "doc currency", "currency key", "invoice currency"],
    "ageing_days": ["ageing days-2", "ageing days 2", "aging days-2", "aging days 2", "ageing days", "aging days", "ageing", "aging"],
    "ageing_bucket": ["ageing bucket2", "ageing bucket 2", "aging bucket2", "aging bucket 2", "ageing bucket", "aging bucket", "bucket2", "bucket"],
    "supplier_name": ["supplier name", "supplier", "supplier_name"],
    "vendor_name": ["vendor name", "vendor", "vendor_name", "vendor description"],
    "cost_center_group_2": ["rev ccg2", "rev ccg 2", "rev_ccg2", "cost center group 2", "cost center group2", "sbg", "cc group 2", "cost centre group 2", "cost center grp 2"],
    "cost_center_group_1": ["cost center group1", "cost center group 1", "cc group 1", "cost centre group 1", "cost center grp 1"],
    "cost_center_name": ["cost center name", "cost centre name", "cost center", "cost centre", "cc name"],
    "category": ["category", "issue category", "cat", "main category"],
    "subcategory": ["subcategory", "sub category", "sub-category", "sub cat", "issue subcategory"],
    "action_owner": ["action owner", "owner", "resolution owner", "action_owner", "pending with"],
    "type_of": ["type of", "type", "po type", "material service", "material/service", "category type", "spend type"],
    "account_assignment": ["account assignment", "acct assignment", "acc assignment", "account assign", "acct assign cat", "a/c assignment"],
    "user_id": ["user id", "userid", "user_id", "created by", "requestor id", "requester id", "eid/hid", "eid", "hid"],
    "requestor": ["requestor", "requester", "requestor name", "requester name", "requested by", "user name"],
}

EMAIL_SCHEMA_ALIASES: Dict[str, List[str]] = {
    "eid_hid": ["eid/hid", "eid hid", "eid_hid", "eid", "hid", "emp id", "emp_id", "empid", "employee id", "user id", "requestor id", "requester id"],
    "email_id": ["email id", "email", "email_id", "mail id", "e-mail", "e-mail id", "user email", "requestor email"],
    "manager_id": ["manager id", "manager_id", "mgr id", "manager eid", "reporting manager id", "mgr eid/hid"],
    "manager_email_id": ["manager email id", "manager email", "manager_email_id", "sup id", "sup_id", "sup email", "sup email id", "supervisor email", "supervisor email id", "mgr email", "mgr email id", "manager e-mail", "reporting manager email"],
}

EID_REGEX = re.compile(r"\b([EH]\d{3,10})\b", re.IGNORECASE)
EID_LOOSE_REGEX = re.compile(r"([EH]\d{4,10})", re.IGNORECASE)


def _norm_header(val: Any) -> str:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return ""
    s = str(val).strip().lower()
    s = s.replace("\n", " ").replace("\r", " ").replace("\t", " ")
    s = re.sub(r"\s+", " ", s)
    return s


def _norm_compact(val: str) -> str:
    return re.sub(r"[^a-z0-9]", "", val.lower())


def match_columns(headers: List[str], alias_map: Dict[str, List[str]]) -> Tuple[Dict[str, str], int]:
    """Map canonical keys to actual column names using exact then compact matching."""
    norm_to_actual: Dict[str, str] = {}
    compact_to_actual: Dict[str, str] = {}
    for h in headers:
        if not h:
            continue
        nh = _norm_header(h)
        if nh and nh not in norm_to_actual:
            norm_to_actual[nh] = h
        ch = _norm_compact(nh)
        if ch and ch not in compact_to_actual:
            compact_to_actual[ch] = h

    matched: Dict[str, str] = {}
    used_actual: set = set()

    # Pass 1: exact normalized match
    for canon, aliases in alias_map.items():
        for a in aliases:
            na = _norm_header(a)
            if na in norm_to_actual and norm_to_actual[na] not in used_actual:
                matched[canon] = norm_to_actual[na]
                used_actual.add(norm_to_actual[na])
                break

    # Pass 2: compact alphanumeric match (handles spacing/punctuation diffs)
    for canon, aliases in alias_map.items():
        if canon in matched:
            continue
        for a in aliases:
            ca = _norm_compact(a)
            if ca in compact_to_actual and compact_to_actual[ca] not in used_actual:
                matched[canon] = compact_to_actual[ca]
                used_actual.add(compact_to_actual[ca])
                break

    # Score gives extra weight to high-value signature columns
    score = len(matched)
    return matched, score


def _make_unique_headers(raw_row: List[Any]) -> List[str]:
    seen: Dict[str, int] = {}
    result: List[str] = []
    for idx, val in enumerate(raw_row):
        name = "" if val is None else str(val).strip()
        if not name or name.lower() == "nan":
            name = f"__unnamed_{idx}"
        name = re.sub(r"\s+", " ", name)
        if name in seen:
            seen[name] += 1
            result.append(f"{name}_{seen[name]}")
        else:
            seen[name] = 0
            result.append(name)
    return result


def get_sheet_names(file_path: Path) -> List[str]:
    if HAS_CALAMINE:
        try:
            wb = CalamineWorkbook.from_path(str(file_path))
            return list(wb.sheet_names)
        except Exception:
            pass
    wb = openpyxl.load_workbook(str(file_path), read_only=True, data_only=True)
    try:
        return list(wb.sheetnames)
    finally:
        wb.close()


def _peek_rows(file_path: Path, sheet_name: str, max_rows: int = HEADER_SCAN_ROWS) -> List[List[Any]]:
    """Stream only the first `max_rows` rows without loading entire 100MB+ sheets into RAM."""
    try:
        wb = openpyxl.load_workbook(str(file_path), read_only=True, data_only=True)
        try:
            ws = wb[sheet_name]
            rows: List[List[Any]] = []
            for i, row in enumerate(ws.iter_rows(values_only=True)):
                if i >= max_rows:
                    break
                rows.append(list(row))
            return rows
        finally:
            wb.close()
    except Exception:
        if HAS_CALAMINE:
            wb = CalamineWorkbook.from_path(str(file_path))
            sheet = wb.get_sheet_by_name(sheet_name)
            return sheet.to_python(skip_empty_area=False)[:max_rows]
        raise


def detect_best_sheet_and_header(
    file_path: Path,
    alias_map: Dict[str, List[str]],
    preferred_sheet: Optional[str] = None,
    scan_rows: int = HEADER_SCAN_ROWS,
) -> Dict[str, Any]:
    """Scan first `scan_rows` of each sheet to find the true header row and best sheet."""
    sheets = get_sheet_names(file_path)
    if not sheets:
        raise ValueError("The uploaded Excel workbook contains no worksheets.")

    if preferred_sheet and preferred_sheet in sheets:
        candidates = [preferred_sheet]
    else:
        candidates = sheets

    best: Optional[Dict[str, Any]] = None
    sheet_summaries: List[Dict[str, Any]] = []

    for sheet_name in candidates:
        preview = _peek_rows(file_path, sheet_name, max_rows=scan_rows)
        sheet_best = None
        for row_idx, raw_row in enumerate(preview):
            if not raw_row:
                continue
            headers = _make_unique_headers(raw_row)
            non_empty = [h for h in headers if not h.startswith("__unnamed_")]
            if len(non_empty) < 2:
                continue
            matched, score = match_columns(headers, alias_map)
            # Slightly prefer earlier rows if tied, and rows with more real headers
            rank = (score, len(non_empty), -row_idx)
            if sheet_best is None or rank > sheet_best["rank"]:
                sheet_best = {
                    "sheet_name": sheet_name,
                    "header_row": row_idx,
                    "headers": headers,
                    "column_map": matched,
                    "score": score,
                    "rank": rank,
                }
        if sheet_best:
            sheet_summaries.append(
                {
                    "sheet_name": sheet_name,
                    "header_row": sheet_best["header_row"],
                    "matched_columns": sheet_best["score"],
                }
            )
            if best is None or sheet_best["rank"] > best["rank"]:
                best = sheet_best

    if best is None:
        raise ValueError(
            "Could not detect a valid header row within the first 10 rows of the Excel workbook."
        )

    return {
        "sheet_name": best["sheet_name"],
        "header_row": best["header_row"],
        "headers": best["headers"],
        "column_map": best["column_map"],
        "matched_count": best["score"],
        "available_sheets": sheets,
        "sheet_summaries": sheet_summaries,
    }


def _read_full_sheet(file_path: Path, sheet_name: str, header_row: int) -> pd.DataFrame:
    """Read an entire Excel sheet into pandas efficiently (calamine first, openpyxl fallback)."""
    engine = "calamine" if HAS_CALAMINE else "openpyxl"
    try:
        df = pd.read_excel(
            file_path,
            sheet_name=sheet_name,
            header=header_row,
            engine=engine,
            dtype=object,
        )
    except Exception:
        if engine == "calamine":
            df = pd.read_excel(
                file_path,
                sheet_name=sheet_name,
                header=header_row,
                engine="openpyxl",
                dtype=object,
            )
        else:
            raise
    # Clean column names consistently
    df.columns = _make_unique_headers(list(df.columns))
    # Drop completely blank rows
    df = df.dropna(how="all").reset_index(drop=True)
    return df


def _clean_str_series(s: pd.Series) -> pd.Series:
    def _conv(v: Any) -> str:
        if v is None or (isinstance(v, float) and pd.isna(v)):
            return ""
        if isinstance(v, float) and v.is_integer():
            return str(int(v))
        txt = str(v).strip()
        if txt.lower() in ("nan", "none", "nat"):
            return ""
        return txt

    return s.map(_conv).astype(str)


def _clean_date_series(s: pd.Series) -> pd.Series:
    def _conv(v: Any) -> str:
        if v is None or (isinstance(v, float) and pd.isna(v)):
            return ""
        if hasattr(v, "strftime"):
            try:
                return v.strftime("%Y-%m-%d")
            except Exception:
                pass
        txt = str(v).strip()
        if not txt or txt.lower() in ("nan", "none", "nat"):
            return ""
        parsed = pd.to_datetime(txt, errors="coerce")
        if pd.notna(parsed):
            return parsed.strftime("%Y-%m-%d")
        return txt

    return s.map(_conv).astype(str)


def _clean_num_series(s: pd.Series) -> pd.Series:
    txt = (
        s.astype(str)
        .str.replace("\xa0", "", regex=False)
        .str.replace(",", "", regex=False)
        .str.replace("$", "", regex=False)
        .str.replace("₹", "", regex=False)
        .str.replace("€", "", regex=False)
        .str.replace("£", "", regex=False)
        .str.replace(r"(?i)\b(?:INR|USD|EUR|GBP)\b", "", regex=True)
        .str.replace(r"(?i)\brs\.?", "", regex=True)
        .str.strip()
    )
    # Accounting negatives: "(1234.56)" -> "-1234.56"
    is_paren_neg = txt.str.match(r"^\(\s*(?:\d+(?:\.\d*)?|\.\d+)\s*\)$")
    txt = txt.where(~is_paren_neg, "-" + txt.str.strip("() ").str.strip())
    # Trailing minus: "1234.56-" -> "-1234.56"
    is_trail_neg = txt.str.match(r"^(?:\d+(?:\.\d*)?|\.\d+)\s*-$")
    txt = txt.where(~is_trail_neg, "-" + txt.str.rstrip("- ").str.strip())
    return pd.to_numeric(txt, errors="coerce")


def extract_eid_hid(user_id_val: str, requestor_val: str) -> str:
    """Extract EID/HID (e.g., E347975 or H136189) from User ID or Requestor text."""
    for raw in (user_id_val, requestor_val):
        if not raw:
            continue
        txt = str(raw).strip().upper()
        if not txt:
            continue
        m = EID_REGEX.search(txt)
        if m:
            return m.group(1).upper()
        m2 = EID_LOOSE_REGEX.search(txt)
        if m2:
            return m2.group(1).upper()
    # Fallback: if user_id is a clean single token identifier, keep uppercase
    fallback = str(user_id_val or requestor_val or "").strip().upper()
    if fallback and len(fallback) <= 24 and " " not in fallback:
        return fallback
    return "UNASSIGNED"


def normalize_invoice_dataframe(df: pd.DataFrame, col_map: Dict[str, str]) -> pd.DataFrame:
    """Create canonical normalized columns while keeping clean types for Parquet storage."""
    n = len(df)
    empty_str = pd.Series([""] * n, dtype=str)

    def get_str(key: str) -> pd.Series:
        col = col_map.get(key)
        if col and col in df.columns:
            return _clean_str_series(df[col])
        return empty_str.copy()

    def get_num(key: str) -> pd.Series:
        col = col_map.get(key)
        if col and col in df.columns:
            return _clean_num_series(df[col])
        return pd.Series([float("nan")] * n, dtype=float)

    def get_date(key: str) -> pd.Series:
        col = col_map.get(key)
        if col and col in df.columns:
            return _clean_date_series(df[col])
        return empty_str.copy()

    # Prefer Invoice Value, fall back to Invoice Amount if missing/blank
    inv_val = get_num("invoice_value")
    inv_amt = get_num("invoice_amount")
    primary_value = inv_val.fillna(inv_amt).fillna(0.0)

    # Supplier / Vendor name fallback
    supplier = get_str("supplier_name")
    vendor = get_str("vendor_name")
    vendor_display = supplier.where(supplier != "", vendor)
    vendor_display = vendor_display.where(vendor_display != "", "Unknown Vendor")

    # Cost Center Group 2 with fallback to Cost Center Group 1 / Cost Center Name
    cc2 = get_str("cost_center_group_2")
    cc1 = get_str("cost_center_group_1")
    cc_name = get_str("cost_center_name")
    cost_center = cc2.where(cc2 != "", cc1)
    cost_center = cost_center.where(cost_center != "", cc_name)
    cost_center = cost_center.where(cost_center != "", "Unspecified")

    currency = get_str("currency").str.upper().str.strip()
    currency = currency.where(currency != "", "USD")

    # Ageing Days-2 & Ageing Bucket2 (strictly preserved from sheet — NEVER recalculated)
    ageing_days = get_num("ageing_days")
    ageing_bucket = get_str("ageing_bucket")
    ageing_bucket = ageing_bucket.where(ageing_bucket != "", "Unspecified")

    category = get_str("category")
    category = category.where(category != "", "Uncategorized")

    subcategory = get_str("subcategory")
    subcategory = subcategory.where(subcategory != "", "General")

    action_owner = get_str("action_owner")
    action_owner = action_owner.where(action_owner != "", "Unassigned")

    type_of = get_str("type_of")
    type_of = type_of.where(type_of != "", "Unspecified")

    user_id = get_str("user_id")
    requestor = get_str("requestor")
    eid_hid = pd.Series(
        [extract_eid_hid(u, r) for u, r in zip(user_id.tolist(), requestor.tolist())],
        dtype=str,
    )
    requestor_display = requestor.where(requestor != "", user_id)
    requestor_display = requestor_display.where(requestor_display != "", eid_hid)

    norm = pd.DataFrame(
        {
            "po_number": get_str("po_number"),
            "invoice_no": get_str("invoice_no"),
            "inv_date": get_date("inv_date"),
            "invoice_value_orig": primary_value.astype(float),
            "invoice_value_raw": inv_val.astype(float),
            "invoice_amount_raw": inv_amt.astype(float),
            "currency": currency,
            "ageing_days": ageing_days.astype(float),
            "ageing_bucket": ageing_bucket,
            "vendor_name": vendor_display,
            "supplier_name": supplier,
            "vendor_name_raw": vendor,
            "cost_center_group_2": cost_center,
            "cost_center_group_1": cc1,
            "cost_center_name": cc_name,
            "category": category,
            "subcategory": subcategory,
            "action_owner": action_owner,
            "type_of": type_of,
            "account_assignment": get_str("account_assignment"),
            "user_id": user_id,
            "requestor": requestor_display,
            "eid_hid": eid_hid,
        }
    )

    # Filter out spurious empty rows and explicit Grand Total / Total subtotal rows
    # when both PO Number and Invoice No are blank.
    no_doc_id = (norm["po_number"] == "") & (norm["invoice_no"] == "")
    subtotal_labels = {"grand total", "total", "subtotal", "sub total"}
    is_subtotal_row = (
        norm["vendor_name"].str.strip().str.lower().isin(subtotal_labels)
        | norm["category"].str.strip().str.lower().isin(subtotal_labels)
        | norm["ageing_bucket"].str.strip().str.lower().isin(subtotal_labels)
        | norm["cost_center_group_2"].str.strip().str.lower().isin(subtotal_labels)
        | norm["requestor"].str.strip().str.lower().isin(subtotal_labels)
    )
    has_signal = (
        (norm["po_number"] != "")
        | (norm["invoice_no"] != "")
        | (norm["invoice_value_orig"] != 0)
    ) & ~(no_doc_id & is_subtotal_row)
    norm = norm.loc[has_signal].reset_index(drop=True)
    return norm


def parse_invoice_excel(
    file_path: Path,
    parquet_path: Path,
    preferred_sheet: Optional[str] = None,
) -> Dict[str, Any]:
    """Auto-detect header, parse invoice Excel, cache canonical table as Parquet."""
    detection = detect_best_sheet_and_header(
        file_path, INVOICE_SCHEMA_ALIASES, preferred_sheet=preferred_sheet
    )
    raw_df = _read_full_sheet(file_path, detection["sheet_name"], detection["header_row"])
    norm_df = normalize_invoice_dataframe(raw_df, detection["column_map"])

    if norm_df.empty:
        raise ValueError(
            "No invoice rows were found after header detection. Please verify the selected worksheet."
        )

    parquet_path.parent.mkdir(parents=True, exist_ok=True)
    norm_df.to_parquet(parquet_path, index=False, engine="pyarrow")

    return {
        "sheet_name": detection["sheet_name"],
        "header_row": detection["header_row"],
        "column_map": detection["column_map"],
        "row_count": int(len(norm_df)),
        "available_sheets": detection["available_sheets"],
        "sheet_summaries": detection["sheet_summaries"],
        "parser_engine": "calamine" if HAS_CALAMINE else "openpyxl",
    }


def _series_has_emails(s: pd.Series) -> bool:
    return bool(s.astype(str).str.contains("@", regex=False, na=False).any())


def parse_email_mapping_excel(
    file_path: Path,
    preferred_sheet: Optional[str] = None,
) -> Dict[str, Any]:
    """Auto-detect header and parse email mapping Excel (supports header & positional A/B/C)."""
    detection = detect_best_sheet_and_header(
        file_path, EMAIL_SCHEMA_ALIASES, preferred_sheet=preferred_sheet
    )
    col_map = dict(detection["column_map"])
    raw_df = _read_full_sheet(file_path, detection["sheet_name"], detection["header_row"])
    cols = list(raw_df.columns)

    # Positional fallback for A (Emp ID), B (Email ID), C (Manager Email ID / SUP Id), D (Manager Email ID)
    if len(cols) >= 3:
        if "eid_hid" not in col_map:
            col_map["eid_hid"] = cols[0]
        if "email_id" not in col_map:
            col_map["email_id"] = cols[1]

    # If matched manager_id column actually holds email addresses, promote it to manager_email_id
    if "manager_id" in col_map and "manager_email_id" not in col_map:
        mgr_col = col_map["manager_id"]
        if mgr_col in raw_df.columns and _series_has_emails(raw_df[mgr_col]):
            col_map["manager_email_id"] = mgr_col
            del col_map["manager_id"]

    # Check Col C (index 2) and Col D (index 3) for email addresses when manager_email_id is unmatched
    if "manager_email_id" not in col_map:
        used = {col_map.get("eid_hid"), col_map.get("email_id")}
        for idx in (2, 3):
            if idx < len(cols) and cols[idx] not in used and _series_has_emails(raw_df[cols[idx]]):
                col_map["manager_email_id"] = cols[idx]
                break

    if "eid_hid" not in col_map:
        raise ValueError(
            "Could not locate an Emp ID / EID column in the uploaded email mapping workbook."
        )
    if "email_id" not in col_map:
        raise ValueError(
            "Could not locate an Email ID column in the uploaded email mapping workbook."
        )

    eids = _clean_str_series(raw_df[col_map["eid_hid"]])
    emails = _clean_str_series(raw_df[col_map["email_id"]])
    mgr_ids = (
        _clean_str_series(raw_df[col_map["manager_id"]])
        if "manager_id" in col_map and col_map["manager_id"] in raw_df.columns
        else pd.Series([""] * len(raw_df), dtype=str)
    )
    mgr_emails = (
        _clean_str_series(raw_df[col_map["manager_email_id"]])
        if "manager_email_id" in col_map and col_map["manager_email_id"] in raw_df.columns
        else pd.Series([""] * len(raw_df), dtype=str)
    )

    contacts_by_eid: Dict[str, Dict[str, str]] = {}
    for eid, email, mgr_id, mgr_email in zip(eids, emails, mgr_ids, mgr_emails):
        norm_eid = extract_eid_hid(eid, "")
        if not norm_eid or norm_eid == "UNASSIGNED":
            continue
        clean_email = email.strip()
        if not clean_email:
            continue
        contacts_by_eid[norm_eid] = {
            "eid_hid": norm_eid,
            "email_id": clean_email,
            "manager_id": mgr_id.strip().upper(),
            "manager_email_id": mgr_email.strip(),
        }

    if not contacts_by_eid:
        raise ValueError("No valid EID/HID contact rows were found in the email mapping workbook.")

    return {
        "sheet_name": detection["sheet_name"],
        "header_row": detection["header_row"],
        "column_map": col_map,
        "contacts": list(contacts_by_eid.values()),
        "available_sheets": detection["available_sheets"],
    }
