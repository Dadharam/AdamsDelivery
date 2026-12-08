from pathlib import Path
from types import SimpleNamespace
from typing import Any
from fastapi import HTTPException

import server
from server import (
    create_app,
    SaveStatePayload,
    ResetPayload,
    TerminateNullPayload,
    TriggerLoopPayload,
    RecordEndingPayload,
)


class DirectClient:
    def __init__(self, app):
        self.app = app
        self.routes = {r.path: r.endpoint for r in app.routes if hasattr(r, "endpoint")}

    def get(self, path: str, headers: dict[str, str] | None = None) -> Any:
        endpoint = self.routes[path]
        h = headers or {}
        binding = h.get("X-Client-Binding")
        req = SimpleNamespace(client=SimpleNamespace(host="127.0.0.1"))
        try:
            res = endpoint(request=req, x_client_binding=binding)
            return SimpleNamespace(status_code=200, json=lambda: res)
        except HTTPException as exc:
            return SimpleNamespace(status_code=exc.status_code, json=lambda: {"detail": exc.detail})

    def post(self, path: str, json: dict[str, Any] | None = None, headers: dict[str, str] | None = None) -> Any:
        endpoint = self.routes[path]
        h = headers or {}
        binding = h.get("X-Client-Binding")
        req = SimpleNamespace(client=SimpleNamespace(host="127.0.0.1"))
        data = json or {}

        payload_map = {
            "/api/realm/save": lambda: SaveStatePayload(**data),
            "/api/realm/reset": lambda: ResetPayload(**data),
            "/api/realm/null": lambda: TerminateNullPayload(**data),
            "/api/realm/loop": lambda: TriggerLoopPayload(**data),
            "/api/realm/ending": lambda: RecordEndingPayload(**data),
        }

        try:
            if path in payload_map:
                payload = payload_map[path]()
                if path == "/api/realm/null":
                    res = endpoint(payload=payload, request=req, x_client_binding=binding)
                else:
                    res = endpoint(payload=payload)
            elif path == "/api/realm/provision-new":
                res = endpoint(request=req, x_client_binding=binding)
            else:
                res = endpoint(data)
            return SimpleNamespace(status_code=200, json=lambda: res)
        except HTTPException as exc:
            return SimpleNamespace(status_code=exc.status_code, json=lambda: {"detail": exc.detail})


def make_client(tmp_path: Path) -> DirectClient:
    app = create_app(db_path=tmp_path / "test_viral_realm.db")
    return DirectClient(app)


def test_bootstrap_save_and_reset(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    headers = {"X-Client-Binding": "test-client-1"}

    boot = client.get("/api/realm/bootstrap", headers=headers)
    assert boot.status_code == 200
    data = boot.json()
    realm_id = data["realm_id"]
    assert realm_id.startswith("VR-")
    assert data["status"] == "active"

    save_resp = client.post(
        "/api/realm/save",
        json={"realm_id": realm_id, "state": {"player": {"money": 199}}},
    )
    assert save_resp.status_code == 200
    assert save_resp.json()["active_state"]["player"]["money"] == 199

    reset_resp = client.post("/api/realm/reset", json={"realm_id": realm_id})
    assert reset_resp.status_code == 200
    assert reset_resp.json()["active_state"] is None


def test_null_termination_is_irreversible_even_after_clearing_browser_data(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    headers = {"X-Client-Binding": "browser-workstation-a"}

    realm_id = client.get("/api/realm/bootstrap", headers=headers).json()["realm_id"]

    null_resp = client.post(
        "/api/realm/null",
        headers=headers,
        json={"realm_id": realm_id, "reason": "Premature termination", "summary": {"deliveries": 4}},
    )
    assert null_resp.status_code == 200
    assert null_resp.json()["status"] == "null_terminated"

    # Simulate clearing browser localStorage & cookies (no realm_id passed)
    reload_resp = client.get("/api/realm/bootstrap", headers=headers)
    assert reload_resp.status_code == 200
    assert reload_resp.json()["realm_id"] == realm_id
    assert reload_resp.json()["status"] == "null_terminated"

    # All modification endpoints must reject a NULL-terminated Realm ID with 410 Gone
    assert client.post("/api/realm/reset", json={"realm_id": realm_id}).status_code == 410
    assert client.post("/api/realm/save", json={"realm_id": realm_id, "state": {}}).status_code == 410
    assert client.post("/api/realm/loop", json={"realm_id": realm_id}).status_code == 410
    assert (
        client.post(
            "/api/realm/ending",
            json={"realm_id": realm_id, "ending_id": "15_THE_TRUTH", "ending_name": "THE TRUTH"},
        ).status_code
        == 410
    )

    # Provisioning a new separate Realm ID creates a distinct ID and keeps old ID permanently dead
    new_realm = client.post("/api/realm/provision-new", headers=headers).json()
    assert new_realm["realm_id"] != realm_id
    assert new_realm["status"] == "active"
    dead_ids = [r["realm_id"] for r in new_realm["terminated_realms"]]
    assert realm_id in dead_ids


def test_loop_ng_plus_persists_choices_stats_and_npc_memories(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    headers = {"X-Client-Binding": "browser-loop-tester"}

    realm_id = client.get("/api/realm/bootstrap", headers=headers).json()["realm_id"]

    loop_resp = client.post(
        "/api/realm/loop",
        json={
            "realm_id": realm_id,
            "previous_ending": "11_THE_LOOP",
            "choices": {"alley_bribe_taken": True, "ghost_ping_reaction": "question"},
            "stats": {"truth": 4, "curiosity": 5, "loopSimilarity": 2},
            "relationships": {"mara": -2, "elena": 3, "kaelen": 2},
            "mission_outcomes": {"apt14b": "completed"},
            "world_states": {"redButtonsPressed": 2},
            "npc_memories": {"vanceBribeTaken": True, "elenaGhostWitnessed": True},
            "summary": {"deliveries": 5},
        },
    )
    assert loop_resp.status_code == 200
    payload = loop_resp.json()
    assert payload["loop_count"] == 1
    assert payload["loop_memory"]["choices"]["alley_bribe_taken"] is True
    assert payload["loop_memory"]["npc_memories"]["vanceBribeTaken"] is True
    assert payload["loop_memory"]["relationships"]["elena"] == 3

    # Verify bootstrap returns NG+ loop memory cleanly
    boot_again = client.get("/api/realm/bootstrap", headers=headers).json()
    assert boot_again["loop_count"] == 1
    assert boot_again["loop_memory"]["stats"]["curiosity"] == 5
