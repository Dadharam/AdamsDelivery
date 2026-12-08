"""
Comprehensive automated tests for PARALLAX Autonomous Simulation Engine integration
and enforcement of the 15 Canonical Parameters.
"""

import json
from pathlib import Path
from fastapi import HTTPException
import pytest

from PARALLAX import (
    ParallaxEngine,
    CanonicalGuardrail,
    ParallaxFileAuthority,
    ParallaxQuestDirector,
    CANONICAL_PARAMETERS,
    CANONICAL_ENDINGS_LIST,
    CANONICAL_ARCHETYPES,
    CANONICAL_STAT_KEYS,
)
import server


@pytest.fixture
def test_dir(tmp_path: Path) -> Path:
    base = tmp_path / "test_workspace"
    base.mkdir(parents=True, exist_ok=True)
    return base


@pytest.fixture
def engine(test_dir: Path) -> ParallaxEngine:
    return ParallaxEngine(seed=1337, base_dir=test_dir)


# ==============================================================================
# 1. CORE ENGINE & AUTONOMOUS QUEST GENERATION / MODIFICATION
# ==============================================================================

def test_engine_initialization_and_files(engine: ParallaxEngine, test_dir: Path):
    assert engine.step_count == 0
    assert engine.guardrail is not None
    assert engine.file_authority is not None
    assert engine.quest_director is not None

    data_dir = test_dir / "data"
    assert data_dir.exists()
    assert (data_dir / "active_quests.json").exists()
    assert (data_dir / "dynamic_events.json").exists()
    assert (data_dir / "pulse_feed.json").exists()


def test_quest_generation_and_archetype_adaptation(engine: ParallaxEngine):
    engine.player_model.archetype = "spice"
    quest = engine.generate_quest(knowledge_state=1)
    assert quest is not None
    assert quest["id"].startswith("quest-")
    assert quest["basePay"] > 0
    assert quest["condition"] == 100
    assert quest["dropId"] != quest["pickupId"]
    assert "dropCoords" in quest

    # Verify synced to disk
    disk_quests = engine.file_authority.read_game_file("active_quests")
    assert any(q["id"] == quest["id"] for q in disk_quests)


def test_autonomous_quest_modification(engine: ParallaxEngine):
    quest = engine.generate_quest(knowledge_state=2)
    assert quest is not None
    qid = quest["id"]
    original_pay = quest["basePay"]

    # Autonomously modify quest with surge bounty
    modified = engine.modify_quest(qid, {"basePay": original_pay + 50, "reason": "VIP Rush Tip"})
    assert modified is not None
    assert modified["basePay"] == original_pay + 50
    assert modified["status"] == "modified"
    assert len(modified["modifications"]) == 1
    assert modified["modifications"][0]["reason"] == "VIP Rush Tip"

    # Verify disk sync
    disk_quests = engine.file_authority.read_game_file("active_quests")
    disk_q = next(q for q in disk_quests if q["id"] == qid)
    assert disk_q["basePay"] == original_pay + 50


def test_random_event_generation_and_feed_sync(engine: ParallaxEngine):
    event = engine.generate_random_event(knowledge_state=2)
    assert event is not None
    assert "id" in event
    assert "type" in event
    assert "text" in event

    disk_events = engine.file_authority.read_game_file("dynamic_events")
    assert any(e["id"] == event["id"] for e in disk_events)


def test_step_autonomous_cycle(engine: ParallaxEngine):
    res = engine.step(
        action={"type": "deliver", "target": "block7"},
        outcome={"success": True, "reward": 0.2},
        external_world_observation={"district": "District 4", "delivery_pressure": 0.5},
        knowledge_state=2,
    )
    assert res["step"] == 1
    assert "world_intents" in res
    assert "guardrail_report" in res
    assert res["guardrail_report"]["guardrail_status"] == "enforcing"
    assert res["learning"] is not None


# ==============================================================================
# 2. ENFORCEMENT OF THE 15 CANONICAL PARAMETERS
# ==============================================================================

