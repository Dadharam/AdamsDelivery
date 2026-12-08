/**
 * SwiftDrop Driver Optimization Profile system.
 * Act I: Purely corporate build onboarding, completely dormant during normal shifts.
 * Post-Ghost-Ping Update: Activates corrupted AI archetype powers & weaknesses.
 */

window.PROFILES = (function () {
    let qIndex = 0;
    let scores = { calculator: 0, spice: 0, athletic: 0, dealmaker: 0, iron: 0, oil: 0 };
    let statAccum = {};
    let recommendedId = "calculator";
    let powerTimers = {
        vodkaRageLeft: 0,
        academicOverdriveLeft: 0,
        spiceCloudLeft: 0,
        oilSenseLeft: 0,
        influenceLeft: 0,
        heistCloakLeft: 0,
        cooldown: 0,
        weaknessTick: 18
    };
    let spiceCloudMesh = null;

    function startOnboarding(onComplete) {
        qIndex = 0;
        scores = { calculator: 0, spice: 0, athletic: 0, dealmaker: 0, iron: 0, oil: 0 };
        statAccum = {};
        document.getElementById("titleScreen").style.display = "none";
        document.getElementById("questionnaire").style.display = "flex";
        renderQuestion(onComplete);
    }

    function renderQuestion(onComplete) {
        const list = window.CANON.ONBOARDING_QUESTIONS;
        const q = list[qIndex];
        document.getElementById("questionNumber").textContent =
            `SWIFTDROP ONBOARDING // QUESTION ${String(qIndex + 1).padStart(2, "0")} OF ${String(list.length).padStart(2, "0")}`;
        document.getElementById("questionText").textContent = q.text;
        document.getElementById("progressBar").style.width = `${(qIndex / list.length) * 100}%`;

        const box = document.getElementById("answers");
        box.innerHTML = "";
        q.answers.forEach((ans) => {
            const btn = document.createElement("button");
            btn.className = "answer";
            btn.textContent = ans.label;
            btn.onclick = () => {
                Object.entries(ans.weights).forEach(([k, v]) => {
                    scores[k] = (scores[k] || 0) + v;
                });
                if (ans.stats) {
                    Object.entries(ans.stats).forEach(([k, v]) => {
                        statAccum[k] = (statAccum[k] || 0) + v;
                    });
                }
                qIndex++;
                if (qIndex >= list.length) {
                    finishQuestionnaire(onComplete);
                } else {
                    renderQuestion(onComplete);
                }
            };
            box.appendChild(btn);
        });
    }

    function finishQuestionnaire(onComplete) {
        let best = "calculator";
        let maxVal = -Infinity;
        Object.entries(scores).forEach(([k, v]) => {
            if (v > maxVal) {
                maxVal = v;
                best = k;
            }
        });
        recommendedId = best;
        showProfileReveal(recommendedId, onComplete);
    }

    function showProfileReveal(selectedId, onComplete) {
        const prof = window.CANON.PROFILES[selectedId];
        document.getElementById("questionnaire").style.display = "none";
        document.getElementById("profileBrowser").style.display = "none";
        document.getElementById("profileReveal").style.display = "flex";

        document.getElementById("archetypeText").textContent = prof.codeName;
        document.getElementById("archetypeRole").textContent = prof.corporateRole;
        document.getElementById("archetypeDesc").textContent = prof.corporateSummary;
        document.getElementById("archetypePerks").textContent = "LOGISTICS TAGS: " + prof.perksLabel;

        document.getElementById("enterGame").onclick = () => {
            document.getElementById("profileReveal").style.display = "none";
            onComplete(selectedId, statAccum);
        };

        document.getElementById("viewOtherProfilesBtn").onclick = () => {
            openProfileBrowser(selectedId, onComplete);
        };
    }

    function openProfileBrowser(currentId, onComplete) {
        document.getElementById("profileReveal").style.display = "none";
        const modal = document.getElementById("profileBrowser");
        modal.style.display = "flex";
        const grid = document.getElementById("profileGrid");
        grid.innerHTML = "";

        Object.values(window.CANON.PROFILES).forEach((prof) => {
            const card = document.createElement("div");
            card.className = "profileOptionCard" + (prof.id === recommendedId ? " recommended" : "") + (prof.id === currentId ? " selected" : "");
            card.innerHTML = `
                <div class="poBadge">${prof.id === recommendedId ? "SYSTEM RECOMMENDED" : "ALTERNATIVE BUILD"}</div>
                <div class="poTitle">${prof.codeName}</div>
                <div class="poRole">${prof.corporateRole}</div>
                <div class="poDesc">${prof.corporateSummary}</div>
                <div class="poPerks">${prof.perksLabel}</div>
            `;
            card.onclick = () => showProfileReveal(prof.id, onComplete);
            grid.appendChild(card);
        });
    }

    function getActiveModifiers(gameState) {
        if (!gameState || !gameState.player.profileActivated) {
            return { speedMult: 1, jumpVel: 8.2, staminaDrain: 22, steerMult: 1, vodkaSway: false };
        }
        const arch = gameState.player.archetype;
        const mods = { speedMult: 1, jumpVel: 8.2, staminaDrain: 22, steerMult: 1, vodkaSway: false };

        if (arch === "athletic") {
            mods.speedMult = 1.32;
            mods.jumpVel = 12.2;
            mods.staminaDrain = 9;
        } else if (arch === "calculator") {
            mods.speedMult = powerTimers.academicOverdriveLeft > 0 ? 1.38 : 1.1;
            mods.steerMult = 1.2;
        } else if (arch === "iron") {
            if (powerTimers.vodkaRageLeft > 0) {
                mods.speedMult = 1.4;
                mods.vodkaSway = true;
                mods.steerMult = 0.72;
            }
        } else if (arch === "oil") {
            if (!gameState.player.onScooter) {
                mods.speedMult = 0.86; // Immobile Capitalist on foot
                mods.staminaDrain = 32;
            }
        }
        return mods;
    }

    function triggerActivePower(gameState, scene) {
        if (!gameState.player.profileActivated) {
            // Completely silent / ordinary in Act I
            return false;
        }
        if (powerTimers.cooldown > 0) {
            window.NARRATIVE.pushToast(`Optimization module recharging (${powerTimers.cooldown.toFixed(0)}s)...`, "info");
            return false;
        }

        const arch = gameState.player.archetype;
        window.AUDIO.playPower();
        powerTimers.cooldown = 8;

        if (arch === "spice") {
            powerTimers.spiceCloudLeft = 6;
            gameState.story.worldStates.spiceBombsUsed += 1;
            const pos = window.PLAYER.getPosition();
            if (spiceCloudMesh) scene.remove(spiceCloudMesh);
            spiceCloudMesh = new THREE.Mesh(
                new THREE.SphereGeometry(7, 14, 10),
                new THREE.MeshBasicMaterial({ color: 0xff6200, transparent: true, opacity: 0.34, wireframe: true })
            );
            spiceCloudMesh.position.set(pos.x, 1.5, pos.z);
            scene.add(spiceCloudMesh);
            const spicyBonus = gameState.player.activeCargo && gameState.player.activeCargo.spicy ? " (CARGO BOOSTED!)" : "";
            window.NARRATIVE.pushToast(`SPICE BOMB DEPLOYED${spicyBonus} — Area hazard stun active!`, "anomaly");
            gameState.stats.rebellion += 1;
        } else if (arch === "athletic") {
            powerTimers.heistCloakLeft = 7;
            window.NARRATIVE.pushToast("ATHLETIC HEIST SURGE — Agility & Lock Manipulation boosted!", "anomaly");
            gameState.stats.curiosity += 1;
        } else if (arch === "dealmaker") {
            powerTimers.influenceLeft = 10;
            window.NARRATIVE.pushToast("INFLUENCE ACTIVE — Next contract payout & persuasion boosted (+35%)!", "anomaly");
            gameState.stats.influence += 2;
        } else if (arch === "iron") {
            powerTimers.vodkaRageLeft = 9;
            gameState.story.worldStates.vodkaSurgesUsed += 1;
            window.NARRATIVE.pushToast("VODKA RAGE ENGAGED — Max durability & speed! (Overindulgence sway active)", "anomaly");
            gameState.stats.rebellion += 1;
        } else if (arch === "calculator") {
            powerTimers.academicOverdriveLeft = 9;
            gameState.stats.investigation += 1;
            const distInfo = window.NARRATIVE.getActiveTargetDistanceText();
            window.NARRATIVE.pushToast(`MATHEMATICAL GENIUS — ${distInfo} | Lock overrides ready.`, "anomaly");
        } else if (arch === "oil") {
            powerTimers.oilSenseLeft = 10;
            const refs = window.WORLD.getWorldRefs();
            refs.oilNodes.forEach((n) => { n.visible = true; });
            window.NARRATIVE.pushToast("OIL SENSE PULSE — Underground fuel & power conduits illuminated!", "anomaly");
            gameState.stats.investigation += 1;
        }
        return true;
    }

    function updatePowers(dt, gameState, scene) {
        if (powerTimers.cooldown > 0) powerTimers.cooldown = Math.max(0, powerTimers.cooldown - dt);
        if (powerTimers.vodkaRageLeft > 0) powerTimers.vodkaRageLeft = Math.max(0, powerTimers.vodkaRageLeft - dt);
        if (powerTimers.academicOverdriveLeft > 0) powerTimers.academicOverdriveLeft = Math.max(0, powerTimers.academicOverdriveLeft - dt);
        if (powerTimers.influenceLeft > 0) powerTimers.influenceLeft = Math.max(0, powerTimers.influenceLeft - dt);
        if (powerTimers.heistCloakLeft > 0) powerTimers.heistCloakLeft = Math.max(0, powerTimers.heistCloakLeft - dt);

        if (powerTimers.spiceCloudLeft > 0) {
            powerTimers.spiceCloudLeft = Math.max(0, powerTimers.spiceCloudLeft - dt);
            if (spiceCloudMesh) {
                spiceCloudMesh.rotation.y += dt * 1.8;
                if (powerTimers.spiceCloudLeft <= 0) {
                    scene.remove(spiceCloudMesh);
                    spiceCloudMesh = null;
                }
            }
        }
        if (powerTimers.oilSenseLeft > 0) {
            powerTimers.oilSenseLeft = Math.max(0, powerTimers.oilSenseLeft - dt);
            if (powerTimers.oilSenseLeft <= 0) {
                window.WORLD.getWorldRefs().oilNodes.forEach((n) => { n.visible = false; });
            }
        }

        // Canonical Weaknesses trigger periodically ONLY after Profile Activation!
        if (gameState.player.profileActivated && gameState.story.corruptionLevel >= 22) {
            powerTimers.weaknessTick -= dt;
            if (powerTimers.weaknessTick <= 0) {
                powerTimers.weaknessTick = 32;
                triggerCanonicalWeaknessEvent(gameState);
            }
        }
    }

    function triggerCanonicalWeaknessEvent(gameState) {
        const arch = gameState.player.archetype;
        if (arch === "calculator") {
            window.NARRATIVE.pushPhoneMessage(
                "PARENT-BOT // 26TH HOUR",
                "Family Monitor",
                "Why are you delivering noodles at Hour 25?! Complete the mental math drill right now or lose focus!"
            );
            window.NARRATIVE.pushToast("WEAKNESS: THE 26TH HOUR — Check Messages for Academic Overdrive drill!", "warn");
        } else if (arch === "spice") {
            window.NARRATIVE.pushPhoneMessage(
                "ULTRA-GOLD-CHIT-FUND",
                "Verified Offer??",
                "CONGRATULATIONS! Send $50 deposit to unlock GUARANTEED 9,000% return in 4 minutes!"
            );
            window.NARRATIVE.pushToast("WEAKNESS: SCAM BAIT — Suspicious high-yield offer pinged your phone.", "warn");
        } else if (arch === "athletic") {
            gameState.player.money = Math.max(0, gameState.player.money - 15);
            window.NARRATIVE.pushPhoneNotification(
                "Civic Compliance Auto-Flag",
                "PRIME SUSPECT ALERT: Neighborhood sensor flagged matching profile near block perimeter (-$15 automated audit fee)."
            );
            window.NARRATIVE.pushToast("PRIME SUSPECT — Corrupted justice algorithm flagged you automatically (-$15).", "warn");
        } else if (arch === "dealmaker") {
            window.NARRATIVE.pushPhoneMessage(
                "ARB_TERMINAL",
                "High-Margin Detour",
                "Forget the $75 food order—Ledger Row is offering a $300 speculative flip RIGHT NOW."
            );
            window.NARRATIVE.pushToast("WEAKNESS: GREED — High-payout detour tempting your route!", "warn");
        } else if (arch === "iron") {
            window.NARRATIVE.pushToast("WEAKNESS: OVERINDULGENCE — Craving Foundry Tonic stabilizes speed at cost of focus.", "warn");
        } else if (arch === "oil") {
            window.NARRATIVE.pushToast("WEAKNESS: IMMOBILE CAPITALIST — Walking stamina drains rapidly; check Gusher Strip payouts.", "warn");
        }
    }

    function isInfluenceActive() {
        return powerTimers.influenceLeft > 0;
    }

    function grantAcademicOverdrive(gameState) {
        powerTimers.academicOverdriveLeft = 18;
        gameState.story.worldStates.studyInterruptionsCleared += 1;
        window.NARRATIVE.pushToast("ACADEMIC OVERDRIVE ACTIVATED (+38% speed & precision!)", "anomaly");
    }

    return {
        startOnboarding,
        getActiveModifiers,
        triggerActivePower,
        updatePowers,
        isInfluenceActive,
        grantAcademicOverdrive
    };
})();
