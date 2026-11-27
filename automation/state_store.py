"""SQLite state store for idempotent Meta Auto Post episode tracking."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = REPO_ROOT / "runtime" / "meta_autopost_state.db"
DONE_STATUSES = frozenset({"verified", "archived"})


class EpisodeStateStore:
    """Persists per-episode scheduling and verification state in SQLite."""

    def __init__(self, db_path: Optional[str | Path] = None) -> None:
        self.db_path = Path(db_path) if db_path else DEFAULT_DB_PATH
        self.init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def init_db(self) -> None:
        """Creates the episodes table if it does not exist."""
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS episodes (
                    episode_key TEXT PRIMARY KEY,
                    subfolder_name TEXT NOT NULL,
                    video_path TEXT NOT NULL,
                    scheduled_datetime TEXT DEFAULT '',
                    slot_type TEXT DEFAULT '',
                    status TEXT NOT NULL,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    last_error TEXT DEFAULT '',
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.commit()

    @staticmethod
    def _now_iso() -> str:
        return datetime.now(timezone.utc).isoformat(timespec="seconds")

    def get_episode(self, episode_key: str) -> Optional[dict[str, Any]]:
        """Fetches a single episode record by episode_key."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM episodes WHERE episode_key = ?",
                (episode_key,),
            ).fetchone()
            return dict(row) if row else None

    def is_done(self, episode_key: str) -> bool:
        """Returns True if episode is already verified or archived."""
        rec = self.get_episode(episode_key)
        return bool(rec and rec.get("status") in DONE_STATUSES)

    def upsert_episode(
        self,
        episode_key: str,
        subfolder_name: str,
        video_path: str,
        scheduled_datetime: str = "",
        slot_type: str = "",
        status: str = "planned",
        increment_attempts: bool = False,
        last_error: str = "",
    ) -> dict[str, Any]:
        """Inserts or updates an episode state row."""
        now = self._now_iso()
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT attempts FROM episodes WHERE episode_key = ?",
                (episode_key,),
            ).fetchone()
            attempts = (int(existing["attempts"]) if existing else 0) + (
                1 if increment_attempts else 0
            )
            conn.execute(
                """
                INSERT INTO episodes (
                    episode_key, subfolder_name, video_path,
                    scheduled_datetime, slot_type, status,
                    attempts, last_error, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(episode_key) DO UPDATE SET
                    subfolder_name = excluded.subfolder_name,
                    video_path = excluded.video_path,
                    scheduled_datetime = CASE
                        WHEN excluded.scheduled_datetime <> '' THEN excluded.scheduled_datetime
                        ELSE episodes.scheduled_datetime
                    END,
                    slot_type = CASE
                        WHEN excluded.slot_type <> '' THEN excluded.slot_type
                        ELSE episodes.slot_type
                    END,
                    status = excluded.status,
                    attempts = excluded.attempts,
                    last_error = excluded.last_error,
                    updated_at = excluded.updated_at
                """,
                (
                    episode_key,
                    subfolder_name,
                    video_path,
                    scheduled_datetime,
                    slot_type,
                    status,
                    attempts,
                    last_error,
                    now,
                ),
            )
            conn.commit()
        return self.get_episode(episode_key) or {}

    def mark_status(self, episode_key: str, status: str, error: str = "") -> None:
        """Updates status and last_error for an existing episode record."""
        now = self._now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE episodes
                SET status = ?, last_error = ?, updated_at = ?
                WHERE episode_key = ?
                """,
                (status, error, now, episode_key),
            )
            conn.commit()

    def list_recent(self, limit: int = 20) -> list[dict[str, Any]]:
        """Returns most recently updated episode records."""
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM episodes ORDER BY updated_at DESC LIMIT ?",
                (int(limit),),
            ).fetchall()
            return [dict(r) for r in rows]