def test_param_01_endings_locked(engine: ParallaxEngine):
    """PARAM_01: Cannot inject or overwrite canonical endings."""
    intent_tamper = {
        "type": "opportunity",
        "label": "Rogue ending proposal",
        "payload": {"ending_id": "16_THE_GLITCH_KING"},
    }
    validated = engine.guardrail.validate_intent(intent_tamper)
    assert validated is None

    quest_tamper = {
        "id": "q_tamper",
        "ending_id": "01_THE_AWAKENED",
        "basePay": 100,
    }
    ok, err, _ = engine.guardrail.validate_quest(quest_tamper)
    assert not ok
    assert "PARAM_01" in err

    violations = [v for v in engine.guardrail.violations if v["param_id"] == "PARAM_01_ENDINGS_LOCKED"]
    assert len(violations) >= 2


def test_param_02_knowledge_states_bounded(engine: ParallaxEngine):
    """PARAM_02: Knowledge state strictly bounded 1..10."""
    intent = {
        "type": "discovery",
        "label": "Test clue",
        "payload": {"knowledge_state": 99},
    }
    val = engine.guardrail.validate_intent(intent)
    assert val is not None
    assert val["payload"]["knowledge_state"] == 10

    intent_low = {
        "type": "discovery",
        "label": "Test clue 2",
        "payload": {"knowledge_state": -5},
    }
    val_low = engine.guardrail.validate_intent(intent_low)
    assert val_low["payload"]["knowledge_state"] == 1


def test_param_03_six_archetypes_locked(engine: ParallaxEngine):
    """PARAM_03: Only the 6 canonical archetypes are allowed."""
    assert len(CANONICAL_ARCHETYPES) == 6
    quest_bad_archetype = {
        "id": "q_bad_arch",
        "name": "Cargo",
        "archetypeAffinity": "cyborg_ninja",
        "basePay": 50,
    }
    ok, _, validated = engine.guardrail.validate_quest(quest_bad_archetype)
    assert ok
    assert validated["archetypeAffinity"] == "all"


def test_param_04_seventeen_stats_constrained(engine: ParallaxEngine):
    """PARAM_04: Exactly 17 hidden personality stats constrained."""
    assert len(CANONICAL_STAT_KEYS) == 17
    clean = engine.guardrail.validate_stats({"truth": 5, "rebellion": -3, "hacked_stat": 999})
    assert clean["truth"] == 5.0
    assert clean["rebellion"] == 0.0
    assert "hacked_stat" not in clean


def test_param_05_null_irreversibility(engine: ParallaxEngine):
    """PARAM_05: Null-terminated realms cannot be modified."""
    ghost_q = {
        "id": "q_active",
        "name": "Standard Delivery",
        "dropId": "cafe",
        "realm_status": "null_terminated",
    }
    ok, err, _ = engine.guardrail.validate_quest_modification(ghost_q, {"basePay": 200})
    assert not ok
    assert "PARAM_05" in err


def test_param_08_ghost_ping_sanctity(engine: ParallaxEngine):
    """PARAM_08: Ticket #SD-1409 at Apt 14B cannot be rerouted or cancelled."""
    ghost_order = {
        "id": "order_SD-1409",
        "name": "Hot Chicken Rolls",
        "pickupId": "saffron_kitchen",
        "dropId": "block7",
        "dropLabel": "Block 7 (Apt 14B)",
        "isGhostPing": True,
        "basePay": 65,
    }

    # Attempt to reroute Ghost Ping to Crestwood
    ok, err, _ = engine.guardrail.validate_quest_modification(
        ghost_order, {"dropId": "crestwood_villa"}
    )
    assert not ok
    assert "PARAM_08" in err

    # Attempt to cancel Ghost Ping
    ok2, err2, _ = engine.guardrail.validate_quest_modification(
        ghost_order, {"status": "cancelled"}
    )
    assert not ok2
    assert "PARAM_08" in err2


def test_param_12_food_delivery_mechanics(engine: ParallaxEngine):
    """PARAM_12: Delivery mechanics constraints (condition, pay, time)."""
    q = {
        "id": "q_mechanics",
        "name": "Fresh Groceries",
        "basePay": -100,
        "timeLimit": 5,
        "condition": 150,
    }
    ok, _, validated = engine.guardrail.validate_quest(q)
    assert ok
    assert validated["basePay"] == 50
    assert validated["timeLimit"] == 15
    assert validated["condition"] == 100.0


