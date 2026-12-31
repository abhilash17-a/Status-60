"""Classic Desktop Outlook email bot (direct send via win32com.client mail.Send())."""
import html
import math
import re
from typing import Any, Dict, List, Optional

import pandas as pd

from backend.analytics import apply_fx_conversion, load_cached_df


# Strict 10-column schema required for Tab 6 email tables
EMAIL_TABLE_COLUMNS = [
    ("po_number", "PO Number"),
    ("invoice_no", "Invoice No"),
    ("inv_date", "Invoice Date"),
    ("invoice_value_usd", "Invoice Value"),
    ("ageing_days", "Ageing"),
    ("vendor_name", "Vendor"),
    ("cost_center_group_2", "Cost Center Group 2"),
    ("category", "Category"),
    ("subcategory", "Sub Category"),
    ("account_assignment", "Account Assignment"),
]


def _fmt_usd(val: float) -> str:
    try:
        v = float(val)
        if math.isnan(v):
            return "$0.00"
        return f"${v:,.2f}"
    except (TypeError, ValueError):
        return "$0.00"


def _fmt_ageing(val: Any) -> str:
    try:
        if val is None or pd.isna(val):
            return ""
        v = float(val)
        if math.isnan(v):
            return ""
        return f"{int(round(v))}"
    except (TypeError, ValueError):
        return str(val or "")


def _safe_substitute(template: str, context: Dict[str, str]) -> str:
    out = template
    for key, value in context.items():
        out = out.replace("{" + key + "}", value)
    return out


def build_html_table(rows: List[Dict[str, str]]) -> str:
    headers_html = "".join(
        f'<th style="background-color:#0F172A;color:#FFFFFF;padding:8px 10px;'
        f'border:1px solid #CBD5E1;text-align:left;font-size:12px;white-space:nowrap;">'
        f'{html.escape(label)}</th>'
        for _, label in EMAIL_TABLE_COLUMNS
    )
    body_rows = []
    for i, row in enumerate(rows):
        bg = "#FFFFFF" if i % 2 == 0 else "#F8FAFC"
        tds = []
        for key, _ in EMAIL_TABLE_COLUMNS:
            align = "right" if key in ("invoice_value_usd", "ageing_days") else "left"
            tds.append(
                f'<td style="background-color:{bg};color:#1E293B;padding:6px 10px;'
                f'border:1px solid #CBD5E1;font-size:12px;text-align:{align};white-space:nowrap;">'
                f'{html.escape(str(row.get(key, "")))}</td>'
            )
        body_rows.append(f"<tr>{''.join(tds)}</tr>")

    return (
        '<table style="border-collapse:collapse;font-family:Segoe UI,Arial,sans-serif;'
        'width:100%;max-width:1200px;border:1px solid #CBD5E1;">'
        f"<thead><tr>{headers_html}</tr></thead>"
        f"<tbody>{''.join(body_rows)}</tbody>"
        "</table>"
    )


def build_plain_table(rows: List[Dict[str, str]]) -> str:
    lines = [" | ".join(label for _, label in EMAIL_TABLE_COLUMNS)]
    lines.append("-" * len(lines[0]))
    for row in rows:
        lines.append(" | ".join(str(row.get(key, "")) for key, _ in EMAIL_TABLE_COLUMNS))
    return "\n".join(lines)


def _normalize_outlook_addresses(raw: str) -> str:
    """Normalize comma/semicolon-separated emails into Outlook COM semicolon format."""
    if not raw:
        return ""
    parts = [p.strip() for p in re.split(r"[;,\n]+", str(raw)) if p.strip()]
    # Deduplicate while preserving order
    seen = set()
    cleaned = []
    for p in parts:
        key = p.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(p)
    return "; ".join(cleaned)


