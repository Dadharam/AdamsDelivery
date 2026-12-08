import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parent.parent


def wait_for_server(url: str, timeout: float = 12.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"Server did not start in time at {url}")


def test_full_browser_e2e_gameplay_and_server_null_lock(tmp_path: Path) -> None:
    port = 8765
    db_file = tmp_path / "e2e_viral_realm.db"
    env = os.environ.copy()
    env["VIRAL_REALM_DB"] = str(db_file)
    env["NO_BROWSER"] = "1"

    proc = subprocess.Popen(
        [sys.executable, "server.py", "--port", str(port), "--no-browser"],
        cwd=str(ROOT_DIR),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    try:
        base_url = f"http://127.0.0.1:{port}"
        wait_for_server(f"{base_url}/api/health")

        with sync_playwright() as p:
            browser = p.chromium.launch(
                channel="chrome",
                headless=True,
                args=["--use-gl=angle", "--use-angle=swiftshader"],
            )
            context = browser.new_context(viewport={"width": 1280, "height": 800})
            page = context.new_page()

            errors: list[str] = []
            page.on("pageerror", lambda err: errors.append(f"PAGEERROR: {err}"))
            page.on(
                "console",
                lambda msg: errors.append(f"CONSOLE_ERROR: {msg.text}")
                if msg.type == "error"
                else None,
            )

            page.goto(base_url, wait_until="networkidle")
            page.wait_for_selector("#titleScreen", state="visible", timeout=8000)

            # Verify public title hides VIRAL REALM completely
            title_text = page.locator("#titleScreen").inner_text()
            assert "ADAM'S DELIVERY" in title_text
            assert "SWIFTDROP" in title_text
            assert "VIRAL REALM" not in title_text

            # Start onboarding
            page.click("#startBtn")
            page.wait_for_selector("#questionnaire", state="visible")
            for _ in range(6):
                page.locator("#answers .answer").first.click()

            page.wait_for_selector("#profileReveal", state="visible")
            # Test "VIEW OTHER PROFILES" browser
            page.click("#viewOtherProfilesBtn")
            page.wait_for_selector("#profileBrowser", state="visible")
            assert page.locator(".profileOptionCard").count() == 6
            # Pick SPICE BOMB manually
            page.locator(".profileOptionCard", has_text="SPICE BOMB").click()
            page.wait_for_selector("#profileReveal", state="visible")
            assert "SPICE BOMB" in page.locator("#archetypeText").inner_text()

            page.click("#enterGame")
            page.wait_for_selector("#hud", state="visible")
            canvas_box = page.locator("#gameCanvas").bounding_box()
            assert canvas_box is not None and canvas_box["width"] > 800 and canvas_box["height"] > 600

            # Act I Rule: Profile modal must NOT show supernatural abilities yet
            page.keyboard.press("KeyP")
            page.wait_for_selector("#profileModal", state="visible")
            assert not page.locator("#modalAbilitySection").is_visible()
            page.click("#closeProfileModalBtn")
            page.wait_for_selector("#profileModal", state="hidden")

            # Verify real WASD movement & Scooter mounting + driving
            # Walk toward scooter at (5, -12) from (0, -8): step right & forward
            page.keyboard.down("KeyD")
            page.keyboard.down("KeyW")
            page.wait_for_timeout(950)
            page.keyboard.up("KeyD")
            page.keyboard.up("KeyW")

            # Ensure near scooter, mount with F, check HUD reflects SCOOTER mode
            page.evaluate("() => window.PLAYER.getPosition().set(5, 0, -12)")
            page.wait_for_timeout(100)
            page.keyboard.press("KeyF")
            page.wait_for_timeout(150)
            assert "SCOOTER:" in page.locator("#scooterBadge").inner_text()

            # Ride forward briefly and confirm scooter position moves
            page.focus("#gameCanvas")
            page.wait_for_timeout(100)
            pos_before = page.evaluate("() => ({x: window.__GAME_STATE__.scooter.x, z: window.__GAME_STATE__.scooter.z})")
            debug_info = page.evaluate("() => ({blocked: window.WORLD.isPositionBlocked(5, -12, 0.9), colliders: window.WORLD.getColliders().filter(c => 5 > c.minX-0.9 && 5 < c.maxX+0.9 && -12 > c.minZ-0.9 && -12 < c.maxZ+0.9), traffic: window.WORLD.checkTrafficCollision(5, -12), allCollidersCount: window.WORLD.getColliders().length})")
            page.keyboard.down("KeyW")
            page.wait_for_timeout(400)
            mid = page.evaluate("() => ({keys: window.__GAME_KEYS__, spd: window.__GAME_STATE__.scooter.speed, z: window.__GAME_STATE__.scooter.z, playerDebug: window.__PLAYER_UPDATE_DEBUG__})")
            page.wait_for_timeout(400)
            page.keyboard.up("KeyW")
            pos_after = page.evaluate("() => ({x: window.__GAME_STATE__.scooter.x, z: window.__GAME_STATE__.scooter.z, spd: window.__GAME_STATE__.scooter.speed, ticks: window.__loopTicks, playerDebug: window.__PLAYER_UPDATE_DEBUG__})")
            assert pos_after["z"] < pos_before["z"], f"Scooter did not move: before={pos_before}, mid={mid}, after={pos_after}"

            # Dismount scooter and interact at SwiftDrop HQ
            page.keyboard.press("KeyF")
            page.evaluate("() => window.PLAYER.getPosition().set(0, 0, -14)")
            page.wait_for_timeout(100)
            page.keyboard.press("KeyE")
            page.wait_for_selector("#dialogue", state="visible")
            assert "MARA" in page.locator("#dialogueName").inner_text()
            page.locator("#dialogueChoices .choiceBtn").first.click()

            # Open Phone OS via [Tab] (auto-releases pointer lock) & inspect all 8 apps
            page.keyboard.press("Tab")
            page.wait_for_selector("#phoneOverlay", state="visible")
            for app in ["messages", "contacts", "news", "social", "map", "camera", "notes", "alerts"]:
                page.click("#phoneBackBtn")
                page.locator(f'.appTile[data-app="{app}"]').click()
            page.click("#phoneCloseBtn")
            # Re-open via HUD button (now unlocked) and close
            page.click("#phoneToggleBtn")
            page.wait_for_selector("#phoneOverlay", state="visible")
            page.click("#phoneCloseBtn")

            # Verify all 15 canonical endings are defined
            ending_count = page.evaluate("() => window.CANON.ENDINGS.length")
            assert ending_count == 15

            # Test Ghost Ping -> Firmware Update -> Profile Activation
            page.evaluate(
                """() => {
                    const s = window.__GAME_STATE__;
                    s.story.deliveriesCompleted = 3;
                    s.story.ghostPingTriggered = true;
                    s.story.ghostPingCompleted = true;
                    window.NARRATIVE.setKnowledgeState(2);
                    s.story.systemUpdateApplied = true;
                    s.player.profileActivated = true;
                }"""
            )
            page.keyboard.press("KeyP")
            page.wait_for_selector("#profileModal", state="visible")
            assert page.locator("#modalAbilitySection").is_visible()
            page.click("#closeProfileModalBtn")

            # Test THE NULL irreversibility (State 6 without Truth)
            page.evaluate(
                """async () => {
                    const s = window.__GAME_STATE__;
                    window.NARRATIVE.setKnowledgeState(6);
                    await window.ENDINGS.triggerEnding('14_THE_NULL', s);
                }"""
            )
            page.wait_for_selector("#nullLockScreen", state="visible", timeout=5000)
            dead_realm_id = page.locator("#nullRealmId").inner_text().strip()
            assert dead_realm_id.startswith("VR-")

            # Clear ALL browser storage and reload — server MUST keep it locked on THE NULL!
            page.evaluate("() => { localStorage.clear(); sessionStorage.clear(); }")
            context.clear_cookies()
            page.reload(wait_until="networkidle")
            page.wait_for_selector("#nullLockScreen", state="visible", timeout=5000)
            assert page.locator("#nullRealmId").inner_text().strip() == dead_realm_id

            # Provision separate new Realm ID
            page.on("dialog", lambda d: d.accept())
            page.click("#provisionNewRealmBtn")
            page.wait_for_selector("#titleScreen", state="visible", timeout=8000)

            # Complete onboarding and test THE LOOP NG+
            page.click("#startBtn")
            for _ in range(6):
                page.locator("#answers .answer").first.click()
            page.click("#enterGame")
            page.wait_for_selector("#hud", state="visible")

            page.evaluate(
                """async () => {
                    const s = window.__GAME_STATE__;
                    window.NARRATIVE.recordChoice('alley_bribe_taken', true, { curiosity: 4 });
                    await window.ENDINGS.triggerEnding('11_THE_LOOP', s);
                }"""
            )
            page.wait_for_selector("#endingScreen", state="visible", timeout=5000)
            assert page.locator("#endingBadge").get_attribute("data-ending-id") == "11_THE_LOOP"
            assert "11" not in page.locator("#endingBadge").inner_text()
            assert "15" not in page.locator("#endingTelemetry").inner_text()
            page.click("#enterLoopBtn")
            page.wait_for_selector("#titleScreen", state="visible", timeout=8000)
            assert "ITERATION #2" in page.locator("#loopBanner").inner_text()

            # Continue into Loop #2 and verify State 10 -> THE TRUTH unlock works
            page.click("#startBtn")
            for _ in range(6):
                page.locator("#answers .answer").first.click()
            page.click("#enterGame")
            page.wait_for_selector("#hud", state="visible")
            page.evaluate(
                """async () => {
                    const s = window.__GAME_STATE__;
                    ['ev_dev_commit', 'ev_memory_gap', 'ev_entry_record', 'ev_outside_news', 'ev_arrogance_log']
                        .forEach(id => window.NARRATIVE.unlockEvidence(id));
                    s.stats.truth = 8;
                    s.stats.outsideAwareness = 5;
                    window.NARRATIVE.setKnowledgeState(10);
                    const rec = window.ENDINGS.evaluateRecommendedEnding(s);
                    if (rec !== '15_THE_TRUTH') throw new Error('Expected 15_THE_TRUTH, got ' + rec);
                    await window.ENDINGS.triggerEnding(rec, s);
                }"""
            )
            page.wait_for_selector("#endingScreen", state="visible", timeout=5000)
            assert page.locator("#endingBadge").get_attribute("data-ending-id") == "15_THE_TRUTH"
            assert "15" not in page.locator("#endingBadge").inner_text()
            assert "15" not in page.locator("#endingTelemetry").inner_text()

            assert errors == [], f"Unexpected browser errors: {errors}"
            browser.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