def test_param_14_corruption_limits(engine: ParallaxEngine):
    """PARAM_14: Corruption level bounded 0..100%."""
    intent = {
        "type": "anomaly",
        "label": "Deep Corruption",
        "payload": {"corruption_level": 999.0},
    }
    val = engine.guardrail.validate_intent(intent)
    assert val["payload"]["corruption_level"] == 100.0


def test_param_15_safe_file_authority(engine: ParallaxEngine):
    """PARAM_15: Safe file authority quarantine (cannot overwrite Python, bat, or escape data/)."""
    # Attempt path traversal
    ok = engine.file_authority.write_game_file("../server.py", {"bad": True})
    assert not ok

    # Attempt modifying code file
    ok2 = engine.file_authority.write_game_file("data/hack.py", "import os")
    assert not ok2

    # Authorized write to data/pulse_feed.json
    ok3 = engine.file_authority.write_game_file("pulse_feed", [{"test": "ok"}])
    assert ok3


# ==============================================================================
# 3. SERVER ENDPOINT INTEGRATION TESTS
# ==============================================================================

def test_server_parallax_endpoints(tmp_path: Path):
    app = server.create_app(db_path=tmp_path / "test_viral_realm.db")
    db = app.state.db

    # Provision active realm
    binding = "test_server_binding"
    realm_info = db.provision_new_realm(binding)
    rid = realm_info["realm_id"]

    # 1. Step endpoint
    step_route = next(r for r in app.routes if getattr(r, "path", None) == "/api/parallax/step")
    step_resp = step_route.endpoint(server.ParallaxStepPayload(
        realm_id=rid,
        action={"type": "explore", "target": "plaza"},
        knowledge_state=1,
    ))
    assert step_resp["step"] == 1
    assert "world_intents" in step_resp

    # 2. Tick endpoint
    tick_route = next(r for r in app.routes if getattr(r, "path", None) == "/api/parallax/tick")
    tick_resp = tick_route.endpoint(server.ParallaxTickPayload(realm_id=rid, knowledge_state=1))
    assert tick_resp["step"] == 2

    # 3. Quest generate endpoint
    q_gen_route = next(r for r in app.routes if getattr(r, "path", None) == "/api/parallax/quest/generate")
    new_q = q_gen_route.endpoint(server.ParallaxQuestGeneratePayload(realm_id=rid, knowledge_state=1))
    assert new_q["id"].startswith("quest-")

    # 4. Quest modify endpoint
    q_mod_route = next(r for r in app.routes if getattr(r, "path", None) == "/api/parallax/quest/modify")
    mod_q = q_mod_route.endpoint(server.ParallaxQuestModifyPayload(
        realm_id=rid, quest_id=new_q["id"], modifications={"basePay": 175}, reason="Surge pay"
    ))
    assert mod_q["basePay"] == 175

    # 5. Quests get endpoint
    q_get_route = next(r for r in app.routes if getattr(r, "path", None) == "/api/parallax/quests")
    all_q = q_get_route.endpoint(realm_id=rid)
    assert any(q["id"] == new_q["id"] for q in all_q["active_quests"])

    # 6. Random event endpoint
    ev_route = next(r for r in app.routes if getattr(r, "path", None) == "/api/parallax/event/generate")
    ev = ev_route.endpoint(server.ParallaxEventGeneratePayload(realm_id=rid, knowledge_state=1))
    assert "text" in ev

    # 7. File authority apply endpoint
    fa_route = next(r for r in app.routes if getattr(r, "path", None) == "/api/parallax/file-authority/apply")
    fa_res = fa_route.endpoint(server.ParallaxFileAuthorityPayload(
        realm_id=rid, file_key="news_feed", content=[{"headline": "Courier sets speed record"}]
    ))
    assert fa_res["applied"] is True

    # 8. Canonical parameters endpoint
    param_route = next(r for r in app.routes if getattr(r, "path", None) == "/api/parallax/canonical-parameters")
    params = param_route.endpoint()
    assert params["count"] == 15

    # 9. Irreversible NULL check: Terminate realm and verify 410 Gone on PARALLAX step
    db.terminate_realm_null(rid, binding, "Test termination", {})
    with pytest.raises(HTTPException) as exc:
        step_route.endpoint(server.ParallaxStepPayload(realm_id=rid, action={"type": "explore"}))
    assert exc.value.status_code == 410