def check_outlook_availability() -> Dict[str, Any]:
    """Check whether pywin32 and Classic Desktop Outlook COM server are available."""
    try:
        import win32com.client  # noqa: F401
        import pythoncom  # noqa: F401
    except ImportError:
        return {
            "available": False,
            "new_outlook_detected": False,
            "reason": "pywin32 is not installed on this Python environment.",
        }

    try:
        import winreg
        for root, subkey in (
            (winreg.HKEY_CLASSES_ROOT, r"Outlook.Application"),
            (winreg.HKEY_CURRENT_USER, r"Software\Classes\Outlook.Application"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Classes\Outlook.Application"),
        ):
            try:
                with winreg.OpenKey(root, subkey):
                    return {
                        "available": True,
                        "new_outlook_detected": False,
                        "reason": "Classic Desktop Outlook COM registration detected.",
                    }
            except OSError:
                continue
        return {
            "available": False,
            "new_outlook_detected": True,
            "reason": (
                "Classic Desktop Outlook (OUTLOOK.EXE / Outlook.Application COM) is not installed or "
                "registered on this machine. Note: The 'New Outlook for Windows' app does not support "
                "Python COM direct sending. Switch to or install Classic Desktop Outlook to send emails directly."
            ),
        }
    except Exception as exc:
        return {
            "available": False,
            "new_outlook_detected": False,
            "reason": f"Could not verify Classic Desktop Outlook COM registration: {exc}",
        }


def build_email_groups(
    recent_file: Dict[str, Any],
    contacts_map: Dict[str, Dict[str, Any]],
    fx_rate: float,
    subject_template: str,
    body_template: str,
) -> Dict[str, Any]:
    """Group Recent file rows strictly by EID/HID and join against email mapping."""
    df = load_cached_df(recent_file["parquet_path"])
    df = apply_fx_conversion(df, fx_rate)

    groups: List[Dict[str, Any]] = []
    missing_eids: List[Dict[str, Any]] = []

    for eid, grp in df.groupby("eid_hid", sort=True):
        eid_key = str(eid or "UNASSIGNED").strip().upper()
        contact = contacts_map.get(eid_key)
        to_email = (contact.get("email_id", "") if contact else "").strip()
        cc_email = (contact.get("manager_email_id", "") if contact else "").strip()
        manager_id = (contact.get("manager_id", "") if contact else "").strip()
        is_missing = not bool(to_email)

        # Sort invoices oldest first by ageing days descending
        grp_sorted = grp.sort_values(
            by=["ageing_days", "amount_usd"], ascending=[False, False], na_position="last"
        )

        requestor_name = ""
        for val in grp_sorted["requestor"].tolist():
            if val and str(val).strip() and str(val).strip().upper() != eid_key:
                requestor_name = str(val).strip()
                break
        if not requestor_name:
            requestor_name = eid_key

        table_rows: List[Dict[str, str]] = []
        for _, r in grp_sorted.iterrows():
            table_rows.append(
                {
                    "po_number": str(r.get("po_number", "") or ""),
                    "invoice_no": str(r.get("invoice_no", "") or ""),
                    "inv_date": str(r.get("inv_date", "") or ""),
                    "invoice_value_usd": _fmt_usd(r.get("amount_usd", 0.0)),
                    "ageing_days": _fmt_ageing(r.get("ageing_days")),
                    "vendor_name": str(r.get("vendor_name", "") or ""),
                    "cost_center_group_2": str(r.get("cost_center_group_2", "") or ""),
                    "category": str(r.get("category", "") or ""),
                    "subcategory": str(r.get("subcategory", "") or ""),
                    "account_assignment": str(r.get("account_assignment", "") or ""),
                }
            )

        invoice_count = len(table_rows)
        total_usd = float(grp_sorted["amount_usd"].sum())

        html_table = build_html_table(table_rows)
        plain_table = build_plain_table(table_rows)

        ctx_plain = {
            "EID": eid_key,
            "REQUESTOR": requestor_name,
            "COUNT": str(invoice_count),
            "TABLE": plain_table,
        }
        ctx_html = {
            "EID": html.escape(eid_key),
            "REQUESTOR": html.escape(requestor_name),
            "COUNT": str(invoice_count),
            "TABLE": html_table,
        }

        rendered_subject = _safe_substitute(subject_template, ctx_plain)
        rendered_body_text = _safe_substitute(body_template, ctx_plain)

        # Build clean HTML body preserving line breaks outside the table
        if "{TABLE}" in body_template:
            parts = body_template.split("{TABLE}")
            rendered_parts = []
            for idx, part in enumerate(parts):
                esc_part = html.escape(_safe_substitute(part, {
                    "EID": eid_key,
                    "REQUESTOR": requestor_name,
                    "COUNT": str(invoice_count),
                })).replace("\n", "<br>")
                rendered_parts.append(esc_part)
                if idx < len(parts) - 1:
                    rendered_parts.append(f"<div style='margin:14px 0;'>{html_table}</div>")
            inner_html = "".join(rendered_parts)
        else:
            inner_html = (
                html.escape(rendered_body_text).replace("\n", "<br>")
                + f"<div style='margin:14px 0;'>{html_table}</div>"
            )

        rendered_body_html = (
            '<div style="font-family:Segoe UI,Arial,sans-serif;font-size:13px;color:#1E293B;line-height:1.5;">'
            f"{inner_html}</div>"
        )

        entry = {
            "eid_hid": eid_key,
            "requestor": requestor_name,
            "to_email": to_email,
            "cc_email": cc_email,
            "manager_id": manager_id,
            "is_missing_email": is_missing,
            "invoice_count": invoice_count,
            "total_usd": round(total_usd, 2),
            "subject": rendered_subject,
            "body_text": rendered_body_text,
            "body_html": rendered_body_html,
            "table_rows": table_rows,
        }
        groups.append(entry)
        if is_missing:
            missing_eids.append(
                {
                    "eid_hid": eid_key,
                    "requestor": requestor_name,
                    "invoice_count": invoice_count,
                    "total_usd": round(total_usd, 2),
                }
            )

    # Sort highest exposure first
    groups.sort(key=lambda g: g["total_usd"], reverse=True)
    missing_eids.sort(key=lambda m: m["total_usd"], reverse=True)

    return {
        "recent_file": {
            "id": recent_file["id"],
            "label": recent_file["label"],
            "original_filename": recent_file["original_filename"],
            "row_count": recent_file["row_count"],
        },
        "fx_rate": fx_rate,
        "total_groups": len(groups),
        "ready_groups": len([g for g in groups if not g["is_missing_email"]]),
        "missing_count": len(missing_eids),
        "missing_eids": missing_eids,
        "outlook": check_outlook_availability(),
        "columns": [label for _, label in EMAIL_TABLE_COLUMNS],
        "groups": groups,
    }


def _create_and_dispatch_mail(
    outlook_app: Any,
    to_email: str,
    cc_email: str,
    subject: str,
    body_html: str,
    send_directly: bool = True,
) -> Dict[str, Any]:
    """Create an Outlook MailItem and directly send (mail.Send()) or display if explicitly requested."""
    to_clean = _normalize_outlook_addresses(to_email)
    cc_clean = _normalize_outlook_addresses(cc_email)
    if not to_clean:
        raise ValueError("Missing recipient 'To' email address.")

    mail = outlook_app.CreateItem(0)  # olMailItem
    mail.To = to_clean
    if cc_clean:
        mail.CC = cc_clean
    mail.Subject = subject
    mail.HTMLBody = body_html

    if send_directly:
        # Resolve recipients explicitly so Outlook validates addresses before Send
        try:
            mail.Recipients.ResolveAll()
        except Exception:
            pass
        mail.Send()
        return {
            "status": "sent",
            "message": f"Email sent directly via Classic Outlook to {to_clean}"
            + (f" (CC: {cc_clean})" if cc_clean else ""),
        }

    mail.Display(False)
    return {"status": "displayed", "message": "Draft opened in Classic Desktop Outlook."}


def send_email_via_classic_outlook(
    to_email: str,
    cc_email: str,
    subject: str,
    body_html: str,
    send_directly: bool = True,
) -> Dict[str, Any]:
    """Send a single email directly via Classic Desktop Outlook COM (`mail.Send()`)."""
    status = check_outlook_availability()
    if not status["available"]:
        raise RuntimeError(status["reason"])

    import pythoncom
    import win32com.client

    pythoncom.CoInitialize()
    try:
        outlook = win32com.client.Dispatch("Outlook.Application")
        return _create_and_dispatch_mail(
            outlook,
            to_email=to_email,
            cc_email=cc_email,
            subject=subject,
            body_html=body_html,
            send_directly=send_directly,
        )
    finally:
        pythoncom.CoUninitialize()


def send_batch_via_classic_outlook(
    groups: List[Dict[str, Any]],
    send_directly: bool = True,
) -> Dict[str, Any]:
    """Send a batch of emails reusing a single Outlook.Application COM instance."""
    status = check_outlook_availability()
    if not status["available"]:
        raise RuntimeError(status["reason"])

    import pythoncom
    import win32com.client

    sent_items: List[Dict[str, str]] = []
    errors: List[Dict[str, str]] = []

    pythoncom.CoInitialize()
    try:
        outlook = win32com.client.Dispatch("Outlook.Application")
        for g in groups:
            eid = g["eid_hid"]
            if g.get("is_missing_email") or not _normalize_outlook_addresses(g.get("to_email", "")):
                errors.append({"eid_hid": eid, "error": "Missing recipient email address"})
                continue
            try:
                res = _create_and_dispatch_mail(
                    outlook,
                    to_email=g["to_email"],
                    cc_email=g.get("cc_email", ""),
                    subject=g["subject"],
                    body_html=g["body_html"],
                    send_directly=send_directly,
                )
                sent_items.append(
                    {
                        "eid_hid": eid,
                        "to_email": _normalize_outlook_addresses(g["to_email"]),
                        "cc_email": _normalize_outlook_addresses(g.get("cc_email", "")),
                        "subject": g["subject"],
                        "invoice_count": g["invoice_count"],
                        "message": res["message"],
                    }
                )
            except Exception as exc:
                errors.append({"eid_hid": eid, "error": str(exc)})
    finally:
        pythoncom.CoUninitialize()

    return {
        "sent": len(sent_items),
        "sent_items": sent_items,
        "errors": errors,
    }


def open_draft_in_classic_outlook(
    to_email: str,
    cc_email: str,
    subject: str,
    body_html: str,
) -> Dict[str, Any]:
    """Backward-compatible helper that opens an Outlook window when explicitly requested."""
    return send_email_via_classic_outlook(
        to_email=to_email,
        cc_email=cc_email,
        subject=subject,
        body_html=body_html,
        send_directly=False,
    )
