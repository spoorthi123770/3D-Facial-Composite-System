"""SQLite persistence layer for saved facial composites."""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = PROJECT_ROOT / "backend" / "data" / "composites.db"


def get_db_path() -> Path:
    raw = os.getenv("DB_PATH", "").strip()
    return Path(raw) if raw else DEFAULT_DB_PATH


def _connect() -> sqlite3.Connection:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=10.0)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS composites (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                recall_text TEXT NOT NULL DEFAULT '',
                attributes_json TEXT NOT NULL,
                certainty_json TEXT NOT NULL,
                render_params_json TEXT NOT NULL,
                filename TEXT NOT NULL,
                image_bytes BLOB NOT NULL
            )
            """
        )
        conn.commit()


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "created_at": row["created_at"],
        "recall_text": row["recall_text"],
        "attributes": json.loads(row["attributes_json"]),
        "certainty": json.loads(row["certainty_json"]),
        "render_params": json.loads(row["render_params_json"]),
        "filename": row["filename"],
        "image_url": f"/api/composites/{row['id']}/image",
    }


def save_composite(
    *,
    recall_text: str,
    attributes: dict[str, Any],
    certainty: dict[str, Any],
    render_params: dict[str, Any],
    filename: str,
    image_bytes: bytes,
) -> dict[str, Any]:
    composite_id = uuid.uuid4().hex[:12]
    created_at = datetime.now(timezone.utc).isoformat()
    attributes_json = json.dumps(attributes)
    certainty_json = json.dumps(certainty)
    render_params_json = json.dumps(render_params)

    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO composites (
                id, created_at, recall_text, attributes_json,
                certainty_json, render_params_json, filename, image_bytes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                composite_id,
                created_at,
                recall_text,
                attributes_json,
                certainty_json,
                render_params_json,
                filename,
                sqlite3.Binary(image_bytes),
            ),
        )
        conn.commit()

    return {
        "id": composite_id,
        "created_at": created_at,
        "recall_text": recall_text,
        "attributes": attributes,
        "certainty": certainty,
        "render_params": render_params,
        "filename": filename,
        "image_url": f"/api/composites/{composite_id}/image",
    }


def list_composites() -> list[dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT id, created_at, recall_text, attributes_json,
                   certainty_json, render_params_json, filename
            FROM composites
            ORDER BY created_at DESC
            """
        ).fetchall()
    return [_row_to_dict(row) for row in rows]


def get_composite_image(composite_id: str) -> bytes | None:
    with _connect() as conn:
        row = conn.execute(
            "SELECT image_bytes FROM composites WHERE id = ?",
            (composite_id,),
        ).fetchone()
    if row is None or row["image_bytes"] is None:
        return None
    return bytes(row["image_bytes"])


def delete_composite(composite_id: str) -> bool:
    with _connect() as conn:
        cursor = conn.execute(
            "DELETE FROM composites WHERE id = ?",
            (composite_id,),
        )
        conn.commit()
        return cursor.rowcount > 0
