"""FastAPI backend for STATUS 60 | Invoice Aging & Bottleneck Tracker."""
import re
import shutil
import tempfile
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.analytics import (
    apply_filters,
    apply_fx_conversion,
    compute_comparison,
    compute_heatmaps,
    compute_multi_comparison,
    compute_summary,
    compute_top_vendors,
    compute_trend,
    compute_vendor_requester_summary,
    evict_cached_df,
    get_filter_options,
    load_cached_df,
)
from backend.auth import UserContext, get_current_user
from backend.config import (
    CACHE_DIR,
    DEFAULT_INR_TO_USD_RATE,
    FRONTEND_DIST_DIR,
    MAX_QUEUED_FILES,
    UPLOADS_DIR,
)
from backend.database import (
    clear_email_contacts,
    delete_file_record,
    get_email_contact_count,
    get_email_contacts,
    get_email_contacts_map,
    get_file,
    get_fx_rate,
    get_recent_email_logs,
    get_recent_file,
    get_setting,
    init_db,
    insert_file_record,
    list_files,
    log_email_action,
    replace_email_contacts,
    set_recent_file,
    set_setting,
    update_file_label,
    utc_now_iso,
)
from backend.exporters import export_excel_bytes, export_html_snapshot, export_pdf_bytes
from backend.outlook_bot import (
    build_email_groups,
    check_outlook_availability,
    send_batch_via_classic_outlook,
    send_email_via_classic_outlook,
)
from backend.parser import (
    EMAIL_SCHEMA_ALIASES,
    INVOICE_SCHEMA_ALIASES,
    detect_best_sheet_and_header,
    parse_email_mapping_excel,
    parse_invoice_excel,
)


init_db()

