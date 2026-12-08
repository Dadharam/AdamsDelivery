/**
 * Ending Evaluation Engine & Resolution Screen for ADAM'S DELIVERY / VIRAL REALM.
 * Implements all 15 canonical endings, strict server-backed THE NULL irreversibility,
 * complete-truth THE TRUTH escape, and server-backed New Game+ THE LOOP.
 */

window.ENDINGS = (function () {
    function getEndingMeta(id) {
        return window.CANON.ENDINGS.find((e) => e.id === id) || window.CANON.ENDINGS[11];
    }

    function evaluateRecommendedEnding(gameState, explicitChoice = null) {
        if (explicitChoice) return explicitChoice;

        const s = gameState.stats;
        const ks = gameState.story.knowledgeState;
        const ev = gameState.evidence.discovered;
        const truthReady = ks >= 10 && ev.includes("ev_outside_news") && ev.includes("ev_entry_record");

        // Conformist / Early Shift Finishers (Low Awareness)
        if (ks <= 3) {
            if (s.conformity >= 5 && s.rebellion <= 2) return "12_THE_NPC";
            if (gameState.player.money >= 300 && (s.manipulation >= 3 || gameState.story.choices.alley_bribe_taken)) {
                return "06_THE_CONSUMER";
            }
            if (s.belief >= 4 && s.empathy >= 3) return "02_THE_BELIEVER";
            if (s.rebellion >= 5) return "05_THE_REBEL";
            return "12_THE_NPC";
        }

        // Simulation Discovered (State 5, Creator unknown)
        if (ks === 4 || ks === 5) {
            if (s.rebellion >= 5 && s.manipulation >= 4) return "04_THE_VIRUS";
            if (s.rebellion >= 5) return "05_THE_REBEL";
            if (s.influence >= 5 && s.manipulation >= 4) return "07_THE_INFLUENCER";
            if (s.belief >= 5) return "02_THE_BELIEVER";
            if (s.repair >= 4 && s.truth >= 4) return "03_THE_ARCHITECT";
            if (s.empathy >= 4 && s.collectiveBehavior >= 4 && s.influence >= 3) return "09_THE_COLLECTIVE";
            if (gameState.story.worldStates.broadcastAttempted && s.collectiveBehavior < 4) return "08_THE_LONELY_TRUTH";
            if (s.skepticism >= 5 && gameState.story.worldStates.spiceBombsUsed === 0 && gameState.story.worldStates.vodkaSurgesUsed === 0) {
                return "10_THE_PURIST";
            }
            return "01_THE_AWAKENED";
        }

        // Creator Discovered (States 6..10)
        if (truthReady && s.truth >= 6 && s.outsideAwareness >= 3) {
            return "15_THE_TRUTH";
        }
        if (ks >= 6 && !truthReady) {
            if (s.influence >= 5 || s.manipulation >= 5) return "13_THE_GOD";
            if (s.repair >= 5) return "03_THE_ARCHITECT";
            return "14_THE_NULL";
        }
        return "01_THE_AWAKENED";
    }

    async function triggerEnding(endingId, gameState, customNote = "") {
        const meta = getEndingMeta(endingId);
        document.exitPointerLock && document.exitPointerLock();
        window.DIALOGUE.close(false);
        window.PHONE.close();
        window.AUDIO.updateScooterEngine(false, 0);

        const summary = {
            deliveries: gameState.player.deliveries,
            money: gameState.player.money,
            knowledgeState: gameState.story.knowledgeState,
            archetype: gameState.player.archetype,
            corruptionLevel: gameState.story.corruptionLevel,
            loopCount: gameState.loopCount,
            statsSnapshot: gameState.stats
        };

        if (endingId === "14_THE_NULL") {
            window.AUDIO.playGlitch();
            const res = await window.API.terminateNull(
                gameState.realmId,
                "TERMINATE SIMULATION invoked before full outside-world Truth reconstruction.",
                summary
            );
            renderNullLockScreen(res);
            return;
        }

        if (endingId === "11_THE_LOOP") {
            const res = await window.API.triggerLoop(gameState, endingId, summary);
            renderEndingScreen(meta, gameState, customNote, res);
            return;
        }

        const markStatus = endingId === "15_THE_TRUTH" ? "escaped" : "completed";
        const res = await window.API.recordEnding(
            gameState.realmId,
            meta.id,
            meta.name,
            summary,
            markStatus
        );
        renderEndingScreen(meta, gameState, customNote, res);
    }

    function renderNullLockScreen(realmData) {
        const gameDiv = document.getElementById("game");
        const hud = document.getElementById("hud");
        if (gameDiv) gameDiv.style.display = "none";
        if (hud) hud.style.display = "none";
        document.getElementById("titleScreen").style.display = "none";
        document.getElementById("questionnaire").style.display = "none";
        document.getElementById("profileReveal").style.display = "none";

        const lock = document.getElementById("nullLockScreen");
        lock.style.display = "flex";
        document.getElementById("nullRealmId").textContent = realmData.realm_id;
        document.getElementById("nullTimestamp").textContent = realmData.terminated_at || "PERMANENT";
        document.getElementById("nullReason").textContent =
            realmData.termination_reason || "VIRAL REALM terminated without recovering outside history.";

        const deadList = document.getElementById("nullRegistryList");
        if (deadList && realmData.terminated_realms) {
            deadList.innerHTML = realmData.terminated_realms
                .map((r) => `<li><code>${r.realm_id}</code> — TERMINATED (${String(r.terminated_at).slice(0, 19)})</li>`)
                .join("");
        }

        document.getElementById("provisionNewRealmBtn").onclick = async () => {
            if (!confirm("This permanently leaves Realm " + realmData.realm_id + " dead forever and registers a separate Realm ID. Proceed?")) {
                return;
            }
            await window.API.provisionNewRealm();
            location.reload();
        };
    }

    function renderEndingScreen(meta, gameState, customNote, serverPayload) {
        document.getElementById("game").style.display = "none";
        document.getElementById("hud").style.display = "none";

        const screen = document.getElementById("endingScreen");
        screen.style.display = "flex";
        screen.dataset.endingId = meta.id;

        const badge = document.getElementById("endingBadge");
        badge.dataset.endingId = meta.id;
        badge.dataset.endingName = meta.name;
        badge.textContent = "SHIFT CONCLUDED";
        badge.style.color = "#f6bd60";

        document.getElementById("endingTagline").textContent = meta.tagline;
        document.getElementById("endingDescription").textContent = customNote || meta.desc;

        document.getElementById("endingTelemetry").innerHTML = `
            <div><b>REALM ID:</b> ${gameState.realmId} (Iteration #${gameState.loopCount})</div>
            <div><b>COURIER PROFILE:</b> ${window.CANON.PROFILES[gameState.player.archetype]?.codeName || "UNASSIGNED"}</div>
            <div><b>DELIVERIES:</b> ${gameState.player.deliveries} | <b>CASH:</b> $${gameState.player.money}</div>
        `;

        const loopBtn = document.getElementById("enterLoopBtn");
        const restartBtn = document.getElementById("restartFreshBtn");
        const archiveBtn = document.getElementById("openArchiveFromEndingBtn");
        if (archiveBtn) {
            archiveBtn.style.display = "none";
        }

        if (meta.id === "11_THE_LOOP") {
            loopBtn.style.display = "inline-block";
            loopBtn.textContent = `BEGIN LOOP #${(serverPayload?.loop_count ?? gameState.loopCount + 1)} (KEEP MEMORY)`;
            loopBtn.onclick = () => location.reload();
        } else {
            loopBtn.style.display = "inline-block";
            loopBtn.textContent = "ENTER THE LOOP (NG+ WITH NPC MEMORY)";
            loopBtn.onclick = async () => {
                await window.API.triggerLoop(gameState, meta.id, { transitionedFrom: meta.id });
                location.reload();
            };
        }

        restartBtn.onclick = async () => {
            await window.API.resetActiveSave(gameState.realmId);
            location.reload();
        };
    }

    async function openArchiveModal() {
        const modal = document.getElementById("archiveModal");
        modal.style.display = "flex";
        const grid = document.getElementById("archiveGrid");
        grid.innerHTML = "<div style='color:#9da6b3;'>Loading server records...</div>";

        try {
            const data = await window.API.getEndingsArchive();
            const archive = data && data.archive ? data.archive : [];
            if (!archive.length) {
                grid.innerHTML = `<div style="grid-column:1/-1; padding:24px; color:#a89f91; font-size:13px; line-height:1.6;">
                    No archived shift logs found for this workstation yet.<br>
                    Complete courier routes to log shift history.
                </div>`;
                return;
            }

            grid.innerHTML = archive.map((a, index) => {
                const s = a.summary_json || {};
                const deliveries = s.deliveries !== undefined ? s.deliveries : 0;
                const cash = s.money !== undefined ? `$${s.money}` : "—";
                const date = a.unlocked_at ? String(a.unlocked_at).slice(0, 19).replace("T", " ") : "Logged Shift";
                return `
                    <div class="archiveCard unlocked">
                        <div class="acTop">SHIFT LOG #${index + 1} // ITERATION #${a.loop_iteration ?? 0}</div>
                        <div class="acSub">
                            Timestamp: ${date}<br>
                            Deliveries: ${deliveries} | Earnings: ${cash}
                        </div>
                    </div>
                `;
            }).join("");
        } catch (err) {
            grid.innerHTML = `<div>Error loading archive: ${err.message}</div>`;
        }
    }

    return {
        evaluateRecommendedEnding,
        triggerEnding,
        renderNullLockScreen,
        openArchiveModal
    };
})();
