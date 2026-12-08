"""
FastAPI backend & static web server for ADAM'S DELIVERY (VIRAL REALM).

Run locally:
    python server.py
Then open http://127.0.0.1:8000 in a modern browser.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
import webbrowser
from pathlib import Path
from typing import Any

# Auto re-exec into local .venv if executed by an interpreter missing required packages
try:
    import fastapi
    import uvicorn
except ModuleNotFoundError:
    venv_py = Path(__file__).resolve().parent / ".venv" / "Scripts" / "python.exe"
    if venv_py.exists() and Path(sys.executable).resolve() != venv_py.resolve():
        sys.exit(subprocess.call([str(venv_py), *sys.argv]))
    else:
        sys.stderr.write(
            "[Error] Required packages (fastapi, uvicorn) are not installed.\n"
            "Please install dependencies with: pip install -r requirements.txt\n"
        )
        sys.exit(1)

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from database import DB_PATH, Database
from PARALLAX import ParallaxEngine, CanonicalGuardrail, CANONICAL_PARAMETERS

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"


class SaveStatePayload(BaseModel):
    realm_id: str
    state: dict[str, Any]


class ResetPayload(BaseModel):
    realm_id: str


class TerminateNullPayload(BaseModel):
    realm_id: str
    reason: str = "User executed TERMINATE SIMULATION without complete Truth reconstruction."
    summary: dict[str, Any] = Field(default_factory=dict)


class TriggerLoopPayload(BaseModel):
    realm_id: str
    previous_ending: str = "11_THE_LOOP"
    choices: dict[str, Any] = Field(default_factory=dict)
    stats: dict[str, Any] = Field(default_factory=dict)
    relationships: dict[str, Any] = Field(default_factory=dict)
    mission_outcomes: dict[str, Any] = Field(default_factory=dict)
    world_states: dict[str, Any] = Field(default_factory=dict)
    npc_memories: dict[str, Any] = Field(default_factory=dict)
    summary: dict[str, Any] = Field(default_factory=dict)


class RecordEndingPayload(BaseModel):
    realm_id: str
    ending_id: str
    ending_name: str
    summary: dict[str, Any] = Field(default_factory=dict)
    mark_status: str | None = None


class ParallaxStepPayload(BaseModel):
    realm_id: str
    action: dict[str, Any] | None = None
    outcome: dict[str, Any] | None = None
    external_world_observation: dict[str, Any] | None = None
    knowledge_state: int = 1


class ParallaxTickPayload(BaseModel):
    realm_id: str
    external_world_observation: dict[str, Any] | None = None
    knowledge_state: int = 1


class ParallaxQuestGeneratePayload(BaseModel):
    realm_id: str
    knowledge_state: int = 1


class ParallaxQuestModifyPayload(BaseModel):
    realm_id: str
    quest_id: str
    modifications: dict[str, Any] | None = None
    reason: str = "Autonomous PARALLAX route rebalancing"


class ParallaxEventGeneratePayload(BaseModel):
    realm_id: str
    knowledge_state: int = 1


class ParallaxAcknowledgePayload(BaseModel):
    realm_id: str
    intent_id: str
    result: dict[str, Any] = Field(default_factory=dict)


class ParallaxFileAuthorityPayload(BaseModel):
    realm_id: str
    file_key: str
    content: Any


def derive_binding_key(request: Request, x_client_binding: str | None) -> str:
    if x_client_binding:
        return x_client_binding.strip()[:128]
    host = request.client.host if request.client else "127.0.0.1"
    if host in ("127.0.0.1", "::1", "localhost", "testclient"):
        return "local_browser"
    return f"host:{host}"


def create_app(db_path: Path = DB_PATH) -> FastAPI:
    db = Database(db_path=db_path)
    app = FastAPI(title="Adam's Delivery // Viral Realm Server", version="1.0.0")
    app.state.db = db

    @app.get("/favicon.ico")
    def favicon() -> Response:
        return Response(status_code=204)

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "adams-delivery-server"}

    @app.get("/api/realm/bootstrap")
    def bootstrap_realm(
        request: Request,
        realm_id: str | None = None,
        x_client_binding: str | None = Header(default=None),
    ) -> dict[str, Any]:
        binding_key = derive_binding_key(request, x_client_binding)
        return db.get_or_create_realm_for_binding(binding_key, requested_realm_id=realm_id)

    @app.post("/api/realm/provision-new")
    def provision_new_realm(
        request: Request,
        x_client_binding: str | None = Header(default=None),
    ) -> dict[str, Any]:
        binding_key = derive_binding_key(request, x_client_binding)
        return db.provision_new_realm(binding_key)

    @app.get("/api/realm/{realm_id}")
    def get_realm(realm_id: str) -> dict[str, Any]:
        payload = db.get_realm(realm_id)
        if payload is None:
            raise HTTPException(status_code=404, detail="Realm ID not found.")
        return payload

    @app.post("/api/realm/save")
    def save_realm_state(payload: SaveStatePayload) -> dict[str, Any]:
        try:
            return db.save_active_state(payload.realm_id, payload.state)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=410, detail=str(exc)) from exc

    @app.post("/api/realm/reset")
    def reset_realm_state(payload: ResetPayload) -> dict[str, Any]:
        try:
            return db.reset_active_realm(payload.realm_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=410, detail=str(exc)) from exc

    @app.post("/api/realm/null")
    def terminate_null(
        payload: TerminateNullPayload,
        request: Request,
        x_client_binding: str | None = Header(default=None),
    ) -> dict[str, Any]:
        binding_key = derive_binding_key(request, x_client_binding)
        try:
            return db.terminate_realm_null(
                realm_id=payload.realm_id,
                binding_key=binding_key,
                reason=payload.reason,
                summary=payload.summary,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @app.post("/api/realm/loop")
    def trigger_loop(payload: TriggerLoopPayload) -> dict[str, Any]:
        try:
            return db.trigger_loop_ng_plus(
                realm_id=payload.realm_id,
                previous_ending=payload.previous_ending,
                choices=payload.choices,
                stats=payload.stats,
                relationships=payload.relationships,
                mission_outcomes=payload.mission_outcomes,
                world_states=payload.world_states,
                npc_memories=payload.npc_memories,
                summary=payload.summary,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=410, detail=str(exc)) from exc

    @app.post("/api/realm/ending")
    def record_ending(payload: RecordEndingPayload) -> dict[str, Any]:
        try:
            return db.record_ending(
                realm_id=payload.realm_id,
                ending_id=payload.ending_id,
                ending_name=payload.ending_name,
                summary=payload.summary,
                mark_status=payload.mark_status,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=410, detail=str(exc)) from exc

    @app.get("/api/endings")
    def list_endings() -> dict[str, Any]:
        return {
            "archive": db.list_all_endings_archive(),
            "terminated_realms": db.list_terminated_realms(),
        }

    app.state.parallax_engines = {}

    def get_parallax_engine(realm_id: str) -> ParallaxEngine:
        row = db.get_realm(realm_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Realm ID not found.")
        if row["status"] == "null_terminated":
            raise HTTPException(status_code=410, detail="Realm is null_terminated (Ending 14).")

        if realm_id not in app.state.parallax_engines:
            saved_state = db.get_parallax_state(realm_id)
            if saved_state:
                app.state.parallax_engines[realm_id] = ParallaxEngine.from_state(saved_state, base_dir=BASE_DIR)
            else:
                app.state.parallax_engines[realm_id] = ParallaxEngine(base_dir=BASE_DIR)
        return app.state.parallax_engines[realm_id]

    @app.post("/api/parallax/step")
    def parallax_step(payload: ParallaxStepPayload) -> dict[str, Any]:
        engine = get_parallax_engine(payload.realm_id)
        res = engine.step(
            action=payload.action,
            outcome=payload.outcome,
            external_world_observation=payload.external_world_observation,
            knowledge_state=payload.knowledge_state,
        )
        db.save_parallax_state(payload.realm_id, engine.export_state())
        return res

    @app.post("/api/parallax/tick")
    def parallax_tick(payload: ParallaxTickPayload) -> dict[str, Any]:
        engine = get_parallax_engine(payload.realm_id)
        res = engine.step(
            action=None,
            outcome=None,
            external_world_observation=payload.external_world_observation,
            knowledge_state=payload.knowledge_state,
        )
        db.save_parallax_state(payload.realm_id, engine.export_state())
        return res

    @app.get("/api/parallax/quests")
    def parallax_get_quests(realm_id: str) -> dict[str, Any]:
        engine = get_parallax_engine(realm_id)
        return {
            "active_quests": engine.get_active_quests(),
            "dynamic_events": engine.get_dynamic_events(),
            "guardrail_report": engine.get_guardrail_report(),
        }

    @app.post("/api/parallax/quest/generate")
    def parallax_generate_quest(payload: ParallaxQuestGeneratePayload) -> dict[str, Any]:
        engine = get_parallax_engine(payload.realm_id)
        q = engine.generate_quest(knowledge_state=payload.knowledge_state)
        if q is None:
            raise HTTPException(status_code=400, detail="Quest generation failed canonical validation.")
        db.save_parallax_state(payload.realm_id, engine.export_state())
        return q

    @app.post("/api/parallax/quest/modify")
    def parallax_modify_quest(payload: ParallaxQuestModifyPayload) -> dict[str, Any]:
        engine = get_parallax_engine(payload.realm_id)
        mod = engine.modify_quest(
            quest_id=payload.quest_id,
            modifications=payload.modifications,
            reason=payload.reason,
        )
        if mod is None:
            raise HTTPException(status_code=400, detail="Quest modification rejected by 15 canonical parameters guardrail.")
        db.save_parallax_state(payload.realm_id, engine.export_state())
        return mod

    @app.post("/api/parallax/event/generate")
    def parallax_generate_event(payload: ParallaxEventGeneratePayload) -> dict[str, Any]:
        engine = get_parallax_engine(payload.realm_id)
        ev = engine.generate_random_event(knowledge_state=payload.knowledge_state)
        db.save_parallax_state(payload.realm_id, engine.export_state())
        return ev

    @app.post("/api/parallax/acknowledge")
    def parallax_acknowledge(payload: ParallaxAcknowledgePayload) -> dict[str, Any]:
        engine = get_parallax_engine(payload.realm_id)
        ok = engine.acknowledge_intent(payload.intent_id, payload.result)
        db.save_parallax_state(payload.realm_id, engine.export_state())
        return {"acknowledged": ok}

    @app.post("/api/parallax/file-authority/apply")
    def parallax_file_authority_apply(payload: ParallaxFileAuthorityPayload) -> dict[str, Any]:
        engine = get_parallax_engine(payload.realm_id)
        ok = engine.apply_game_file_change(payload.file_key, payload.content)
        if not ok:
            raise HTTPException(status_code=403, detail="File modification rejected by canonical guardrail.")
        return {"applied": True, "file_key": payload.file_key}

    @app.get("/api/parallax/telemetry")
    def parallax_telemetry(realm_id: str) -> dict[str, Any]:
        engine = get_parallax_engine(realm_id)
        return {
            "telemetry": engine.telemetry(),
            "guardrail_report": engine.get_guardrail_report(),
        }

    @app.get("/api/parallax/canonical-parameters")
    def parallax_canonical_parameters() -> dict[str, Any]:
        return {
            "canonical_parameters": CANONICAL_PARAMETERS,
            "count": len(CANONICAL_PARAMETERS),
        }

    if STATIC_DIR.exists():
        app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
        if (STATIC_DIR / "css").exists():
            app.mount("/css", StaticFiles(directory=str(STATIC_DIR / "css")), name="css")
        if (STATIC_DIR / "js").exists():
            app.mount("/js", StaticFiles(directory=str(STATIC_DIR / "js")), name="js")
        if (STATIC_DIR / "vendor").exists():
            app.mount("/vendor", StaticFiles(directory=str(STATIC_DIR / "vendor")), name="vendor")

    @app.get("/")
    def index() -> FileResponse:
        index_path = STATIC_DIR / "index.html"
        if not index_path.exists():
            raise HTTPException(status_code=404, detail="Frontend index.html missing.")
        return FileResponse(str(index_path))

    return app


app = create_app()


def find_available_port(host: str, starting_port: int, max_attempts: int = 50) -> int:
    import socket
    for p in range(starting_port, starting_port + max_attempts):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind((host, p))
                return p
            except OSError:
                continue
    return starting_port


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Adam's Delivery local server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    port = find_available_port(args.host, args.port)
    if port != args.port:
        print(f"[Notice] Port {args.port} is already in use. Switched to available port {port}.")

    url = f"http://{args.host}:{port}/"

    if not args.no_browser and not os.environ.get("NO_BROWSER"):
        import threading
        import time

        def _open_browser() -> None:
            time.sleep(1.0)
            try:
                webbrowser.open(url)
            except Exception as exc:
                print(f"[Warning] Could not auto-launch browser: {exc}")

        threading.Thread(target=_open_browser, daemon=True).start()

    print(f"\n============================================================")
    print(f"  ADAM'S DELIVERY // LOCAL SERVER ACTIVE")
    print(f"  Open in browser: {url}")
    print(f"============================================================\n")

    uvicorn.run(app, host=args.host, port=port, log_level="info")


if __name__ == "__main__":
    main()
