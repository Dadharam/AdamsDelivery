"""
SQLite persistence layer for Adam's Delivery / VIRAL REALM backend.

Enforces:
- Server-side Realm ID lifecycle management
- Irreversible server-side termination for Ending 14 (THE NULL) so clearing
  browser storage cannot bypass termination
- Genuine server-backed New Game+ state storage for Ending 11 (THE LOOP)
- Persistent archive of all 15 canonical endings unlocked per workstation/realm
"""

from __future__ import annotations

import json
import os
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

DB_PATH = Path(
    os.environ.get("VIRAL_REALM_DB", str(Path(__file__).resolve().parent / "viral_realm.db"))
)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def generate_realm_id() -> str:
    return f"VR-{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}"


class Database:
    def __init__(self, db_path: Path = DB_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.init_schema()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()

    def init_schema(self) -> None:
        with self.connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS realms (
                    realm_id TEXT PRIMARY KEY,
                    status TEXT NOT NULL DEFAULT 'active',
                    created_at TEXT NOT NULL,
                    terminated_at TEXT,
                    termination_reason TEXT,
                    loop_count INTEGER NOT NULL DEFAULT 0,
                    active_state_json TEXT,
                    parallax_state_json TEXT
                );

                CREATE TABLE IF NOT EXISTS client_bindings (
                    binding_key TEXT PRIMARY KEY,
                    realm_id TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY (realm_id) REFERENCES realms(realm_id)
                );

                CREATE TABLE IF NOT EXISTS loop_memories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    realm_id TEXT NOT NULL,
                    iteration INTEGER NOT NULL,
                    previous_ending TEXT NOT NULL,
                    choices_json TEXT NOT NULL,
                    stats_json TEXT NOT NULL,
                    relationships_json TEXT NOT NULL,
                    mission_outcomes_json TEXT NOT NULL,
                    world_states_json TEXT NOT NULL,
                    npc_memories_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (realm_id) REFERENCES realms(realm_id)
                );

                CREATE TABLE IF NOT EXISTS endings_unlocked (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    realm_id TEXT NOT NULL,
                    ending_id TEXT NOT NULL,
                    ending_name TEXT NOT NULL,
                    loop_iteration INTEGER NOT NULL DEFAULT 0,
                    unlocked_at TEXT NOT NULL,
                    summary_json TEXT NOT NULL,
                    FOREIGN KEY (realm_id) REFERENCES realms(realm_id)
                );
                """
            )
            # Ensure parallax_state_json column exists on existing databases
            cols = [col["name"] for col in conn.execute("PRAGMA table_info(realms)").fetchall()]
            if "parallax_state_json" not in cols:
                conn.execute("ALTER TABLE realms ADD COLUMN parallax_state_json TEXT")

    def get_or_create_realm_for_binding(
        self, binding_key: str, requested_realm_id: str | None = None
    ) -> dict[str, Any]:
        with self.connect() as conn:
            # First check server-side binding so clearing browser storage cannot evade NULL.
            binding = conn.execute(
                "SELECT realm_id FROM client_bindings WHERE binding_key = ?",
                (binding_key,),
            ).fetchone()

            if binding is not None:
                bound_realm = self._fetch_realm(conn, binding["realm_id"])
                if bound_realm is not None:
                    # If the bound realm was NULL-terminated, never let requested_realm_id override it silently.
                    if bound_realm["status"] == "null_terminated":
                        return self._build_realm_payload(conn, bound_realm)
                    if not requested_realm_id or requested_realm_id == bound_realm["realm_id"]:
                        return self._build_realm_payload(conn, bound_realm)

            if requested_realm_id:
                existing = self._fetch_realm(conn, requested_realm_id)
                if existing is not None:
                    self._bind_client(conn, binding_key, existing["realm_id"])
                    return self._build_realm_payload(conn, existing)

            new_id = generate_realm_id()
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO realms (realm_id, status, created_at, loop_count, active_state_json)
                VALUES (?, 'active', ?, 0, NULL)
                """,
                (new_id, now),
            )
            self._bind_client(conn, binding_key, new_id)
            created = self._fetch_realm(conn, new_id)
            assert created is not None
            return self._build_realm_payload(conn, created)

    def provision_new_realm(self, binding_key: str) -> dict[str, Any]:
        """Creates a brand-new Realm ID while preserving any terminated Realm IDs as permanently dead."""
        with self.connect() as conn:
            new_id = generate_realm_id()
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO realms (realm_id, status, created_at, loop_count, active_state_json)
                VALUES (?, 'active', ?, 0, NULL)
                """,
                (new_id, now),
            )
            self._bind_client(conn, binding_key, new_id)
            created = self._fetch_realm(conn, new_id)
            assert created is not None
            return self._build_realm_payload(conn, created)

    def get_realm(self, realm_id: str) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = self._fetch_realm(conn, realm_id)
            if row is None:
                return None
            return self._build_realm_payload(conn, row)

    def save_active_state(self, realm_id: str, state: dict[str, Any]) -> dict[str, Any]:
        with self.connect() as conn:
            row = self._fetch_realm(conn, realm_id)
            if row is None:
                raise KeyError(f"Unknown Realm ID: {realm_id}")
            if row["status"] == "null_terminated":
                raise PermissionError("Realm ID permanently terminated via THE NULL.")
            conn.execute(
                "UPDATE realms SET active_state_json = ? WHERE realm_id = ?",
                (json.dumps(state), realm_id),
            )
            updated = self._fetch_realm(conn, realm_id)
            assert updated is not None
            return self._build_realm_payload(conn, updated)

    def reset_active_realm(self, realm_id: str) -> dict[str, Any]:
        with self.connect() as conn:
            row = self._fetch_realm(conn, realm_id)
            if row is None:
                raise KeyError(f"Unknown Realm ID: {realm_id}")
            if row["status"] == "null_terminated":
                raise PermissionError("Cannot reset a permanently terminated Realm ID.")
            conn.execute(
                """
                UPDATE realms
                SET status = 'active', active_state_json = NULL
                WHERE realm_id = ?
                """,
                (realm_id,),
            )
            updated = self._fetch_realm(conn, realm_id)
            assert updated is not None
            return self._build_realm_payload(conn, updated)

    def terminate_realm_null(
        self,
        realm_id: str,
        binding_key: str,
        reason: str,
        summary: dict[str, Any],
    ) -> dict[str, Any]:
        with self.connect() as conn:
            row = self._fetch_realm(conn, realm_id)
            if row is None:
                raise KeyError(f"Unknown Realm ID: {realm_id}")
            now = utc_now_iso()
            if row["status"] != "null_terminated":
                conn.execute(
                    """
                    UPDATE realms
                    SET status = 'null_terminated',
                        terminated_at = ?,
                        termination_reason = ?,
                        active_state_json = NULL
                    WHERE realm_id = ?
                    """,
                    (now, reason, realm_id),
                )
                self._record_ending_conn(
                    conn,
                    realm_id=realm_id,
                    ending_id="14_THE_NULL",
                    ending_name="THE NULL",
                    loop_iteration=int(row["loop_count"]),
                    summary=summary,
                )
            self._bind_client(conn, binding_key, realm_id)
            updated = self._fetch_realm(conn, realm_id)
            assert updated is not None
            return self._build_realm_payload(conn, updated)

    def trigger_loop_ng_plus(
        self,
        realm_id: str,
        previous_ending: str,
        choices: dict[str, Any],
        stats: dict[str, Any],
        relationships: dict[str, Any],
        mission_outcomes: dict[str, Any],
        world_states: dict[str, Any],
        npc_memories: dict[str, Any],
        summary: dict[str, Any],
    ) -> dict[str, Any]:
        with self.connect() as conn:
            row = self._fetch_realm(conn, realm_id)
            if row is None:
                raise KeyError(f"Unknown Realm ID: {realm_id}")
            if row["status"] == "null_terminated":
                raise PermissionError("Terminated Realm ID cannot enter THE LOOP.")

            next_iter = int(row["loop_count"]) + 1
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO loop_memories (
                    realm_id, iteration, previous_ending, choices_json, stats_json,
                    relationships_json, mission_outcomes_json, world_states_json,
                    npc_memories_json, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    realm_id,
                    next_iter,
                    previous_ending,
                    json.dumps(choices),
                    json.dumps(stats),
                    json.dumps(relationships),
                    json.dumps(mission_outcomes),
                    json.dumps(world_states),
                    json.dumps(npc_memories),
                    now,
                ),
            )
            conn.execute(
                """
                UPDATE realms
                SET status = 'active', loop_count = ?, active_state_json = NULL
                WHERE realm_id = ?
                """,
                (next_iter, realm_id),
            )
            self._record_ending_conn(
                conn,
                realm_id=realm_id,
                ending_id="11_THE_LOOP",
                ending_name="THE LOOP",
                loop_iteration=next_iter - 1,
                summary=summary,
            )
            updated = self._fetch_realm(conn, realm_id)
            assert updated is not None
            return self._build_realm_payload(conn, updated)

    def record_ending(
        self,
        realm_id: str,
        ending_id: str,
        ending_name: str,
        summary: dict[str, Any],
        mark_status: str | None = None,
    ) -> dict[str, Any]:
        with self.connect() as conn:
            row = self._fetch_realm(conn, realm_id)
            if row is None:
                raise KeyError(f"Unknown Realm ID: {realm_id}")
            if row["status"] == "null_terminated":
                raise PermissionError("Realm ID already permanently terminated.")

            self._record_ending_conn(
                conn,
                realm_id=realm_id,
                ending_id=ending_id,
                ending_name=ending_name,
                loop_iteration=int(row["loop_count"]),
                summary=summary,
            )
            if mark_status in ("completed", "escaped"):
                conn.execute(
                    "UPDATE realms SET status = ? WHERE realm_id = ?",
                    (mark_status, realm_id),
                )
            updated = self._fetch_realm(conn, realm_id)
            assert updated is not None
            return self._build_realm_payload(conn, updated)

    def list_all_endings_archive(self) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                """
                SELECT realm_id, ending_id, ending_name, loop_iteration, unlocked_at, summary_json
                FROM endings_unlocked
                ORDER BY id DESC
                """
            ).fetchall()
            return [
                {
                    "realm_id": r["realm_id"],
                    "ending_id": r["ending_id"],
                    "ending_name": r["ending_name"],
                    "loop_iteration": r["loop_iteration"],
                    "unlocked_at": r["unlocked_at"],
                    "summary": json.loads(r["summary_json"]),
                }
                for r in rows
            ]

    def list_terminated_realms(self) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                """
                SELECT realm_id, created_at, terminated_at, termination_reason, loop_count
                FROM realms
                WHERE status = 'null_terminated'
                ORDER BY terminated_at DESC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def _fetch_realm(self, conn: sqlite3.Connection, realm_id: str) -> sqlite3.Row | None:
        return conn.execute(
            "SELECT * FROM realms WHERE realm_id = ?", (realm_id,)
        ).fetchone()

    def _bind_client(
        self, conn: sqlite3.Connection, binding_key: str, realm_id: str
    ) -> None:
        conn.execute(
            """
            INSERT INTO client_bindings (binding_key, realm_id, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(binding_key) DO UPDATE SET
                realm_id = excluded.realm_id,
                updated_at = excluded.updated_at
            """,
            (binding_key, realm_id, utc_now_iso()),
        )

    def _record_ending_conn(
        self,
        conn: sqlite3.Connection,
        realm_id: str,
        ending_id: str,
        ending_name: str,
        loop_iteration: int,
        summary: dict[str, Any],
    ) -> None:
        conn.execute(
            """
            INSERT INTO endings_unlocked (
                realm_id, ending_id, ending_name, loop_iteration, unlocked_at, summary_json
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                realm_id,
                ending_id,
                ending_name,
                loop_iteration,
                utc_now_iso(),
                json.dumps(summary),
            ),
        )

    def _build_realm_payload(
        self, conn: sqlite3.Connection, row: sqlite3.Row
    ) -> dict[str, Any]:
        realm_id = row["realm_id"]
        latest_loop = conn.execute(
            """
            SELECT * FROM loop_memories
            WHERE realm_id = ?
            ORDER BY iteration DESC
            LIMIT 1
            """,
            (realm_id,),
        ).fetchone()

        unlocked_rows = conn.execute(
            """
            SELECT DISTINCT ending_id, ending_name
            FROM endings_unlocked
            """
        ).fetchall()

        terminated_rows = conn.execute(
            """
            SELECT realm_id, terminated_at
            FROM realms
            WHERE status = 'null_terminated'
            ORDER BY terminated_at DESC
            """
        ).fetchall()

        loop_memory = None
        if latest_loop is not None:
            loop_memory = {
                "iteration": latest_loop["iteration"],
                "previous_ending": latest_loop["previous_ending"],
                "choices": json.loads(latest_loop["choices_json"]),
                "stats": json.loads(latest_loop["stats_json"]),
                "relationships": json.loads(latest_loop["relationships_json"]),
                "mission_outcomes": json.loads(latest_loop["mission_outcomes_json"]),
                "world_states": json.loads(latest_loop["world_states_json"]),
                "npc_memories": json.loads(latest_loop["npc_memories_json"]),
                "created_at": latest_loop["created_at"],
            }

        parallax_state = None
        if "parallax_state_json" in row.keys() and row["parallax_state_json"]:
            try:
                parallax_state = json.loads(row["parallax_state_json"])
            except Exception:
                parallax_state = None

        return {
            "realm_id": realm_id,
            "status": row["status"],
            "created_at": row["created_at"],
            "terminated_at": row["terminated_at"],
            "termination_reason": row["termination_reason"],
            "loop_count": row["loop_count"],
            "active_state": json.loads(row["active_state_json"])
            if row["active_state_json"]
            else None,
            "parallax_state": parallax_state,
            "loop_memory": loop_memory,
            "unlocked_endings": [
                {"ending_id": r["ending_id"], "ending_name": r["ending_name"]}
                for r in unlocked_rows
            ],
            "terminated_realms": [
                {"realm_id": r["realm_id"], "terminated_at": r["terminated_at"]}
                for r in terminated_rows
            ],
        }

    def save_parallax_state(self, realm_id: str, parallax_state: dict[str, Any]) -> None:
        with self.connect() as conn:
            row = self._fetch_realm(conn, realm_id)
            if row is None:
                raise KeyError(f"Unknown Realm ID: {realm_id}")
            if row["status"] == "null_terminated":
                raise PermissionError("Cannot modify state of a null_terminated realm.")
            conn.execute(
                "UPDATE realms SET parallax_state_json = ? WHERE realm_id = ?",
                (json.dumps(parallax_state), realm_id),
            )

    def get_parallax_state(self, realm_id: str) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = self._fetch_realm(conn, realm_id)
            if row is None or "parallax_state_json" not in row.keys() or not row["parallax_state_json"]:
                return None
            try:
                return json.loads(row["parallax_state_json"])
            except Exception:
                return None
