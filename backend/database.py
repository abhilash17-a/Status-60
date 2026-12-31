"""SQLite persistence layer for uploaded file queue, email mappings, settings, and templates."""
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from backend.config import DB_PATH, DEFAULT_INR_TO_USD_RATE


_OLD_DEFAULT_EMAIL_SUBJECT = "Action Required: {COUNT} Pending Aged Invoice(s) - {EID}"
_OLD_DEFAULT_EMAIL_BODY = (
    "Hello {REQUESTOR} ({EID}),\n\n"
    "The following {COUNT} invoice(s) are currently pending action in STATUS 60. "
    "Please review and provide status/resolution at the earliest:\n\n"
    "{TABLE}\n\n"
    "Thank you,\n"
    "Finance Operations"
)

DEFAULT_EMAIL_SUBJECT = "Action Required: Status 60 - {COUNT} Pending Aged Invoice(s) - {EID}"
DEFAULT_EMAIL_BODY = (
    "Hello {REQUESTOR} ({EID}),\n\n"
    "The following {COUNT} invoice(s) are currently pending action in STATUS 60. "
    "Please review and provide status/resolution at the earliest:\n\n"
    "{TABLE}\n\n"
    "Thanks & Regards,\n"
    "Vargheese Kumar C."
)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def get_conn():
    conn = sqlite3.connect(str(DB_PATH), timeout=15.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode=WAL;")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS files (
                id TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                original_filename TEXT NOT NULL,
                stored_path TEXT NOT NULL,
                parquet_path TEXT NOT NULL,
                sheet_name TEXT NOT NULL,
                header_row INTEGER NOT NULL,
                row_count INTEGER NOT NULL,
                file_size_bytes INTEGER NOT NULL,
                column_map_json TEXT NOT NULL,
                is_recent INTEGER NOT NULL DEFAULT 0,
                uploaded_at TEXT NOT NULL,
                uploaded_by TEXT NOT NULL DEFAULT 'local-user'
            );

            CREATE TABLE IF NOT EXISTS email_contacts (
                eid_hid TEXT PRIMARY KEY,
                email_id TEXT,
                manager_id TEXT,
                manager_email_id TEXT,
                raw_source_file TEXT,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS email_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                file_id TEXT NOT NULL,
                eid_hid TEXT NOT NULL,
                to_email TEXT,
                cc_email TEXT,
                subject TEXT NOT NULL,
                invoice_count INTEGER NOT NULL,
                action TEXT NOT NULL,
                status TEXT NOT NULL,
                message TEXT,
                created_at TEXT NOT NULL
            );
            """
        )

        # Ensure default settings exist without overwriting user changes
        defaults = {
            "fx_rate": str(DEFAULT_INR_TO_USD_RATE),
            "email_subject": DEFAULT_EMAIL_SUBJECT,
            "email_body": DEFAULT_EMAIL_BODY,
            "email_mapping_filename": "",
            "email_mapping_sheet": "",
            "email_mapping_updated_at": "",
        }
        now = utc_now_iso()
        for key, value in defaults.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
                (key, value, now),
            )

        # Migrate only untouched previous defaults; preserve any custom user templates
        conn.execute(
            "UPDATE settings SET value = ?, updated_at = ? WHERE key = 'email_subject' AND value = ?",
            (DEFAULT_EMAIL_SUBJECT, now, _OLD_DEFAULT_EMAIL_SUBJECT),
        )
        conn.execute(
            "UPDATE settings SET value = ?, updated_at = ? WHERE key = 'email_body' AND value = ?",
            (DEFAULT_EMAIL_BODY, now, _OLD_DEFAULT_EMAIL_BODY),
        )


def get_setting(key: str, default: str = "") -> str:
    with get_conn() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default


def set_setting(key: str, value: str) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO settings (key, value, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            """,
            (key, value, utc_now_iso()),
        )


def get_fx_rate() -> float:
    raw = get_setting("fx_rate", str(DEFAULT_INR_TO_USD_RATE))
    try:
        rate = float(raw)
        return rate if rate > 0 else DEFAULT_INR_TO_USD_RATE
    except (TypeError, ValueError):
        return DEFAULT_INR_TO_USD_RATE


def list_files() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM files ORDER BY uploaded_at ASC"
        ).fetchall()
    result = []
    for r in rows:
        item = dict(r)
        item["is_recent"] = bool(item["is_recent"])
        item["column_map"] = json.loads(item.pop("column_map_json") or "{}")
        result.append(item)
    return result