app = FastAPI(
    title="STATUS 60 | Invoice Aging & Bottleneck Tracker",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _safe_filename(name: str) -> str:
    base = Path(name or "upload.xlsx").name
    return re.sub(r"[^a-zA-Z0-9._\- ]+", "_", base).strip() or "upload.xlsx"


async def _stream_upload_to_path(upload: UploadFile, dest: Path, chunk_size: int = 4 * 1024 * 1024) -> int:
    """Stream large uploads (100MB+) to disk in 4MB chunks without loading into RAM."""
    total = 0
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("wb") as out:
        while True:
            chunk = await upload.read(chunk_size)
            if not chunk:
                break
            out.write(chunk)
            total += len(chunk)
    await upload.close()
    return total


def _remove_file_artifacts(record: Dict[str, Any]) -> None:
    evict_cached_df(record.get("parquet_path", ""))
    for key in ("stored_path", "parquet_path"):
        raw = record.get(key)
        if raw:
            try:
                p = Path(raw)
                if p.exists():
                    p.unlink()
            except OSError:
                pass


def _resolve_file(file_id: Optional[str]) -> Dict[str, Any]:
    if file_id:
        rec = get_file(file_id)
        if not rec:
            raise HTTPException(status_code=404, detail="Selected file was not found in queue.")
        return rec
    recent = get_recent_file()
    if recent:
        return recent
    files = list_files()
    if files:
        return files[-1]
    raise HTTPException(status_code=404, detail="No invoice files have been uploaded yet.")


def _load_filtered_df(
    file_id: Optional[str],
    fx_rate: Optional[float],
    aging_buckets: Optional[List[str]],
    cost_centers: Optional[List[str]],
    categories: Optional[List[str]],
    types: Optional[List[str]],
):
    rec = _resolve_file(file_id)
    effective_fx = fx_rate if (fx_rate and fx_rate > 0) else get_fx_rate()
    raw_df = load_cached_df(rec["parquet_path"])
    fx_df = apply_fx_conversion(raw_df, effective_fx)
    filtered_df = apply_filters(
        fx_df,
        aging_buckets=aging_buckets,
        cost_centers=cost_centers,
        categories=categories,
        types=types,
    )
    return rec, effective_fx, fx_df, filtered_df


def _format_filters_summary(
    aging_buckets: Optional[List[str]],
    cost_centers: Optional[List[str]],
    categories: Optional[List[str]],
    types: Optional[List[str]],
) -> str:
    parts = []
    if aging_buckets:
        parts.append(f"Ageing Bucket: {', '.join(aging_buckets)}")
    if cost_centers:
        parts.append(f"SBG: {', '.join(cost_centers)}")
    if categories:
        parts.append(f"Category: {', '.join(categories)}")
    if types:
        parts.append(f"Type: {', '.join(types)}")
    return " | ".join(parts) if parts else "None (All Rows)"


# ---------------------------------------------------------------------------
# Pydantic Models
# ---------------------------------------------------------------------------

class FxRatePayload(BaseModel):
    fx_rate: float = Field(..., gt=0, description="INR per 1 USD exchange rate")


class LabelPayload(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)


class EmailTemplatePayload(BaseModel):
    subject: str = Field(..., min_length=1, max_length=500)
    body: str = Field(..., min_length=1, max_length=20000)


class SendOutlookSinglePayload(BaseModel):
    eid_hid: str
    subject_override: Optional[str] = None
    body_override: Optional[str] = None
    fx_rate: Optional[float] = None
    send_directly: bool = True
    include_manager_cc: bool = True


class SendOutlookBatchPayload(BaseModel):
    eid_hids: List[str]
    fx_rate: Optional[float] = None
    send_directly: bool = True
    include_manager_cc: bool = True


class ExportPayload(BaseModel):
    format: str = Field(..., pattern="^(xlsx|pdf|html)$")
    file_id: Optional[str] = None
    fx_rate: Optional[float] = None
    aging_buckets: Optional[List[str]] = None
    cost_centers: Optional[List[str]] = None
    categories: Optional[List[str]] = None
    types: Optional[List[str]] = None
    compare_file_a: Optional[str] = None
    compare_file_b: Optional[str] = None
    view_name: Optional[str] = "Summary View"


# ---------------------------------------------------------------------------
# Core State & Settings
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    return {"status": "ok", "app": "STATUS 60 | Invoice Aging & Bottleneck Tracker"}


@app.get("/api/state")
def get_state(
    active_file_id: Optional[str] = Query(default=None),
    user: UserContext = Depends(get_current_user),
):
    files = list_files()
    recent = get_recent_file()
    active_file = None
    if active_file_id:
        active_file = next((f for f in files if f["id"] == active_file_id), None)
    if active_file is None:
        active_file = recent or (files[-1] if files else None)

    filter_options = {
        "aging_buckets": [],
        "cost_centers": [],
        "categories": [],
        "types": [],
    }
    if active_file:
        try:
            df = load_cached_df(active_file["parquet_path"])
            filter_options = get_filter_options(df)
        except Exception:
            pass

    return {
        "user": {
            "user_id": user.user_id,
            "display_name": user.display_name,
            "role": user.role,
        },
        "fx_rate": get_fx_rate(),
        "default_fx_rate": DEFAULT_INR_TO_USD_RATE,
        "max_files": MAX_QUEUED_FILES,
        "files": files,
        "recent_file_id": recent["id"] if recent else None,
        "active_file": active_file,
        "filter_options": filter_options,
        "email_mapping": {
            "contact_count": get_email_contact_count(),
            "filename": get_setting("email_mapping_filename", ""),
            "sheet_name": get_setting("email_mapping_sheet", ""),
            "updated_at": get_setting("email_mapping_updated_at", ""),
        },
        "email_template": {
            "subject": get_setting("email_subject", ""),
            "body": get_setting("email_body", ""),
        },
        "outlook": check_outlook_availability(),
    }


@app.put("/api/settings/fx-rate")
def update_fx_rate(payload: FxRatePayload):
    if payload.fx_rate <= 0 or payload.fx_rate > 10000:
        raise HTTPException(status_code=400, detail="Exchange rate must be a positive number.")
    set_setting("fx_rate", f"{payload.fx_rate:.6f}".rstrip("0").rstrip("."))
    return {"fx_rate": get_fx_rate()}


# ---------------------------------------------------------------------------
# File Upload & 6-File Queue Management
# ---------------------------------------------------------------------------

@app.post("/api/files/inspect")
async def inspect_excel_sheets(
    file: UploadFile = File(...),
    kind: str = Form("invoice"),
):
    """Inspect worksheets and auto-detected header row inside an Excel workbook."""
    if not file.filename or not file.filename.lower().endswith((".xlsx", ".xlsm")):
        await file.close()
        raise HTTPException(status_code=400, detail="Please select a valid .xlsx or .xlsm Excel workbook.")

    with tempfile.NamedTemporaryFile(delete=False, suffix=Path(file.filename).suffix) as tmp:
        tmp_path = Path(tmp.name)

    try:
        await _stream_upload_to_path(file, tmp_path)
        aliases = EMAIL_SCHEMA_ALIASES if kind == "email" else INVOICE_SCHEMA_ALIASES
        detection = detect_best_sheet_and_header(tmp_path, aliases)
        return {
            "filename": file.filename,
            "detected_sheet": detection["sheet_name"],
            "header_row_1based": detection["header_row"] + 1,
            "matched_columns": detection["matched_count"],
            "available_sheets": detection["available_sheets"],
            "sheet_summaries": detection["sheet_summaries"],
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass


@app.post("/api/files/upload")
async def upload_invoice_file(
    file: UploadFile = File(...),
    label: str = Form(...),
    is_recent: bool = Form(True),
    sheet_name: Optional[str] = Form(None),
    replace_file_id: Optional[str] = Form(None),
    user: UserContext = Depends(get_current_user),
):
    """Stream-upload a weekly invoice Excel workbook (supports 100MB+ files)."""
    clean_label = label.strip()
    if not clean_label:
        await file.close()
        raise HTTPException(status_code=400, detail="Please provide a display label for this file.")

    if not file.filename or not file.filename.lower().endswith((".xlsx", ".xlsm")):
        await file.close()
        raise HTTPException(status_code=400, detail="Only .xlsx and .xlsm Excel files are supported.")

    existing = list_files()
    # Enforce strict 6-file cap with NO auto-delete
    if len(existing) >= MAX_QUEUED_FILES and not replace_file_id:
        await file.close()
        return JSONResponse(
            status_code=409,
            content={
                "code": "QUEUE_FULL",
                "message": (
                    f"File queue is full ({MAX_QUEUED_FILES}/{MAX_QUEUED_FILES}). "
                    "Please choose which existing file to replace or delete before uploading."
                ),
                "files": existing,
            },
        )

    if replace_file_id:
        target = get_file(replace_file_id)
        if not target:
            await file.close()
            raise HTTPException(status_code=404, detail="The file selected for replacement does not exist.")

    file_id = uuid.uuid4().hex[:12]
    safe_name = _safe_filename(file.filename)
    stored_path = UPLOADS_DIR / f"{file_id}_{safe_name}"
    parquet_path = CACHE_DIR / f"{file_id}.parquet"

    try:
        file_size = await _stream_upload_to_path(file, stored_path)
        parsed = parse_invoice_excel(
            stored_path,
            parquet_path,
            preferred_sheet=sheet_name.strip() if sheet_name and sheet_name.strip() else None,
        )
    except Exception as exc:
        stored_path.unlink(missing_ok=True)
        parquet_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"Failed to parse Excel file: {exc}") from exc

    # If user explicitly chose to replace an existing file, delete it only AFTER the new file succeeds
    if replace_file_id:
        removed = delete_file_record(replace_file_id)
        if removed:
            _remove_file_artifacts(removed)

    # First file uploaded automatically becomes recent if none exist
    existing_after = list_files()
    mark_recent = bool(is_recent) or len(existing_after) == 0

    record = {
        "id": file_id,
        "label": clean_label,
        "original_filename": file.filename,
        "stored_path": str(stored_path),
        "parquet_path": str(parquet_path),
        "sheet_name": parsed["sheet_name"],
        "header_row": parsed["header_row"],
        "row_count": parsed["row_count"],
        "file_size_bytes": file_size,
        "column_map": parsed["column_map"],
        "is_recent": mark_recent,
        "uploaded_at": utc_now_iso(),
        "uploaded_by": user.user_id,
    }
    insert_file_record(record)

    return {
        "file": get_file(file_id),
        "parser_engine": parsed["parser_engine"],
        "available_sheets": parsed["available_sheets"],
        "header_row_1based": parsed["header_row"] + 1,
        "files": list_files(),
    }


@app.put("/api/files/{file_id}/recent")
def mark_file_recent(file_id: str):
    if not set_recent_file(file_id):
        raise HTTPException(status_code=404, detail="File not found.")
    return {"recent_file_id": file_id, "files": list_files()}


@app.put("/api/files/{file_id}/label")
def rename_file(file_id: str, payload: LabelPayload):
    if not update_file_label(file_id, payload.label):
        raise HTTPException(status_code=404, detail="File not found.")
    return {"file": get_file(file_id), "files": list_files()}


@app.delete("/api/files/{file_id}")
def delete_file(file_id: str):
    removed = delete_file_record(file_id)
    if not removed:
        raise HTTPException(status_code=404, detail="File not found.")
    _remove_file_artifacts(removed)
    # If the deleted file was Recent and others remain, do not silently hijack unless none exist
    return {"deleted_id": file_id, "files": list_files(), "recent_file_id": (get_recent_file() or {}).get("id")}


# ---------------------------------------------------------------------------
# Email Mapping Excel (Book3.xlsx)
# ---------------------------------------------------------------------------

@app.post("/api/email-mapping/upload")
async def upload_email_mapping(
    file: UploadFile = File(...),
    sheet_name: Optional[str] = Form(None),
):
    if not file.filename or not file.filename.lower().endswith((".xlsx", ".xlsm")):
        await file.close()
        raise HTTPException(status_code=400, detail="Only .xlsx and .xlsm Excel files are supported.")

    safe_name = _safe_filename(file.filename)
    dest = UPLOADS_DIR / f"email_mapping_{uuid.uuid4().hex[:8]}_{safe_name}"
    try:
        await _stream_upload_to_path(file, dest)
        parsed = parse_email_mapping_excel(
            dest,
            preferred_sheet=sheet_name.strip() if sheet_name and sheet_name.strip() else None,
        )
        count = replace_email_contacts(parsed["contacts"], file.filename, parsed["sheet_name"])
        return {
            "contact_count": count,
            "filename": file.filename,
            "sheet_name": parsed["sheet_name"],
            "header_row_1based": parsed["header_row"] + 1,
            "column_map": parsed["column_map"],
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse email mapping file: {exc}") from exc
    finally:
        # Remove old mapping file copies to keep uploads/ tidy (keep metadata in SQLite)
        dest.unlink(missing_ok=True)


@app.get("/api/email-mapping/contacts")
def list_email_contacts():
    return {
        "contact_count": get_email_contact_count(),
        "filename": get_setting("email_mapping_filename", ""),
        "contacts": get_email_contacts(),
    }


@app.delete("/api/email-mapping")
def delete_email_mapping():
    removed_filename = get_setting("email_mapping_filename", "")
    removed_count = get_email_contact_count()
    clear_email_contacts()
    for leftover in UPLOADS_DIR.glob("email_mapping_*"):
        try:
            if leftover.is_file():
                leftover.unlink(missing_ok=True)
        except OSError:
            pass
    if removed_filename:
        message = f"Deleted email mapping sheet '{removed_filename}' ({removed_count} contact(s) cleared)."
    elif removed_count:
        message = f"Cleared {removed_count} email mapping contact(s)."
    else:
        message = "No email mapping data to clear."
    return {
        "contact_count": 0,
        "filename": "",
        "sheet_name": "",
        "updated_at": "",
        "removed_count": removed_count,
        "removed_filename": removed_filename,
        "message": message,
    }


# ---------------------------------------------------------------------------
# Analytics Endpoints (Tabs 1 - 5)
# ---------------------------------------------------------------------------

@app.get("/api/analytics/summary")
def analytics_summary(
    file_id: Optional[str] = Query(default=None),
    fx_rate: Optional[float] = Query(default=None),
    aging_bucket: Optional[List[str]] = Query(default=None),
    cost_center: Optional[List[str]] = Query(default=None),
    category: Optional[List[str]] = Query(default=None),
    type_of: Optional[List[str]] = Query(default=None),
):
    rec, eff_fx, _, filtered_df = _load_filtered_df(
        file_id, fx_rate, aging_bucket, cost_center, category, type_of
    )
    data = compute_summary(filtered_df)
    data["file"] = {
        "id": rec["id"],
        "label": rec["label"],
        "original_filename": rec["original_filename"],
        "row_count": rec["row_count"],
        "is_recent": rec["is_recent"],
    }
    data["fx_rate"] = eff_fx
    return data


@app.get("/api/analytics/heatmaps")
def analytics_heatmaps(
    file_id: Optional[str] = Query(default=None),
    fx_rate: Optional[float] = Query(default=None),
    aging_bucket: Optional[List[str]] = Query(default=None),
    cost_center: Optional[List[str]] = Query(default=None),
    category: Optional[List[str]] = Query(default=None),
    type_of: Optional[List[str]] = Query(default=None),
):
    rec, eff_fx, _, filtered_df = _load_filtered_df(
        file_id, fx_rate, aging_bucket, cost_center, category, type_of
    )
    data = compute_heatmaps(filtered_df)
    data["file_id"] = rec["id"]
    data["fx_rate"] = eff_fx
    return data


@app.get("/api/analytics/top-vendors")
def analytics_top_vendors(
    file_id: Optional[str] = Query(default=None),
    fx_rate: Optional[float] = Query(default=None),
    limit: int = Query(default=25, ge=1, le=100),
    aging_bucket: Optional[List[str]] = Query(default=None),
    cost_center: Optional[List[str]] = Query(default=None),
    category: Optional[List[str]] = Query(default=None),
    type_of: Optional[List[str]] = Query(default=None),
):
    rec, eff_fx, _, filtered_df = _load_filtered_df(
        file_id, fx_rate, aging_bucket, cost_center, category, type_of
    )
    data = compute_top_vendors(filtered_df, limit=limit)
    data["file_id"] = rec["id"]
    data["fx_rate"] = eff_fx
    return data


@app.get("/api/analytics/vendor-requester")
def analytics_vendor_requester(
    file_id: Optional[str] = Query(default=None),
    fx_rate: Optional[float] = Query(default=None),
    aging_bucket: Optional[List[str]] = Query(default=None),
    cost_center: Optional[List[str]] = Query(default=None),
    category: Optional[List[str]] = Query(default=None),
    type_of: Optional[List[str]] = Query(default=None),
):
    rec, eff_fx, _, filtered_df = _load_filtered_df(
        file_id, fx_rate, aging_bucket, cost_center, category, type_of
    )
    data = compute_vendor_requester_summary(filtered_df)
    data["file_id"] = rec["id"]
    data["fx_rate"] = eff_fx
    return data


@app.get("/api/analytics/compare")
def analytics_compare(
    file_a: str = Query(...),
    file_b: str = Query(...),
    fx_rate: Optional[float] = Query(default=None),
):
    rec_a = _resolve_file(file_a)
    rec_b = _resolve_file(file_b)
    eff_fx = fx_rate if (fx_rate and fx_rate > 0) else get_fx_rate()
    df_a = apply_fx_conversion(load_cached_df(rec_a["parquet_path"]), eff_fx)
    df_b = apply_fx_conversion(load_cached_df(rec_b["parquet_path"]), eff_fx)
    result = compute_comparison(rec_a, df_a, rec_b, df_b)
    result["fx_rate"] = eff_fx
    return result


@app.get("/api/analytics/compare-multi")
def analytics_compare_multi(
    file_ids: List[str] = Query(...),
    fx_rate: Optional[float] = Query(default=None),
):
    unique_ids: List[str] = []
    for raw in file_ids:
        for part in str(raw or "").split(","):
            clean = part.strip()
            if clean and clean not in unique_ids:
                unique_ids.append(clean)
    if len(unique_ids) < 2:
        raise HTTPException(status_code=400, detail="Please select at least 2 files to compare.")
    eff_fx = fx_rate if (fx_rate and fx_rate > 0) else get_fx_rate()
    pairs = []
    for fid in unique_ids:
        rec = _resolve_file(fid)
        df = apply_fx_conversion(load_cached_df(rec["parquet_path"]), eff_fx)
        pairs.append((rec, df))
    result = compute_multi_comparison(pairs)
    result["fx_rate"] = eff_fx
    return result


@app.get("/api/analytics/trend")
def analytics_trend(fx_rate: Optional[float] = Query(default=None)):
    eff_fx = fx_rate if (fx_rate and fx_rate > 0) else get_fx_rate()
    files = list_files()
    pairs = []
    skipped_files: List[Dict[str, str]] = []
    for meta in files:
        try:
            df = apply_fx_conversion(load_cached_df(meta["parquet_path"]), eff_fx)
            pairs.append((meta, df))
        except Exception as exc:
            skipped_files.append(
                {
                    "id": meta.get("id", ""),
                    "label": meta.get("label", meta.get("original_filename", "Unknown")),
                    "error": str(exc),
                }
            )
    result = compute_trend(pairs)
    result["fx_rate"] = eff_fx
    result["total_queued"] = len(files)
    result["skipped_files"] = skipped_files
    return result


# ---------------------------------------------------------------------------
# Tab 6 — Classic Outlook Email Triggering Bot
# ---------------------------------------------------------------------------

@app.get("/api/email-bot/preview")
def email_bot_preview(
    fx_rate: Optional[float] = Query(default=None),
    include_cc: bool = Query(default=True),
):
    recent = get_recent_file()
    if not recent:
        return {
            "recent_file": None,
            "message": "No file is marked as Recent (Latest Data). Mark one in File Queue to trigger emails.",
            "include_manager_cc": bool(include_cc),
            "manager_cc_count": 0,
            "total_groups": 0,
            "ready_groups": 0,
            "missing_count": 0,
            "missing_eids": [],
            "outlook": check_outlook_availability(),
            "columns": [],
            "groups": [],
        }

    eff_fx = fx_rate if (fx_rate and fx_rate > 0) else get_fx_rate()
    contacts_map = get_email_contacts_map()
    subject_tpl = get_setting("email_subject", "")
    body_tpl = get_setting("email_body", "")
    try:
        return build_email_groups(
            recent,
            contacts_map,
            eff_fx,
            subject_tpl,
            body_tpl,
            include_manager_cc=include_cc,
        )
    except FileNotFoundError as exc:
        return JSONResponse(
            status_code=404,
            content={
                "recent_file": {
                    "id": recent["id"],
                    "label": recent["label"],
                    "original_filename": recent["original_filename"],
                    "row_count": recent["row_count"],
                },
                "message": f"Cached dataset for '{recent['label']}' is missing on disk. Please re-upload the file. ({exc})",
                "include_manager_cc": bool(include_cc),
                "manager_cc_count": 0,
                "total_groups": 0,
                "ready_groups": 0,
                "missing_count": 0,
                "missing_eids": [],
                "outlook": check_outlook_availability(),
                "columns": [],
                "groups": [],
            },
        )


@app.put("/api/email-bot/template")
def save_email_template(payload: EmailTemplatePayload):
    set_setting("email_subject", payload.subject)
    set_setting("email_body", payload.body)
    return {"subject": payload.subject, "body": payload.body}


@app.post("/api/email-bot/send-outlook")
@app.post("/api/email-bot/open-outlook")
def send_outlook_single(payload: SendOutlookSinglePayload):
    recent = get_recent_file()
    if not recent:
        raise HTTPException(status_code=400, detail="No file is currently marked as Recent (Latest Data).")

    eff_fx = payload.fx_rate if (payload.fx_rate and payload.fx_rate > 0) else get_fx_rate()
    contacts_map = get_email_contacts_map()
    subject_tpl = get_setting("email_subject", "")
    body_tpl = get_setting("email_body", "")
    preview = build_email_groups(
        recent,
        contacts_map,
        eff_fx,
        subject_tpl,
        body_tpl,
        include_manager_cc=payload.include_manager_cc,
    )

    target = next((g for g in preview["groups"] if g["eid_hid"] == payload.eid_hid.strip().upper()), None)
    if not target:
        raise HTTPException(status_code=404, detail=f"Requestor {payload.eid_hid} not found in Recent file.")
    if target["is_missing_email"]:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot send to {target['eid_hid']}: missing recipient Email ID in Email Mapping.",
        )

    subject = payload.subject_override or target["subject"]
    body_html = payload.body_override or target["body_html"]
    effective_cc = target["cc_email"] if payload.include_manager_cc else ""
    action_name = "send_email" if payload.send_directly else "display_draft"

    try:
        res = send_email_via_classic_outlook(
            to_email=target["to_email"],
            cc_email=effective_cc,
            subject=subject,
            body_html=body_html,
            send_directly=payload.send_directly,
            include_manager_cc=payload.include_manager_cc,
        )
        sent_at = utc_now_iso()
        log_email_action(
            recent["id"],
            target["eid_hid"],
            target["to_email"],
            effective_cc,
            subject,
            target["invoice_count"],
            action_name,
            "success",
            res["message"],
        )
        return {
            **res,
            "include_manager_cc": bool(payload.include_manager_cc),
            "sent_report": [
                {
                    "eid_hid": target["eid_hid"],
                    "requestor": target["requestor"],
                    "to_email": target["to_email"],
                    "cc_email": effective_cc,
                    "invoice_count": target["invoice_count"],
                    "total_usd": target["total_usd"],
                    "status": res["status"],
                    "message": res["message"],
                    "sent_at": sent_at,
                }
            ],
        }
    except Exception as exc:
        log_email_action(
            recent["id"],
            target["eid_hid"],
            target["to_email"],
            effective_cc,
            subject,
            target["invoice_count"],
            action_name,
            "error",
            str(exc),
        )
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/email-bot/send-outlook-batch")
@app.post("/api/email-bot/open-outlook-batch")
def send_outlook_batch(payload: SendOutlookBatchPayload):
    recent = get_recent_file()
    if not recent:
        raise HTTPException(status_code=400, detail="No file is currently marked as Recent (Latest Data).")

    eff_fx = payload.fx_rate if (payload.fx_rate and payload.fx_rate > 0) else get_fx_rate()
    contacts_map = get_email_contacts_map()
    preview = build_email_groups(
        recent,
        contacts_map,
        eff_fx,
        get_setting("email_subject", ""),
        get_setting("email_body", ""),
        include_manager_cc=payload.include_manager_cc,
    )

    outlook_status = check_outlook_availability()
    if not outlook_status["available"]:
        raise HTTPException(status_code=400, detail=outlook_status["reason"])

    wanted = {e.strip().upper() for e in payload.eid_hids if e and e.strip()}
    selected_groups = [g for g in preview["groups"] if g["eid_hid"] in wanted]
    if not selected_groups:
        raise HTTPException(status_code=400, detail="No matching requestors selected to send.")

    action_name = "send_email_batch" if payload.send_directly else "display_draft_batch"
    try:
        batch_result = send_batch_via_classic_outlook(
            selected_groups,
            send_directly=payload.send_directly,
            include_manager_cc=payload.include_manager_cc,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    for item in batch_result["sent_items"]:
        log_email_action(
            recent["id"],
            item["eid_hid"],
            item["to_email"],
            item["cc_email"],
            item["subject"],
            item["invoice_count"],
            action_name,
            "success",
            item["message"],
        )
    for err in batch_result["errors"]:
        g_match = next((g for g in selected_groups if g["eid_hid"] == err["eid_hid"]), {})
        log_email_action(
            recent["id"],
            err["eid_hid"],
            g_match.get("to_email", ""),
            g_match.get("cc_email", "") if payload.include_manager_cc else "",
            g_match.get("subject", ""),
            g_match.get("invoice_count", 0),
            action_name,
            "error",
            err["error"],
        )

    return {
        "sent": batch_result["sent"],
        "errors": batch_result["errors"],
        "include_manager_cc": bool(payload.include_manager_cc),
        "sent_report": batch_result.get("sent_report", []),
    }


@app.get("/api/email-bot/logs")
def email_logs(limit: int = Query(default=50, ge=1, le=200)):
    return {"logs": get_recent_email_logs(limit=limit)}


# ---------------------------------------------------------------------------
# Exports (Excel / PDF / HTML Snapshot)
# ---------------------------------------------------------------------------

@app.post("/api/export")
def export_report(payload: ExportPayload):
    rec, eff_fx, _, filtered_df = _load_filtered_df(
        payload.file_id,
        payload.fx_rate,
        payload.aging_buckets,
        payload.cost_centers,
        payload.categories,
        payload.types,
    )
    summary = compute_summary(filtered_df)
    comparison = None
    if payload.compare_file_a and payload.compare_file_b:
        rec_a = _resolve_file(payload.compare_file_a)
        rec_b = _resolve_file(payload.compare_file_b)
        df_a = apply_fx_conversion(load_cached_df(rec_a["parquet_path"]), eff_fx)
        df_b = apply_fx_conversion(load_cached_df(rec_b["parquet_path"]), eff_fx)
        comparison = compute_comparison(rec_a, df_a, rec_b, df_b)

    title = "Status 60 Report"
    filters_text = _format_filters_summary(
        payload.aging_buckets, payload.cost_centers, payload.categories, payload.types
    )

    if payload.format == "xlsx":
        data = export_excel_bytes(title, rec["label"], eff_fx, summary, filtered_df, comparison)
        return Response(
            content=data,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": 'attachment; filename="Status60_Report.xlsx"'},
        )
    if payload.format == "pdf":
        data = export_pdf_bytes(title, rec["label"], eff_fx, filters_text, summary, comparison)
        return Response(
            content=data,
            media_type="application/pdf",
            headers={"Content-Disposition": 'attachment; filename="Status60_Report.pdf"'},
        )
    html_content = export_html_snapshot(title, rec["label"], eff_fx, filters_text, summary, comparison)
    return HTMLResponse(
        content=html_content,
        headers={"Content-Disposition": 'attachment; filename="Status60_Report.html"'},
    )


# ---------------------------------------------------------------------------
# Serve built React frontend in production / one-click run_app.bat mode
# ---------------------------------------------------------------------------

if (FRONTEND_DIST_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST_DIR / "assets")), name="assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found.")
    if FRONTEND_DIST_DIR.exists():
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(FRONTEND_DIST_DIR.resolve()):
            return FileResponse(str(candidate))
        index_html = FRONTEND_DIST_DIR / "index.html"
        if index_html.exists():
            return FileResponse(str(index_html))
    return HTMLResponse(
        "<h2>STATUS 60 Backend Running</h2>"
        "<p>Frontend build not found in <code>frontend/dist</code>. "
        "Run <code>npm run build</code> inside <code>frontend/</code> or launch via <code>run_app.bat</code>.</p>"
    )
