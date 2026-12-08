/**
 * Main Entry & Game Loop for ADAM'S DELIVERY.
 * Manages server bootstrap (enforcing NULL locks & LOOP memory),
 * title screen, HUD rendering, minimap, input bindings, and Three.js render loop.
 */

window.GAME = (function () {
    let realmBootstrap = null;
    let gameState = null;
    let clock = null;
    let keys = {};
    window.__GAME_KEYS__ = keys;
    let nearestZone = null;
    let pointerLocked = false;
    let draggingLook = false;
    let lastMouseX = 0;
    let lastMouseY = 0;
    let saveTick = 0;

    async function boot() {
        clock = new THREE.Clock();
        try {
            realmBootstrap = await window.API.bootstrapRealm();
        } catch (err) {
            console.warn("Bootstrap fallback to Standalone HTML mode:", err);
            realmBootstrap = {
                realm_id: "VR-LOCAL-" + Math.random().toString(36).substring(2, 10).toUpperCase(),
                status: "active",
                active_state: null,
                loop_count: 0,
                loop_memory: null,
                is_offline: true
            };
        }

        // Strict server-side NULL check (clearing browser data cannot bypass!)
        if (realmBootstrap.status === "null_terminated") {
            document.getElementById("loading").style.display = "none";
            window.ENDINGS.renderNullLockScreen(realmBootstrap);
            return;
        }

        // Load active saved run or prepare fresh state (preserving Loop NG+ memory)
        const localRaw = localStorage.getItem(window.API.LOCAL_STATE_KEY);
        let restored = realmBootstrap.active_state;
        if (!restored && localRaw) {
            try { restored = JSON.parse(localRaw); } catch (e) { restored = null; }
        }

        if (restored && restored.realmId === realmBootstrap.realm_id) {
            gameState = restored;
            gameState.loopCount = realmBootstrap.loop_count || 0;
            gameState.loopMemory = realmBootstrap.loop_memory || null;
        } else {
            gameState = window.API.createFreshState(realmBootstrap);
        }

        // Expose state cleanly for diagnostics / tests
        window.__GAME_STATE__ = gameState;

        // Fetch initial procedural quests from PARALLAX
        if (window.API.fetchParallaxQuests && gameState.realmId) {
            window.API.fetchParallaxQuests(gameState.realmId).then((data) => {
                if (data && data.active_quests) {
                    gameState.parallaxQuests = data.active_quests;
                }
            }).catch(() => {});
        }

        setTimeout(() => {
            document.getElementById("loading").style.display = "none";
            showTitleScreen();
            const canvas = document.getElementById("gameCanvas");
            const { scene, camera } = window.WORLD.initScene(canvas);
            window.PLAYER.initPlayer(scene, camera, gameState);
            window.NARRATIVE.init(gameState);
            bindEvents();
            requestAnimationFrame(loop);
        }, 450);
    }

    function showTitleScreen() {
        const title = document.getElementById("titleScreen");
        title.style.display = "flex";
        const startBtn = document.getElementById("startBtn");
        const loopNotice = document.getElementById("loopBanner");

        if (gameState.player.archetype) {
            startBtn.textContent = "RESUME SHIFT";
        } else {
            startBtn.textContent = "START SHIFT";
        }

        if (loopNotice && gameState.loopCount > 0) {
            loopNotice.style.display = "block";
            loopNotice.textContent = `SHIFT RECORD // ITERATION #${gameState.loopCount + 1} (MEMORY ANOMALIES PERSIST)`;
        }
    }

    function enterWorld() {
        document.getElementById("titleScreen").style.display = "none";
        document.getElementById("questionnaire").style.display = "none";
        document.getElementById("profileReveal").style.display = "none";
        document.getElementById("game").style.display = "block";
        document.getElementById("hud").style.display = "block";
        updateHud();
        window.NARRATIVE.syncObjectiveAndTarget();
        window.API.saveGameState(gameState);

        // Notify PARALLAX of shift initiation
        if (window.API.sendParallaxStep && gameState.realmId) {
            window.API.sendParallaxStep(
                gameState.realmId,
                { type: "explore", target: "shift_start", archetype: gameState.player.archetype },
                { success: true },
                { district: "SwiftDrop HQ", knowledge_state: gameState.story.knowledgeState },
                gameState.story.knowledgeState
            ).catch(() => {});
        }
    }

    function bindEvents() {
        const canvas = document.getElementById("gameCanvas");

        document.getElementById("startBtn").onclick = () => {
            if (gameState.player.archetype) {
                enterWorld();
            } else {
                window.PROFILES.startOnboarding((selectedArchetype, statAccum) => {
                    gameState.player.archetype = selectedArchetype;
                    Object.entries(statAccum || {}).forEach(([k, v]) => {
                        if (k in gameState.stats) gameState.stats[k] += v;
                    });
                    enterWorld();
                });
            }
        };

        document.getElementById("resetBtn").onclick = async () => {
            if (!confirm("Reset current shift progress? (Terminated Realm IDs remain dead.)")) return;
            await window.API.resetActiveSave(gameState.realmId);
            location.reload();
        };

        document.getElementById("shiftLogsBtn").onclick = () => {
            window.ENDINGS.openArchiveModal();
        };

        document.getElementById("closeArchiveBtn").onclick = () => {
            document.getElementById("archiveModal").style.display = "none";
        };

        document.getElementById("closeProfileModalBtn").onclick = () => {
            document.getElementById("profileModal").style.display = "none";
        };

        document.getElementById("phoneToggleBtn").onclick = () => {
            window.PHONE.toggle(gameState);
        };
        document.getElementById("phoneCloseBtn").onclick = () => {
            window.PHONE.close();
        };
        document.getElementById("phoneBackBtn").onclick = () => {
            window.PHONE.openApp("home", gameState);
        };

        // Pointer lock + drag fallback so look works even without pointer lock
        canvas.addEventListener("click", () => {
            if (!window.DIALOGUE.isOpen() && !window.PHONE.isOpen() && canvas.requestPointerLock) {
                try { canvas.requestPointerLock(); } catch (e) {}
            }
        });
        canvas.addEventListener("mousedown", (e) => {
            draggingLook = true;
            lastMouseX = e.clientX;
            lastMouseY = e.clientY;
        });
        window.addEventListener("mouseup", () => { draggingLook = false; });
        document.addEventListener("pointerlockchange", () => {
            pointerLocked = document.pointerLockElement === canvas;
        });
        document.addEventListener("mousemove", (e) => {
            if (window.DIALOGUE.isOpen() || window.PHONE.isOpen()) return;
            if (pointerLocked) {
                window.PLAYER.onMouseMove(e.movementX, e.movementY);
            } else if (draggingLook) {
                const dx = e.clientX - lastMouseX;
                const dy = e.clientY - lastMouseY;
                lastMouseX = e.clientX;
                lastMouseY = e.clientY;
                window.PLAYER.onMouseMove(dx, dy);
            }
        });

        window.addEventListener("keydown", (e) => {
            keys[e.code] = true;
            if (["Space", "Tab", "ArrowUp", "ArrowDown"].includes(e.code)) {
                e.preventDefault();
            }

            if (document.getElementById("game").style.display !== "block") return;

            if (window.DIALOGUE.isOpen()) {
                if (e.code === "Digit1") window.DIALOGUE.handleNumberKey(0);
                if (e.code === "Digit2") window.DIALOGUE.handleNumberKey(1);
                if (e.code === "Digit3") window.DIALOGUE.handleNumberKey(2);
                if (e.code === "Digit4") window.DIALOGUE.handleNumberKey(3);
                if (e.code === "Digit5") window.DIALOGUE.handleNumberKey(4);
                if (e.code === "Digit6") window.DIALOGUE.handleNumberKey(5);
                if (e.code === "Escape") window.DIALOGUE.close();
                return;
            }

            if (e.code === "Tab" || e.code === "KeyM") {
                window.PHONE.toggle(gameState);
                return;
            }
            if (e.code === "Escape") {
                if (window.PHONE.isOpen()) window.PHONE.close();
                if (document.getElementById("profileModal").style.display === "flex") {
                    document.getElementById("profileModal").style.display = "none";
                }
                document.exitPointerLock && document.exitPointerLock();
                return;
            }
            if (e.code === "KeyP" && !e.repeat) {
                toggleProfileModal();
                return;
            }

            if (window.PHONE.isOpen()) return;

            if (e.code === "KeyE" && !e.repeat) {
                if (!nearestZone) findNearestInteraction();
                if (nearestZone) {
                    window.NARRATIVE.handleZoneInteraction(nearestZone.userData.interaction);
                }
            }
            if (e.code === "KeyF" && !e.repeat) {
                window.PLAYER.toggleMountScooter(gameState);
                updateHud();
            }
            if (e.code === "KeyH" && !e.repeat && gameState.player.onScooter) {
                window.PLAYER.toggleHeadlight(gameState);
            }
            if (e.code === "KeyC" && !e.repeat) {
                window.PHONE.takeCameraSnapshot(gameState);
            }
            if (e.code === "KeyQ" && !e.repeat) {
                window.PROFILES.triggerActivePower(gameState, window.WORLD.getScene());
            }
            if (e.code === "KeyN" && !e.repeat) {
                window.AUDIO.toggleMute();
            }
            if (e.code === "KeyO" && !e.repeat) {
                cycleQuality();
            }
        });

        window.addEventListener("keyup", (e) => {
            keys[e.code] = false;
        });
    }

    function toggleProfileModal() {
        const modal = document.getElementById("profileModal");
        if (modal.style.display === "flex") {
            modal.style.display = "none";
            return;
        }
        document.exitPointerLock && document.exitPointerLock();
        const prof = window.CANON.PROFILES[gameState.player.archetype] || window.CANON.PROFILES.calculator;
        const rating = gameState.player.ratingSum / Math.max(1, gameState.player.ratingCount);

        document.getElementById("modalArchetype").textContent = prof.codeName;
        document.getElementById("modalDeliveries").textContent = gameState.player.deliveries;
        document.getElementById("modalMoney").textContent = "$" + gameState.player.money;
        document.getElementById("modalRating").textContent = rating.toFixed(2) + " ★";
        document.getElementById("modalShift").textContent = `ACT ${gameState.story.act} // ${prof.corporateRole}`;

        // Crucial canon rule: NO supernatural powers shown in Act I while profile is dormant!
        const abilityBox = document.getElementById("modalAbilitySection");
        if (gameState.player.profileActivated) {
            abilityBox.style.display = "block";
            abilityBox.innerHTML = `
                <div class="stat"><span>SYNC STATUS</span><span style="color:${prof.accent};">ACTIVE [Q]</span></div>
                <div style="margin-top:10px; font-size:12px; color:#c8d0da; line-height:1.5;">
                    <b>Powers:</b> ${prof.powers.map((p) => p.name + " — " + p.desc).join(" | ")}<br>
                    <b>Anomaly Side-Effect:</b> ${prof.weakness.name} — ${prof.weakness.desc}
                </div>
            `;
        } else {
            abilityBox.style.display = "none";
        }

        modal.style.display = "flex";
    }

    function findNearestInteraction() {
        nearestZone = null;
        let bestDist = 4.2;
        const pos = window.PLAYER.getPosition();
        const list = window.WORLD.getInteractables();

        for (let i = 0; i < list.length; i++) {
            const z = list[i];
            if (!z.visible) continue;
            // Hide realm pocket rings in Act I before corruption activates
            if (z.userData.interaction.startsWith("realm_") || z.userData.interaction === "big_red_btn_sub") {
                if (!gameState.story.systemUpdateApplied || gameState.story.corruptionLevel < 22) continue;
            }
            const d = Math.hypot(pos.x - z.position.x, pos.z - z.position.z);
            if (d < bestDist) {
                bestDist = d;
                nearestZone = z;
            }
        }

        const prompt = document.getElementById("interact");
        if (nearestZone && !window.DIALOGUE.isOpen() && !window.PHONE.isOpen()) {
            prompt.style.display = "block";
            prompt.textContent = `[ E ] ${nearestZone.userData.label}`;
        } else if (!gameState.player.onScooter && window.PLAYER.isNearScooter() && !window.DIALOGUE.isOpen()) {
            prompt.style.display = "block";
            prompt.textContent = "[ F ] MOUNT SWIFTDROP SCOOTER";
        } else {
            prompt.style.display = "none";
        }
    }

    // ── HUD Elements Cache ────────────────────────────────────────────────
    let hudElements = null;
    function getHudElements() {
        if (!hudElements) {
            hudElements = {
                money: document.getElementById("money"),
                rating: document.getElementById("rating"),
                roleTag: document.getElementById("roleTag"),
                questTitle: document.getElementById("questTitle"),
                questObjective: document.getElementById("questObjective"),
                timer: document.getElementById("timer"),
                scooterBadge: document.getElementById("scooterBadge"),
                staminaFill: document.getElementById("staminaBarFill"),
                gameClock: document.getElementById("gameClockDisplay"),
                powerHint: document.getElementById("powerHint"),
                phoneBtn: document.getElementById("phoneToggleBtn"),
                perfBadge: document.getElementById("perfBadge"),
                interact: document.getElementById("interact")
            };
            if (hudElements.perfBadge) {
                hudElements.perfBadge.onclick = cycleQuality;
            }
        }
        return hudElements;
    }

    function cycleQuality() {
        if (!window.WORLD || !window.WORLD.getQuality) return;
        const current = window.WORLD.getQuality();
        const next = (current === 'smooth' || current === 'low') ? 'balanced' : current === 'balanced' ? 'high' : 'smooth';
        window.WORLD.setQuality(next);
        const hud = getHudElements();
        if (hud.perfBadge) {
            hud.perfBadge.textContent = `${Math.round(currentFps)} FPS • ${next.toUpperCase()} [O]`;
        }
        window.NARRATIVE && window.NARRATIVE.pushToast(`Graphics set to ${next.toUpperCase()}`, "info");
    }

    function updateHud() {
        const hud = getHudElements();
        const rating = gameState.player.ratingSum / Math.max(1, gameState.player.ratingCount);
        if (hud.money) hud.money.textContent = "$" + gameState.player.money;
        if (hud.rating) hud.rating.textContent = `DRIVER RATING ★ ${rating.toFixed(2)}`;
        if (hud.roleTag) {
            hud.roleTag.textContent =
                gameState.story.knowledgeState >= 5
                    ? `REALM // ${gameState.realmId} • ACT ${gameState.story.act}`
                    : `COURIER SHIFT // ACT ${gameState.story.act}`;
        }

        const qInfo = window.NARRATIVE.getQuestHudText();
        if (hud.questTitle) hud.questTitle.textContent = qInfo.title;
        if (hud.questObjective) hud.questObjective.textContent = qInfo.obj;

        const cargo = gameState.player.activeCargo;
        if (hud.timer) {
            if (cargo && cargo.pickedUp) {
                hud.timer.textContent = `ETA ${cargo.timeLeft.toFixed(0)}s • CARGO ${cargo.condition}%`;
                hud.timer.style.color = cargo.condition < 65 ? "#ff7070" : "#ffd166";
            } else {
                hud.timer.textContent = window.NARRATIVE.getActiveTargetDistanceText();
                hud.timer.style.color = "#c5cdd6";
            }
        }

        if (hud.scooterBadge) {
            hud.scooterBadge.textContent = gameState.player.onScooter
                ? `SCOOTER: ${Math.abs(gameState.scooter.speed * 2.2).toFixed(0)} km/h | HULL ${gameState.scooter.durability}%`
                : `ON FOOT • STAMINA ${gameState.player.stamina.toFixed(0)}%`;
        }

        // Stamina bar fill
        if (hud.staminaFill && !gameState.player.onScooter) {
            const pct = Math.max(0, Math.min(100, gameState.player.stamina || 100));
            hud.staminaFill.style.width = pct + "%";
            hud.staminaFill.style.background = pct > 50 ? "#56d364" : pct > 25 ? "#ffd166" : "#ff7070";
        } else if (hud.staminaFill) {
            hud.staminaFill.style.width = "100%";
            hud.staminaFill.style.background = "#f6bd60";
        }

        // In-game clock display
        const gameTime = window.WORLD ? window.WORLD.getGameTime() : 0;
        const h = Math.floor(gameTime) % 24;
        const m = Math.floor((gameTime % 1) * 60);
        if (hud.gameClock) {
            hud.gameClock.textContent = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
        }

        if (hud.powerHint) {
            if (gameState.player.profileActivated) {
                const prof = window.CANON.PROFILES[gameState.player.archetype];
                hud.powerHint.style.display = "block";
                hud.powerHint.textContent = `Q — ${prof.powers[0].name}`;
            } else {
                hud.powerHint.style.display = "none";
            }
        }

        const unread = gameState.phone.unread || 0;
        if (hud.phoneBtn) {
            hud.phoneBtn.textContent = unread > 0 ? `📱 PHONE (${unread})` : "📱 PHONE [TAB]";
        }
    }

    // ── High-Performance Pre-rendered Base Minimap ─────────────────────────
    let baseMinimapCanvas = null;

    function initBaseMinimap() {
        const size = 170;
        const half = size / 2;
        const mapScale = (x) => half + (x / 150) * (half - 10);

        baseMinimapCanvas = document.createElement("canvas");
        baseMinimapCanvas.width = size;
        baseMinimapCanvas.height = size;
        const ctx = baseMinimapCanvas.getContext("2d");

        // Background
        ctx.fillStyle = "#0f0d0b";
        ctx.beginPath();
        ctx.arc(half, half, half, 0, Math.PI * 2);
        ctx.fill();

        // Clip to circle
        ctx.save();
        ctx.beginPath();
        ctx.arc(half, half, half - 1, 0, Math.PI * 2);
        ctx.clip();

        // Roads
        ctx.strokeStyle = "#2a2520";
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(half, 0); ctx.lineTo(half, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, half); ctx.lineTo(size, half); ctx.stroke();
        ctx.strokeStyle = "#3a3028";
        ctx.lineWidth = 5;
        const secRoads = [mapScale(-72), mapScale(72)];
        secRoads.forEach(r => {
            ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(r, size); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, r); ctx.lineTo(size, r); ctx.stroke();
        });

        // Building footprints
        const landmarks = [
            { x:0, z:-28, w:28, d:22, color:"#1e2a35" },
            { x:36, z:-34, w:18, d:14, color:"#2a1812" },
            { x:-36, z:-32, w:16, d:14, color:"#1e1710" },
            { x:-54, z:34, w:18, d:14, color:"#1a2218" },
            { x:-28, z:52, w:15, d:13, color:"#182225" },
            { x:54, z:26, w:18, d:14, color:"#192028" },
            { x:28, z:58, w:16, d:14, color:"#221820" },
            { x:44, z:48, w:18, d:16, color:"#231c14" },
            { x:82, z:28, w:4, d:4, color:"#282420" },
            { x:82, z:40, w:4, d:4, color:"#282420" },
            { x:110, z:52, w:24, d:18, color:"#2a2620" },
            { x:-96, z:-50, w:20, d:18, color:"#1a1e22" },
        ];
        landmarks.forEach(b => {
            const bx = mapScale(b.x) - (b.w / 300) * (half - 10);
            const bz = mapScale(b.z) - (b.d / 300) * (half - 10);
            const bw = (b.w / 150) * (half - 10);
            const bd = (b.d / 150) * (half - 10);
            ctx.fillStyle = b.color;
            ctx.fillRect(bx, bz, bw, bd);
        });

        ctx.restore();

        // Border ring
        ctx.strokeStyle = "#594e43";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(half, half, half - 0.5, 0, Math.PI * 2);
        ctx.stroke();
    }

    function drawMinimap() {
        const canvas = document.getElementById("minimap");
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        const size = 170;
        const half = size / 2;
        const mapScale = (x) => half + (x / 150) * (half - 10);

        if (!baseMinimapCanvas) initBaseMinimap();
        ctx.drawImage(baseMinimapCanvas, 0, 0);

        // Active target marker (pulsing white dot)
        const target = window.NARRATIVE ? window.NARRATIVE.getActiveTarget() : null;
        if (target) {
            const tx = mapScale(target.x), tz = mapScale(target.z);
            const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.005);
            ctx.fillStyle = `rgba(255,255,255,${0.6 + pulse * 0.4})`;
            ctx.beginPath();
            ctx.arc(tx, tz, 4 + pulse * 2, 0, Math.PI * 2);
            ctx.fill();
            // Direction line from player to target
            const p = window.PLAYER.getPosition();
            const px2 = mapScale(p.x), pz2 = mapScale(p.z);
            ctx.strokeStyle = "rgba(255,255,255,0.22)";
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 4]);
            ctx.beginPath(); ctx.moveTo(px2, pz2); ctx.lineTo(tx, tz); ctx.stroke();
            ctx.setLineDash([]);
        }

        // Scooter marker
        ctx.fillStyle = "#f6bd60";
        ctx.fillRect(mapScale(gameState.scooter.x) - 3, mapScale(gameState.scooter.z) - 3, 6, 6);

        // Player arrow (circle + forward direction)
        const p = window.PLAYER.getPosition();
        const px = mapScale(p.x), pz = mapScale(p.z);
        ctx.fillStyle = "#4ee1ff";
        ctx.beginPath();
        ctx.arc(px, pz, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(px - 1, pz - 7, 2, 7);

        // Game clock in minimap corner
        const gameTime = window.WORLD ? window.WORLD.getGameTime() : 0;
        const h = Math.floor(gameTime) % 24;
        const m = Math.floor((gameTime % 1) * 60);
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(0, 0, 60, 18);
        ctx.fillStyle = "#e6b87d";
        ctx.font = "bold 11px 'Segoe UI', monospace";
        ctx.textAlign = "left";
        ctx.fillText(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'00')}`, 5, 13);
    }

    let hudTimer = 0;
    let minimapTimer = 0;
    let interactTimer = 0;
    let currentFps = 60;
    let fpsUpdateTimer = 0;
    let lowFpsCounter = 0;

    function loop() {
        requestAnimationFrame(loop);
        window.__loopTicks = (window.__loopTicks || 0) + 1;
        const renderer = window.WORLD.getRenderer();
        const scene = window.WORLD.getScene();
        const camera = window.WORLD.getCamera();
        if (!renderer || !scene || !camera) return;

        const dt = Math.max(0.008, Math.min(clock.getDelta(), 0.05));
        const elapsed = clock.elapsedTime;

        // Rolling FPS tracking
        const instFps = 1 / dt;
        currentFps = currentFps * 0.92 + instFps * 0.08;

        if (document.getElementById("game").style.display === "block") {
            const uiBlocked =
                window.DIALOGUE.isOpen() ||
                window.PHONE.isOpen() ||
                document.getElementById("profileModal").style.display === "flex";

            window.PLAYER.update(dt, keys, gameState, uiBlocked);
            window.WORLD.updateWorldEntities(dt, elapsed, gameState);
            window.PROFILES.updatePowers(dt, gameState, scene);
            window.NARRATIVE.update(dt);

            // Throttled UI & Canvas draws for smooth 60 FPS
            interactTimer += dt;
            if (interactTimer >= 0.06) {
                interactTimer = 0;
                findNearestInteraction();
            }

            hudTimer += dt;
            if (hudTimer >= 0.09) {
                hudTimer = 0;
                updateHud();
            }

            minimapTimer += dt;
            if (minimapTimer >= 0.048) {
                minimapTimer = 0;
                drawMinimap();
            }

            // FPS display badge & auto-adaptation
            fpsUpdateTimer += dt;
            if (fpsUpdateTimer >= 0.4) {
                fpsUpdateTimer = 0;
                const hud = getHudElements();
                if (hud.perfBadge && window.WORLD.getQuality) {
                    hud.perfBadge.textContent = `${Math.round(currentFps)} FPS • ${window.WORLD.getQuality().toUpperCase()} [O]`;
                }

                // Automatic performance step-down if prolonged frame drop detected
                if (currentFps < 22) {
                    lowFpsCounter++;
                    if (lowFpsCounter >= 12) { // ~5 seconds below 22 FPS
                        lowFpsCounter = 0;
                        const q = window.WORLD.getQuality();
                        if (q === 'high') {
                            window.WORLD.setQuality('balanced');
                            window.NARRATIVE && window.NARRATIVE.pushToast("Performance auto-adjusted to BALANCED", "info");
                        } else if (q === 'balanced') {
                            window.WORLD.setQuality('low');
                            window.NARRATIVE && window.NARRATIVE.pushToast("Performance auto-adjusted to PERFORMANCE (Max FPS)", "info");
                        }
                    }
                } else {
                    lowFpsCounter = Math.max(0, lowFpsCounter - 1);
                }
            }

            // Occasional NPC speech bubble
            if (Math.random() < 0.0008 && window.WORLD.getWorldRefs) {
                const refs = window.WORLD.getWorldRefs();
                const npcList = refs.npcs;
                if (npcList && npcList.length > 0) {
                    const npc = npcList[Math.floor(Math.random() * npcList.length)];
                    if (npc && npc.position) {
                        const cam = window.WORLD.getCamera();
                        if (cam) {
                            const proj = npc.position.clone().project(cam);
                            const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
                            const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight - 60;
                            if (proj.z < 1 && sx > 0 && sx < window.innerWidth && sy > 0) {
                                const lines = [
                                    "Courier's late again...", "Did you see that billboard flicker?",
                                    "Something feels off today.", "SwiftDrop raised their fees again.",
                                    "I saw a double of myself yesterday.", "The news has been so strange lately.",
                                    "Have you noticed the sky looks different?", "My phone keeps glitching out.",
                                    "They say the market glitched for 3 seconds.", "Is it just me or is it raining data?"
                                ];
                                window.showNpcBubble && window.showNpcBubble(sx, sy, lines[Math.floor(Math.random() * lines.length)]);
                            }
                        }
                    }
                }
            }

            saveTick += dt;
            if (saveTick >= 6) {
                saveTick = 0;
                window.API.saveGameState(gameState).catch((err) => {
                    if (err.status === 410) location.reload();
                });
            }

            window.WORLD.render();
        }
    }

    function showError(msg) {
        const scr = document.getElementById("errorScreen");
        if (scr) {
            scr.style.display = "block";
            scr.textContent = "SYSTEM FAULT\n\n" + msg;
        }
    }

    return {
        boot,
        getState: () => gameState
    };
})();

// Global UI helpers accessible from other modules
window.showDeliveryPopup = function(amount, rating) {
    const el = document.getElementById("deliveryPopup");
    const amtEl = document.getElementById("dpAmount");
    const ratEl = document.getElementById("dpRating");
    if (!el) return;
    amtEl.textContent = "+" + (amount >= 0 ? "$" + amount : "$0");
    ratEl.textContent = "★ " + (rating || "5.0");
    el.classList.remove("show");
    void el.offsetWidth; // force reflow
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 2400);
};

window.triggerImpactFlash = function() {
    const el = document.getElementById("impactFlash");
    if (!el) return;
    el.classList.remove("active");
    void el.offsetWidth;
    el.classList.add("active");
    setTimeout(() => el.classList.remove("active"), 380);
};

window.showNpcBubble = function(screenX, screenY, text) {
    const bubble = document.createElement("div");
    bubble.className = "npcBubble";
    bubble.textContent = text;
    bubble.style.left = screenX + "px";
    bubble.style.top = screenY + "px";
    document.body.appendChild(bubble);
    setTimeout(() => bubble.remove(), 3600);
};

window.addEventListener("load", () => {
    window.GAME.boot();
});