def get_file(file_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM files WHERE id = ?", (file_id,)).fetchone()
    if not row:
        return None
    item = dict(row)
    item["is_recent"] = bool(item["is_recent"])
    item["column_map"] = json.loads(item.pop("column_map_json") or "{}")
    return item


def get_recent_file() -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM files WHERE is_recent = 1 ORDER BY uploaded_at DESC LIMIT 1"
        ).fetchone()
    if not row:
        return None
    item = dict(row)
    item["is_recent"] = bool(item["is_recent"])
    item["column_map"] = json.loads(item.pop("column_map_json") or "{}")
    return item


def insert_file_record(record: Dict[str, Any]) -> None:
    with get_conn() as conn:
        if record.get("is_recent"):
            conn.execute("UPDATE files SET is_recent = 0")
        conn.execute(
            """
            INSERT INTO files (
                id, label, original_filename, stored_path, parquet_path,
                sheet_name, header_row, row_count, file_size_bytes,
                column_map_json, is_recent, uploaded_at, uploaded_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record["label"],
                record["original_filename"],
                record["stored_path"],
                record["parquet_path"],
                record["sheet_name"],
                int(record["header_row"]),
                int(record["row_count"]),
                int(record["file_size_bytes"]),
                json.dumps(record.get("column_map", {})),
                1 if record.get("is_recent") else 0,
                record["uploaded_at"],
                record.get("uploaded_by", "local-user"),
            ),
        )


def set_recent_file(file_id: str) -> bool:
    with get_conn() as conn:
        exists = conn.execute("SELECT 1 FROM files WHERE id = ?", (file_id,)).fetchone()
        if not exists:
            return False
        conn.execute("UPDATE files SET is_recent = 0")
        conn.execute("UPDATE files SET is_recent = 1 WHERE id = ?", (file_id,))
        return True


def update_file_label(file_id: str, label: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("UPDATE files SET label = ? WHERE id = ?", (label.strip(), file_id))
        return cur.rowcount > 0


def delete_file_record(file_id: str) -> Optional[Dict[str, Any]]:
    item = get_file(file_id)
    if not item:
        return None
    with get_conn() as conn:
        conn.execute("DELETE FROM files WHERE id = ?", (file_id,))
    return item


def replace_email_contacts(
    contacts: List[Dict[str, str]],
    source_filename: str,
    sheet_name: str,
) -> int:
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute("DELETE FROM email_contacts")
        conn.executemany(
            """
            INSERT INTO email_contacts (
                eid_hid, email_id, manager_id, manager_email_id, raw_source_file, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    c["eid_hid"],
                    c.get("email_id", ""),
                    c.get("manager_id", ""),
                    c.get("manager_email_id", ""),
                    source_filename,
                    now,
                )
                for c in contacts
            ],
        )
        for key, value in (
            ("email_mapping_filename", source_filename),
            ("email_mapping_sheet", sheet_name),
            ("email_mapping_updated_at", now),
        ):
            conn.execute(
                """
                INSERT INTO settings (key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (key, value, now),
            )
    return len(contacts)


def clear_email_contacts() -> None:
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute("DELETE FROM email_contacts")
        for key in ("email_mapping_filename", "email_mapping_sheet", "email_mapping_updated_at"):
            conn.execute(
                """
                INSERT INTO settings (key, value, updated_at)
                VALUES (?, '', ?)
                ON CONFLICT(key) DO UPDATE SET value = '', updated_at = excluded.updated_at
                """,
                (key, now),
            )


def get_email_contacts() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM email_contacts ORDER BY eid_hid ASC").fetchall()
    return [dict(r) for r in rows]


def get_email_contacts_map() -> Dict[str, Dict[str, Any]]:
    return {c["eid_hid"].strip().upper(): c for c in get_email_contacts()}


def get_email_contact_count() -> int:
    with get_conn() as conn:
        row = conn.execute("SELECT COUNT(*) AS cnt FROM email_contacts").fetchone()
        return int(row["cnt"]) if row else 0


def log_email_action(
    file_id: str,
    eid_hid: str,
    to_email: str,
    cc_email: str,
    subject: str,
    invoice_count: int,
    action: str,
    status: str,
    message: str = "",
) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO email_logs (
                file_id, eid_hid, to_email, cc_email, subject,
                invoice_count, action, status, message, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                file_id,
                eid_hid,
                to_email,
                cc_email,
                subject,
                int(invoice_count),
                action,
                status,
                message,
                utc_now_iso(),
            ),
        )


def get_recent_email_logs(limit: int = 50) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM email_logs ORDER BY id DESC LIMIT ?", (int(limit),)
        ).fetchall()
    return [dict(r) for r in rows]
