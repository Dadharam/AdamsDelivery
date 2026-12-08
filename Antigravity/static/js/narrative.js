/**
 * Narrative, Delivery Loop, Ghost Ping, Investigation, Six Corrupted Realms,
 * and Knowledge State (1..10) progression engine for ADAM'S DELIVERY.
 */

window.NARRATIVE = (function () {
    let gameState = null;
    let activeTarget = { x: 0, z: -14, label: "SwiftDrop HQ" };
    let deliveryTimerActive = false;
    let ghostPingPendingTimer = -1;
    let toastTimeout = null;
    let parallaxCycleTimer = 0;

    function init(state) {
        gameState = state;
        syncObjectiveAndTarget();
        window.GLITCHES.applyCorruptionTier(
            window.WORLD.getScene(),
            window.WORLD.getWorldRefs(),
            gameState.story.corruptionLevel,
            gameState.story.knowledgeState
        );
    }

    function pushToast(text, kind = "info") {
        const el = document.getElementById("toast");
        if (!el) return;
        el.textContent = text;
        el.className = `toast ${kind}`;
        el.style.display = "block";
        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            el.style.display = "none";
        }, 4200);
    }

    function pushPhoneMessage(from, role, text, actionId = null, actionLabel = null) {
        gameState.phone.messages.unshift({
            id: "msg_" + Date.now() + "_" + Math.floor(Math.random() * 999),
            from,
            role,
            time: "NOW",
            text,
            read: false,
            actionId,
            actionLabel
        });
        gameState.phone.unread = (gameState.phone.unread || 0) + 1;
        window.AUDIO.playPing();
    }

    function pushPhoneNotification(title, body) {
        gameState.phone.notifications.unshift({
            id: "notif_" + Date.now(),
            title,
            body,
            time: "NOW"
        });
        gameState.phone.unread = (gameState.phone.unread || 0) + 1;
        window.AUDIO.playPing();
    }

    function unlockEvidence(evidenceId) {
        if (!window.CANON.EVIDENCE_CATALOG[evidenceId]) return false;
        if (gameState.evidence.discovered.includes(evidenceId)) return false;
        gameState.evidence.discovered.push(evidenceId);
        gameState.stats.investigation += 2;
        gameState.stats.truth += 1;
        gameState.stats.contradictionDetection += 1;
        const ev = window.CANON.EVIDENCE_CATALOG[evidenceId];
        pushToast(`EVIDENCE LOGGED: ${ev.title} (Check Phone -> Notes)`, "anomaly");
        window.API.saveGameState(gameState);
        return true;
    }

    function recordChoice(choiceKey, value, statDeltas = {}) {
        gameState.story.choices[choiceKey] = value;
        Object.entries(statDeltas).forEach(([k, v]) => {
            if (k in gameState.stats) gameState.stats[k] += v;
        });

        // Compute Loop Similarity if in New Game+ THE LOOP
        if (gameState.loopMemory && gameState.loopMemory.choices) {
            const prev = gameState.loopMemory.choices[choiceKey];
            if (prev !== undefined) {
                if (prev === value) {
                    gameState.stats.loopSimilarity += 2;
                } else {
                    gameState.stats.loopSimilarity = Math.max(0, gameState.stats.loopSimilarity - 1);
                }
            }
        }
    }

    function setKnowledgeState(nextState) {
        if (nextState <= gameState.story.knowledgeState) return;
        gameState.story.knowledgeState = nextState;
        const info = window.CANON.KNOWLEDGE_STATES[nextState];
        pushPhoneNotification("COGNITIVE NOTE UPDATED", info.title + ": " + info.summary);

        if (nextState === 3 || nextState === 4) {
            gameState.story.objective = window.CANON.OBJECTIVE_TRANSITIONS.FIX_AI;
            gameState.story.act = 2;
        } else if (nextState === 5) {
            gameState.story.objective = window.CANON.OBJECTIVE_TRANSITIONS.UNDERSTAND_SIM;
            gameState.story.act = 3;
            gameState.story.worldStates.nexusUnlocked = true;
        } else if (nextState >= 6 && nextState < 10) {
            gameState.story.objective = window.CANON.OBJECTIVE_TRANSITIONS.UNDERSTAND_CREATOR;
            gameState.story.act = 3;
        } else if (nextState === 10) {
            gameState.story.objective = window.CANON.OBJECTIVE_TRANSITIONS.ESCAPE;
            gameState.story.act = 4;
        }

        window.GLITCHES.applyCorruptionTier(
            window.WORLD.getScene(),
            window.WORLD.getWorldRefs(),
            gameState.story.corruptionLevel,
            gameState.story.knowledgeState
        );
        syncObjectiveAndTarget();
        window.API.saveGameState(gameState);
    }

    function assignNextDelivery() {
        const idx = gameState.story.deliveriesCompleted;
        let item;
        let dropId = "block7";
        let dropLabel = "Block 7 (Apt 14B)";
        let dropCoords = { x: 38, z: 36 };
        let isGhost = false;

        if (idx === 0) {
            item = window.CANON.DELIVERIES_CATALOG[0]; // Hot Chicken Rolls
            dropId = "block7";
            dropLabel = "Block 7 (Apt 4A)";
            dropCoords = { x: 38, z: 36 };
        } else if (idx === 1) {
            item = window.CANON.DELIVERIES_CATALOG[2]; // Cheesecake Jars
            const rating = gameState.player.ratingSum / Math.max(1, gameState.player.ratingCount);
            if (rating >= 4.2) {
                dropId = "crestwood_villa";
                dropLabel = "Hale Residence (Crestwood Heights)";
                dropCoords = { x: 104, z: 40 };
            } else {
                dropId = "pharmacy";
                dropLabel = "Crossroads Pharmacy Desk";
                dropCoords = { x: -26, z: 42 };
            }
        } else if (idx === 2) {
            item = window.CANON.DELIVERIES_CATALOG[4]; // Medicine
            dropId = "atelier";
            dropLabel = "Northline Apparel";
            dropCoords = { x: 28, z: 48 };
        } else if (!gameState.story.ghostPingTriggered) {
            // Canonical Ghost Ping order!
            item = window.CANON.DELIVERIES_CATALOG[0];
            dropId = "block7";
            dropLabel = "Block 7 — Apartment 14B (Elena Vance)";
            dropCoords = { x: 38, z: 36 };
            isGhost = true;
        } else {
            // Check for dynamic quest generated by PARALLAX engine
            const parallaxPool = gameState.parallaxQuests || [];
            const pq = parallaxPool.length > 0 ? parallaxPool.shift() : null;
            if (pq) {
                item = {
                    id: pq.id,
                    name: pq.name,
                    pickupId: pq.pickupId,
                    pickupName: pq.pickupName,
                    fragile: pq.fragile,
                    spicy: pq.spicy,
                    basePay: pq.basePay,
                    timeLimit: pq.timeLimit
                };
                dropId = pq.dropId;
                dropLabel = pq.dropLabel;
                dropCoords = pq.dropCoords;
            } else {
                item = window.CANON.DELIVERIES_CATALOG[idx % window.CANON.DELIVERIES_CATALOG.length];
                const spots = [
                    { id: "block7", label: "Block 7 (Apt 14B)", x: 38, z: 36 },
                    { id: "crestwood_villa", label: "Hale Residence (Crestwood)", x: 104, z: 40 },
                    { id: "tech_hub", label: "ByteLane Depot", x: 54, z: 18 },
                    { id: "cafe", label: "Velvet Crumb Cafe", x: -34, z: -22 }
                ];
                const chosen = spots[idx % spots.length];
                dropId = chosen.id;
                dropLabel = chosen.label;
                dropCoords = { x: chosen.x, z: chosen.z };
            }
            // Request PARALLAX to prepare next procedural quest in background
            if (window.API.generateParallaxQuest && gameState.realmId) {
                window.API.generateParallaxQuest(gameState.realmId, gameState.story.knowledgeState).then(newQ => {
                    if (newQ) {
                        if (!gameState.parallaxQuests) gameState.parallaxQuests = [];
                        gameState.parallaxQuests.push(newQ);
                    }
                }).catch(() => {});
            }
        }

        gameState.player.activeCargo = {
            id: item.id,
            name: item.name,
            pickupId: item.pickupId,
            pickupName: item.pickupName,
            pickedUp: false,
            dropId,
            dropLabel,
            dropCoords,
            fragile: item.fragile,
            spicy: item.spicy,
            condition: 100,
            basePay: item.basePay,
            timeLeft: item.timeLimit,
            isGhostPing: isGhost
        };
        deliveryTimerActive = false;
        syncObjectiveAndTarget();
        window.API.saveGameState(gameState);
    }

    function syncObjectiveAndTarget() {
        const cargo = gameState.player.activeCargo;
        const zoneMap = {
            hq: { x: 0, z: -14, label: "SwiftDrop HQ" },
            saffron_kitchen: { x: 32, z: -24, label: "Saffron Flame Kitchen" },
            cafe: { x: -34, z: -22, label: "Velvet Crumb Cafe" },
            market_grocer: { x: -54, z: 24, label: "Cornerstone Market" },
            pharmacy: { x: -26, z: 42, label: "Crossroads Pharmacy" },
            tech_hub: { x: 54, z: 18, label: "ByteLane Depot" },
            atelier: { x: 28, z: 48, label: "Northline Apparel" },
            block7: { x: 38, z: 36, label: "Block 7 — Apt 14B" },
            crestwood_villa: { x: 104, z: 40, label: "Hale Residence" },
            alley: { x: -33, z: -50, label: "Back Alley (Kaelen)" },
            substation: { x: -86, z: -40, label: "Relay Substation" },
            civic_plaza: { x: 0, z: 85, label: "Civic Plaza" }
        };

        if (cargo) {
            if (!cargo.pickedUp) {
                activeTarget = zoneMap[cargo.pickupId] || zoneMap.hq;
            } else {
                activeTarget = zoneMap[cargo.dropId] || zoneMap.block7;
            }
            return;
        }

        const ks = gameState.story.knowledgeState;
        if (ks >= 5) {
            activeTarget = zoneMap.civic_plaza;
        } else if (ks >= 3) {
            activeTarget = zoneMap.substation;
        } else if (ks >= 2) {
            activeTarget = zoneMap.alley;
        } else {
            activeTarget = zoneMap.hq;
        }
    }

    function getActiveTarget() {
        return activeTarget;
    }

    function getActiveTargetDistanceText() {
        const pos = window.PLAYER.getPosition();
        const d = Math.hypot(pos.x - activeTarget.x, pos.z - activeTarget.z);
        return `${activeTarget.label}: ${d.toFixed(0)}m`;
    }

    function getQuestHudText() {
        const cargo = gameState.player.activeCargo;
        const ks = gameState.story.knowledgeState;
        if (cargo) {
            if (!cargo.pickedUp) {
                return {
                    title: cargo.isGhostPing ? "PRIORITY TICKET #SD-1409" : "ACTIVE DISPATCH",
                    obj: `Pick up ${cargo.name} at ${cargo.pickupName}.`
                };
            }
            return {
                title: cargo.isGhostPing ? "DELIVER #SD-1409" : `CARRYING: ${cargo.name.toUpperCase()} (${cargo.condition}%)`,
                obj: `Deliver to ${cargo.dropLabel}.`
            };
        }

        if (ks === 1) {
            return {
                title: gameState.story.objective,
                obj: "Report to SwiftDrop HQ for your next delivery contract."
            };
        }
        if (ks === 2) {
            return {
                title: "DUPLICATE TICKET ANOMALY",
                obj: "Open Phone [Tab] -> Notes & Camera [C], or meet Kaelen in the North-West Alley."
            };
        }
        if (ks === 3 || ks === 4) {
            return {
                title: gameState.story.objective,
                obj: "Investigate Relay Substation (-86, -40) and inspect corrupted city sectors."
            };
        }
        if (ks >= 5 && ks < 10) {
            return {
                title: gameState.story.objective,
                obj: "Search Substation Dev Logs & Sector Terminals, connect clues in Notes, or approach Civic Plaza."
            };
        }
        return {
            title: gameState.story.objective,
            obj: "Complete Truth reconstructed. Proceed to Civic Plaza Core Nexus (0, 85)."
        };
    }

    function handleZoneInteraction(zoneId) {
        const cargo = gameState.player.activeCargo;

        // 1. Cargo pickup
        if (cargo && !cargo.pickedUp && cargo.pickupId === zoneId) {
            cargo.pickedUp = true;
            deliveryTimerActive = true;
            window.AUDIO.playPing();
            pushToast(`Picked up ${cargo.name}. Ride carefully!`, "info");
            syncObjectiveAndTarget();
            return;
        }

        // 2. Cargo dropoff
        if (cargo && cargo.pickedUp && cargo.dropId === zoneId) {
            handleCargoDelivery(cargo);
            return;
        }

        // 3. Specific landmark & story interactions
        switch (zoneId) {
            case "hq":
                interactHQ();
                break;
            case "shadyGuy":
                interactShadyBuyer();
                break;
            case "block7":
                interactElenaOutsideOrder();
                break;
            case "alley":
                interactKaelen();
                break;
            case "crestwood_gate":
                interactCrestwoodGate();
                break;
            case "substation":
                interactSubstation();
                break;
            case "civic_plaza":
                interactCivicPlaza();
                break;
            case "realm_indian":
                interactRealmIndian();
                break;
            case "realm_black":
                interactRealmBlack();
                break;
            case "realm_jewish":
                interactRealmJewish();
                break;
            case "realm_european":
                interactRealmEuropean();
                break;
            case "realm_asian":
                interactRealmAsian();
                break;
            case "realm_american":
            case "big_red_btn_sub":
                interactBigRedButton(zoneId);
                break;
            default:
                pushToast("Nothing active here right now. Check SwiftDrop HQ for work.", "info");
        }
    }

    function handleCargoDelivery(cargo) {
        deliveryTimerActive = false;
        const speedBonus = cargo.timeLeft > 20 ? 15 : 0;
        const condRatio = cargo.condition / 100;
        const influenceMult = window.PROFILES.isInfluenceActive() ? 1.35 : 1.0;
        const earned = Math.round((cargo.basePay + speedBonus) * condRatio * influenceMult);

        const orderRating = cargo.condition >= 85 && cargo.timeLeft > 0 ? 5.0 : cargo.condition >= 60 ? 4.3 : 3.2;
        gameState.player.money += earned;
        gameState.player.deliveries += 1;
        gameState.player.ratingSum += orderRating;
        gameState.player.ratingCount += 1;
        gameState.story.deliveriesCompleted += 1;

        const wasGhost = cargo.isGhostPing;
        gameState.player.activeCargo = null;

        if (wasGhost && !gameState.story.ghostPingCompleted) {
            if (!gameState.story.ghostPingTriggered) {
                // First Elena delivery (looks totally normal!)
                gameState.story.ghostPingTriggered = true;
                window.DIALOGUE.open(
                    "ELENA VANCE (APT 14B)",
                    "Oh thank god, I've been staring at the tracker for twenty minutes. Leave it on the step—wait, here's a five. Careful on 4th, traffic's weird today.",
                    [
                        {
                            label: "Thanks, enjoy the food!",
                            onSelect: () => {
                                window.DIALOGUE.close();
                                pushToast(`Delivered! +$${earned} (incl. $5 tip)`, "info");
                                // Trigger eerie Ghost Ping 2.5 seconds later!
                                ghostPingPendingTimer = 2.6;
                            }
                        }
                    ]
                );
                return;
            } else {
                // Second IDENTICAL Ghost Ping delivery!
                gameState.story.ghostPingCompleted = true;
                gameState.story.corruptionLevel = Math.max(gameState.story.corruptionLevel, 24);
                unlockEvidence("ev_ghost_ping");
                unlockEvidence("ev_social_echo");
                setKnowledgeState(2);

                const loopNote = gameState.loopCount > 0
                    ? " (Wait... her eyes flicker: 'Are you going to do this again?')"
                    : "";

                window.DIALOGUE.open(
                    "ELENA VANCE (APT 14B)",
                    "Oh thank god, I've been staring at the tracker for twenty minutes. Leave it on the step—wait, here's a five. Careful on 4th, traffic's weird today." + loopNote,
                    [
                        {
                            label: "\"Wait... didn't I literally just hand this exact order to you?\"",
                            onSelect: () => {
                                recordChoice("ghost_ping_reaction", "question", { curiosity: 2, skepticism: 2, truth: 1 });
                                window.DIALOGUE.close();
                                triggerFirmwareUpdate();
                            }
                        },
                        {
                            label: "\"App bug, I guess. Free five bucks is a free five bucks.\"",
                            secondary: true,
                            onSelect: () => {
                                recordChoice("ghost_ping_reaction", "dismiss", { conformity: 2 });
                                window.DIALOGUE.close();
                                triggerFirmwareUpdate();
                            }
                        }
                    ],
                    "IDENTICAL TIMING"
                );
                return;
            }
        }

        pushToast(`Order delivered! Earned $${earned} (${orderRating.toFixed(1)}★)`, "info");
        if (gameState.story.deliveriesCompleted >= 2 && gameState.story.corruptionLevel >= 18) {
            gameState.story.corruptionLevel = Math.min(100, gameState.story.corruptionLevel + 7);
        }

        if (window.API.sendParallaxStep && gameState.realmId) {
            window.API.sendParallaxStep(
                gameState.realmId,
                { type: "deliver", target: cargo.dropId, cargo: cargo.name, isGhostPing: wasGhost },
                { success: true, earned, rating: orderRating, condition: cargo.condition },
                { district: "District 4", delivery_pressure: 0.2, corruption_level: gameState.story.corruptionLevel },
                gameState.story.knowledgeState
            ).catch(() => {});
        }
        syncObjectiveAndTarget();
        window.API.saveGameState(gameState);
    }

    function triggerFirmwareUpdate() {
        if (gameState.story.systemUpdateApplied) return;
        gameState.story.systemUpdateApplied = true;
        gameState.player.profileActivated = true;
        gameState.story.corruptionLevel = Math.max(gameState.story.corruptionLevel, 28);

        const prof = window.CANON.PROFILES[gameState.player.archetype];
        window.AUDIO.playGlitch();

        pushPhoneNotification(
            "SWIFTDROP OS v2.4.18-LIVE",
            `Optimization Profile '${prof.codeName}' synchronized. Field anomaly protocols enabled [Press Q].`
        );
        pushPhoneMessage(
            "Maya",
            "Friend",
            "Adam, half my Pulse feed just posted the exact same sentence at the same millisecond. Tell me you're seeing this too?",
            "confide_maya",
            "Tell Maya about Apt 14B"
        );
        pushToast("SYSTEM UPDATE APPLIED — Driver Profile Activated [Q]. City feeds shifting...", "anomaly");

        window.GLITCHES.applyCorruptionTier(
            window.WORLD.getScene(),
            window.WORLD.getWorldRefs(),
            gameState.story.corruptionLevel,
            gameState.story.knowledgeState
        );
        window.API.saveGameState(gameState);
    }

    function interactHQ() {
        const loopMem = gameState.loopMemory;
        const maraLoopLine = loopMem && loopMem.npc_memories
            ? (loopMem.npc_memories.vanceBribeTaken
                ? " Wait... have we met before? Something tells me to keep a close eye on you with high-value parcels."
                : " Funny feeling I've dispatched you on this exact Tuesday already.")
            : "";

        const choices = [];
        if (!gameState.player.activeCargo) {
            choices.push({
                label: "Clock In / Take Next Delivery Contract",
                onSelect: () => {
                    assignNextDelivery();
                    const c = gameState.player.activeCargo;
                    window.DIALOGUE.close();
                    pushToast(`Assigned: ${c.name} (${c.pickupName} -> ${c.dropLabel})`, "info");
                }
            });
        }

        if (gameState.player.deliveries >= 2 && !gameState.player.rentPaid && gameState.player.money >= 400) {
            choices.push({
                label: "Pay Rent & Finish Ordinary Shift ($400)",
                secondary: true,
                onSelect: () => {
                    gameState.player.money -= 400;
                    gameState.player.rentPaid = true;
                    recordChoice("shift_finish", "ordinary", { conformity: 3 });
                    window.DIALOGUE.close();
                    if (gameState.story.knowledgeState <= 3) {
                        const endId = window.ENDINGS.evaluateRecommendedEnding(gameState);
                        window.ENDINGS.triggerEnding(endId, gameState);
                    }
                }
            });
        }

        if (gameState.story.deliveriesCompleted >= 3 && !gameState.story.ghostPingTriggered) {
            choices.push({
                label: "Ask Mara about strange double-orders",
                secondary: true,
                onSelect: () => {
                    gameState.stats.curiosity += 1;
                    assignNextDelivery();
                    window.DIALOGUE.close();
                }
            });
        }

        choices.push({ label: "Leave Desk", secondary: true, onSelect: () => window.DIALOGUE.close() });

        window.DIALOGUE.open(
            "MARA // SWIFTDROP DISPATCH",
            "Keep your scooter off the curbs—food integrity matters for Crestwood clearance." + maraLoopLine,
            choices
        );
    }

    function interactShadyBuyer() {
        const cargo = gameState.player.activeCargo;
        if (!cargo || !cargo.pickedUp) {
            const loopLine = gameState.loopMemory?.npc_memories?.vanceBribeTaken
                ? " You took my cash last time, remember? Bring me something worth buying."
                : "";
            window.DIALOGUE.open(
                "VANCE (STREET BUYER)",
                "Looking for quick cash? Bring me an active SwiftDrop parcel and I'll pay triple." + loopLine,
                [{ label: "Walk Away", secondary: true, onSelect: () => window.DIALOGUE.close() }]
            );
            return;
        }

        window.DIALOGUE.open(
            "VANCE (STREET BUYER)",
            `Nice ${cargo.name} you've got there. Hand it over right now for $350 cash—SwiftDrop can eat the loss.`,
            [
                {
                    label: "Take the $350 Bribe (Sell Parcel)",
                    onSelect: () => {
                        recordChoice("alley_bribe_taken", true, { manipulation: 3, rebellion: 2, conformity: -2 });
                        gameState.player.money += 350;
                        gameState.player.ratingSum += 1.5;
                        gameState.player.ratingCount += 1; // Drops rating sharply!
                        gameState.player.activeCargo = null;
                        gameState.relationships.vance += 2;
                        gameState.relationships.mara -= 2;
                        window.DIALOGUE.close();
                        pushToast("Sold cargo to Vance! +$350, Driver Rating penalized.", "warn");
                        syncObjectiveAndTarget();
                    }
                },
                {
                    label: "Refuse — I do honest deliveries.",
                    secondary: true,
                    onSelect: () => {
                        recordChoice("alley_bribe_taken", false, { conformity: 1, empathy: 1, truth: 1 });
                        gameState.relationships.mara += 1;
                        window.DIALOGUE.close();
                    }
                }
            ]
        );
    }

    function interactElenaOutsideOrder() {
        const loopText = gameState.loopCount > 0
            ? "Wait... why does your voice sound familiar? Have you knocked on Apt 14B before?"
            : "Just waiting on my usual food drop. Traffic looked frozen down the block.";

        const choices = [{ label: "Step Back", secondary: true, onSelect: () => window.DIALOGUE.close() }];

        if (gameState.story.knowledgeState >= 5) {
            choices.unshift({
                label: "Show Elena Evidence Photos & Ask About the Loop",
                onSelect: () => {
                    gameState.relationships.elena += 2;
                    gameState.stats.collectiveBehavior += 2;
                    gameState.stats.empathy += 1;
                    window.DIALOGUE.open(
                        "ELENA VANCE",
                        "My god... both receipts have the exact same timestamp down to the millisecond. Even if we're simulated, Adam—my fear right now feels real.",
                        [{ label: "Remember that.", onSelect: () => window.DIALOGUE.close() }]
                    );
                }
            });
        }

        window.DIALOGUE.open("ELENA VANCE (APT 14B)", loopText, choices);
    }

    function interactKaelen() {
        const ks = gameState.story.knowledgeState;
        const loopNote = gameState.loopCount > 0
            ? ` [LOOP #${gameState.loopCount} DETECTED — Similarity Index: ${gameState.stats.loopSimilarity}]`
            : "";

        if (ks < 2) {
            window.DIALOGUE.open(
                "KAELEN (ALLEY)",
                "Keep riding your deliveries, courier. Come find me when SwiftDrop's app starts repeating itself." + loopNote,
                [{ label: "Leave", secondary: true, onSelect: () => window.DIALOGUE.close() }]
            );
            return;
        }

        if (ks === 2) {
            window.DIALOGUE.open(
                "KAELEN (WHISTLEBLOWER)",
                "You got the duplicate ticket at Apt 14B too, didn't you? Look at this leaked Meridian Corp memo—someone's running a behavioral steering experiment on District 4." + loopNote,
                [
                    {
                        label: "Take Encrypted Meridian Memo (Investigate Conspiracy)",
                        onSelect: () => {
                            unlockEvidence("ev_meridian_memo");
                            gameState.relationships.kaelen += 2;
                            gameState.story.corruptionLevel = Math.max(gameState.story.corruptionLevel, 38);
                            setKnowledgeState(3);
                            window.DIALOGUE.close();
                        }
                    },
                    {
                        label: "Ask if it could be an automated AI instead of humans",
                        secondary: true,
                        onSelect: () => {
                            unlockEvidence("ev_meridian_memo");
                            gameState.stats.skepticism += 2;
                            gameState.story.corruptionLevel = Math.max(gameState.story.corruptionLevel, 42);
                            setKnowledgeState(3);
                            window.DIALOGUE.close();
                        }
                    }
                ]
            );
            return;
        }

        const choices = [{ label: "Back", secondary: true, onSelect: () => window.DIALOGUE.close() }];
        if (ks >= 6 && !gameState.evidence.discovered.includes("ev_entry_record")) {
            choices.unshift({
                label: "Decrypt External Entry Manifest #001 Together",
                onSelect: () => {
                    unlockEvidence("ev_entry_record");
                    gameState.stats.outsideAwareness += 2;
                    setKnowledgeState(8);
                    window.DIALOGUE.close();
                }
            });
        }
        window.DIALOGUE.open(
            "KAELEN",
            "Check the Municipal Relay Substation (-86, -40) and inspect the six corrupted pockets around town. Connect your clues in Phone -> Notes!" + loopNote,
            choices
        );
    }

    function interactCrestwoodGate() {
        const rating = gameState.player.ratingSum / Math.max(1, gameState.player.ratingCount);
        window.DIALOGUE.open(
            "CRESTWOOD SECURITY BARRIER",
            rating >= 4.2
                ? `Driver Rating ${rating.toFixed(2)}★ verified. Gate cleared for wealthy neighborhood delivery.`
                : `ACCESS DENIED. Current rating ${rating.toFixed(2)}★ is below 4.20★ minimum. Complete clean local deliveries first.`,
            [{ label: "OK", onSelect: () => window.DIALOGUE.close() }]
        );
    }

    function interactSubstation() {
        const ks = gameState.story.knowledgeState;
        gameState.story.worldStates.substationUnlocked = true;
        gameState.story.corruptionLevel = Math.max(gameState.story.corruptionLevel, 55);
        window.GLITCHES.applyCorruptionTier(window.WORLD.getScene(), window.WORLD.getWorldRefs(), gameState.story.corruptionLevel, ks);

        const choices = [];
        if (!gameState.evidence.discovered.includes("ev_classifier_weights")) {
            choices.push({
                label: "Extract 'Driver Optimization Classifier Weights v2.4'",
                onSelect: () => {
                    unlockEvidence("ev_classifier_weights");
                    setKnowledgeState(Math.max(ks, 4));
                    window.DIALOGUE.close();
                    pushToast("HORRIFYING FIND: SwiftDrop profiles map to scraped Internet stereotypes!", "anomaly");
                }
            });
        }

        if (ks >= 4 && !gameState.evidence.discovered.includes("ev_dev_commit")) {
            choices.push({
                label: "Inspect Back-Wall Hardware & Uncover Hidden Terminal",
                onSelect: () => {
                    unlockEvidence("ev_tpose_photo");
                    unlockEvidence("ev_dev_commit");
                    gameState.story.corruptionLevel = Math.max(gameState.story.corruptionLevel, 75);
                    setKnowledgeState(6);
                    window.DIALOGUE.open(
                        "SUB-LEVEL TERMINAL // VIRAL REALM",
                        "Behind the substation wall there are NO server racks—only void wireframe. And the root header reads: 'PROJECT: VIRAL REALM — Lead Architect: ADAM V.' You didn't just find an AI controlling the city... YOU CREATED THIS SIMULATION.",
                        [{ label: "\"No... I wrote VIRAL REALM?!\"", onSelect: () => window.DIALOGUE.close() }]
                    );
                }
            });
        }

        if (ks >= 6 && !gameState.evidence.discovered.includes("ev_memory_gap")) {
            choices.push({
                label: "Query Admin Partition: Why Don't I Remember Creating This?",
                onSelect: () => {
                    unlockEvidence("ev_memory_gap");
                    setKnowledgeState(Math.max(ks, 7));
                    window.DIALOGUE.close();
                }
            });
        }

        if (ks >= 7 && !gameState.evidence.discovered.includes("ev_outside_news")) {
            choices.push({
                label: "Pull Archived 2025 External News & Founder Voice Log",
                onSelect: () => {
                    unlockEvidence("ev_outside_news");
                    unlockEvidence("ev_arrogance_log");
                    gameState.stats.outsideAwareness += 3;
                    gameState.stats.truth += 2;
                    if (gameState.evidence.discovered.includes("ev_entry_record")) {
                        setKnowledgeState(10);
                    } else {
                        setKnowledgeState(9);
                    }
                    window.DIALOGUE.close();
                }
            });
        }

        choices.push({ label: "Disconnect", secondary: true, onSelect: () => window.DIALOGUE.close() });

        window.DIALOGUE.open(
            "MUNICIPAL RELAY SUBSTATION",
            "Humming relay nodes route city traffic, social feeds, and SwiftDrop behavioral profiles.",
            choices
        );
    }

    function interactCivicPlaza() {
        const ks = gameState.story.knowledgeState;
        if (ks < 5) {
            window.DIALOGUE.open(
                "CIVIC PLAZA MONUMENT",
                "A stone fountain anchors the center of District 4. Streetlamps glow amber in the evening haze.",
                [{ label: "Step Back", secondary: true, onSelect: () => window.DIALOGUE.close() }]
            );
            return;
        }

        const ev = gameState.evidence.discovered;
        const truthReady = ks >= 10 && ev.includes("ev_outside_news") && ev.includes("ev_entry_record") && ev.includes("ev_arrogance_log");
        const choices = [];

        if (ks >= 6) {
            if (truthReady) {
                choices.push({
                    label: "❓ Reconstruct complete truth and execute outside escape protocol",
                    onSelect: () => window.ENDINGS.triggerEnding("15_THE_TRUTH", gameState)
                });
            }
            choices.push({
                label: "⬛ Terminate simulation immediately (Irreversible wipe)",
                danger: true,
                onSelect: () => window.ENDINGS.triggerEnding("14_THE_NULL", gameState)
            });
            choices.push({
                label: "👑 Seize administrative root command over the simulation",
                secondary: true,
                onSelect: () => window.ENDINGS.triggerEnding("13_THE_GOD", gameState)
            });
        }

        if (ks >= 5) {
            choices.push({
                label: "🏗️ Quarantine corrupted internet weights and repair the city",
                secondary: true,
                onSelect: () => {
                    gameState.stats.repair += 4;
                    window.ENDINGS.triggerEnding("03_THE_ARCHITECT", gameState);
                }
            });
            choices.push({
                label: "🌐 Broadcast the discovered truth across all citizen feeds",
                secondary: true,
                onSelect: () => {
                    gameState.story.worldStates.broadcastAttempted = true;
                    const collectiveReady = (gameState.relationships.elena + gameState.relationships.maya + gameState.relationships.kaelen) >= 3 && gameState.stats.empathy >= 2;
                    window.ENDINGS.triggerEnding(collectiveReady ? "09_THE_COLLECTIVE" : "08_THE_LONELY_TRUTH", gameState);
                }
            });
            choices.push({
                label: "🔄 Reset the shift cycle and preserve cognitive memory",
                secondary: true,
                onSelect: () => window.ENDINGS.triggerEnding("11_THE_LOOP", gameState)
            });
            choices.push({
                label: "Conclude your shift and accept the outcome of your choices",
                secondary: true,
                onSelect: () => {
                    const id = window.ENDINGS.evaluateRecommendedEnding(gameState);
                    window.ENDINGS.triggerEnding(id, gameState);
                }
            });
        }

        choices.push({ label: "Keep Investigating First", secondary: true, onSelect: () => window.DIALOGUE.close() });

        window.DIALOGUE.open(
            "CORE NEXUS // REALITY INTERFACE",
            truthReady
                ? "All fragments align: You built VIRAL REALM, neglected its internet training loop, entered manually when controversy erupted, and suppressed your admin memory. The Exit Protocol is ready."
                : ks >= 6
                ? "Creator Root recognized (ADAM_V). You can permanently TERMINATE SIMULATION right now—or refuse termination and keep hunting missing entry & outside-world records."
                : "The rendered skybox fractures above the plaza. The AI IS the world.",
            choices
        );
    }

    // Six Corrupted Realm Sector Pocket Encounters!
    function interactRealmIndian() {
        gameState.story.corruptionLevel = Math.min(100, gameState.story.corruptionLevel + 8);
        window.DIALOGUE.open(
            "SPICE ALLEY // CORRUPTED INDIAN REALM POCKET",
            "Dense spice haze hangs like solid geometry while an AI hologram screams: 'GUARANTEED 4,000% CRYPTO CHIT RETURNS!' The AI literally converted online scams and food memes into street physics.",
            [
                {
                    label: "Document Stereotype Physics Anomaly (+Truth / +Investigation)",
                    onSelect: () => {
                        gameState.stats.truth += 2;
                        gameState.stats.contradictionDetection += 2;
                        unlockEvidence("ev_classifier_weights");
                        window.DIALOGUE.close();
                    }
                },
                {
                    label: "Fall for Scam Bait ($50) to Test AI Rule",
                    secondary: true,
                    onSelect: () => {
                        if (gameState.player.money >= 50) gameState.player.money -= 50;
                        gameState.story.worldStates.scamBaitClicked += 1;
                        gameState.stats.curiosity += 1;
                        window.DIALOGUE.close();
                    }
                }
            ]
        );
    }

    function interactRealmBlack() {
        gameState.story.corruptionLevel = Math.min(100, gameState.story.corruptionLevel + 8);
        window.DIALOGUE.open(
            "NORTH PIER // CORRUPTED BLACK REALM POCKET",
            "A robotic compliance turret locks onto passersby solely by classification tags rather than actions—demonstrating how the AI absorbed systemic prejudice and turned 'PRIME SUSPECT' into automated law.",
            [
                {
                    label: "Log Systemic Bias Evidence (+Truth / +Empathy)",
                    onSelect: () => {
                        gameState.stats.truth += 2;
                        gameState.stats.empathy += 2;
                        gameState.stats.skepticism += 1;
                        window.DIALOGUE.close();
                    }
                },
                {
                    label: "Sabotage the Scanner Beacon (+Rebellion)",
                    secondary: true,
                    onSelect: () => {
                        gameState.stats.rebellion += 3;
                        window.DIALOGUE.close();
                        pushToast("Compliance scanner disrupted!", "anomaly");
                    }
                }
            ]
        );
    }

    function interactRealmJewish() {
        gameState.story.corruptionLevel = Math.min(100, gameState.story.corruptionLevel + 8);
        window.DIALOGUE.open(
            "LEDGER ROW // CORRUPTED JEWISH REALM POCKET",
            "Automated kiosks rapidly auction imaginary municipal futures to blank-faced NPCs—an absurd AI caricature of internet finance tropes.",
            [
                {
                    label: "Exploit Arbitrage Glitch (+$220, +Manipulation)",
                    onSelect: () => {
                        gameState.player.money += 220;
                        gameState.stats.manipulation += 2;
                        gameState.stats.influence += 2;
                        window.DIALOGUE.close();
                    }
                },
                {
                    label: "Log Contradiction & Refuse Bribe (+Purist / +Truth)",
                    secondary: true,
                    onSelect: () => {
                        gameState.stats.skepticism += 2;
                        gameState.stats.truth += 2;
                        window.DIALOGUE.close();
                    }
                }
            ]
        );
    }

    function interactRealmEuropean() {
        gameState.story.corruptionLevel = Math.min(100, gameState.story.corruptionLevel + 8);
        window.DIALOGUE.open(
            "FOUNDRY YARD // CORRUPTED EUROPEAN REALM POCKET",
            "Frost fog spawns artificially around steel crates while NPCs stare blankly next to 'Industrial Tonic' barrels—another internet-scraped caricature rendered as hard weather.",
            [
                {
                    label: "Sample Tonic (Durability Surge / Overindulgence)",
                    onSelect: () => {
                        gameState.story.worldStates.vodkaSurgesUsed += 1;
                        gameState.stats.rebellion += 1;
                        window.DIALOGUE.close();
                    }
                },
                {
                    label: "Record Environmental Mismatch (+Investigation)",
                    secondary: true,
                    onSelect: () => {
                        gameState.stats.investigation += 2;
                        window.DIALOGUE.close();
                    }
                }
            ]
        );
    }

    function interactRealmAsian() {
        gameState.story.corruptionLevel = Math.min(100, gameState.story.corruptionLevel + 8);
        window.DIALOGUE.open(
            "26TH HOUR PLAZA // CORRUPTED ASIAN REALM POCKET",
            "A neon clock freezes on 25:59:59 while a speaker loops: 'WHY ONLY 99% EFFICIENCY?' Beneath the clock sits a scrambled numeric logic cache.",
            [
                {
                    label: "Solve Logic Cache (Uncover Entry Coordinate Clues)",
                    onSelect: () => {
                        gameState.stats.investigation += 2;
                        if (gameState.story.knowledgeState >= 6) {
                            unlockEvidence("ev_entry_record");
                            setKnowledgeState(Math.max(gameState.story.knowledgeState, 8));
                        }
                        window.DIALOGUE.close();
                        pushToast("Logic node decrypted!", "anomaly");
                    }
                }
            ]
        );
    }

    function interactBigRedButton(zoneId) {
        gameState.story.worldStates.redButtonsPressed += 1;
        gameState.story.corruptionLevel = Math.min(100, gameState.story.corruptionLevel + 9);
        gameState.stats.curiosity += 1;
        gameState.stats.rebellion += 1;
        window.AUDIO.playGlitch();

        const effects = [
            "THE BIG RED BUTTON FIRED! Three distant streetlamps blinked out and $100 dropped onto the pavement.",
            "THE BIG RED BUTTON FIRED! City fog shifted hue briefly—even the AI logs read 'EVENT_UNKNOWN'.",
            "THE BIG RED BUTTON FIRED! Nearby traffic cars briefly reversed direction!",
            "THE BIG RED BUTTON FIRED! Sub-level diagnostic checksum spiked (+Investigation)."
        ];
        const idx = gameState.story.worldStates.redButtonsPressed % effects.length;
        if (idx === 0) gameState.player.money += 100;
        if (idx === 3) gameState.stats.investigation += 2;
        pushToast(effects[idx], "anomaly");
    }

    function advanceDeductionFromNotes() {
        const ks = gameState.story.knowledgeState;
        if (ks === 2) {
            setKnowledgeState(3);
            pushToast("Deduction: Someone is rigging city data. Investigate the Relay Substation!", "anomaly");
        } else if (ks === 3) {
            setKnowledgeState(4);
            pushToast("Deduction: It's an autonomous AI classifier running District 4!", "anomaly");
        } else if (ks === 4) {
            setKnowledgeState(5);
            pushToast("REVELATION: The AI isn't controlling the world. The AI IS the world.", "anomaly");
        } else if (ks === 6) {
            setKnowledgeState(7);
            pushToast("Deduction: Why don't I remember building VIRAL REALM?", "anomaly");
        } else if (ks >= 7 && gameState.evidence.discovered.length >= 7) {
            setKnowledgeState(10);
            pushToast("TRUTH RECONSTRUCTED: I entered from outside and got trapped!", "anomaly");
        }
    }

    async function triggerParallaxCycle() {
        if (!gameState || !gameState.realmId || !window.API.sendParallaxTick) return;
        try {
            const worldObs = {
                district: "District 4",
                active_npc_count: 8,
                delivery_pressure: gameState.player.activeCargo ? 0.7 : 0.2,
                knowledge_state: gameState.story.knowledgeState,
                corruption_level: gameState.story.corruptionLevel
            };
            const res = await window.API.sendParallaxTick(gameState.realmId, worldObs, gameState.story.knowledgeState);
            if (!res) return;

            // 1. Autonomous Random Event
            if (res.autonomous_event) {
                const ev = res.autonomous_event;
                if (ev.category === "social" || ev.type === "pulse_leak") {
                    if (!gameState.phone.customSocialPosts) gameState.phone.customSocialPosts = [];
                    gameState.phone.customSocialPosts.unshift({
                        handle: "@anon_district4",
                        time: "Just now",
                        text: ev.text
                    });
                    pushToast("PULSE TREND: " + ev.text, "info");
                } else if (ev.category === "anomaly") {
                    pushToast("ANOMALY EVENT: " + ev.text, "anomaly");
                    window.AUDIO && window.AUDIO.playGlitch && window.AUDIO.playGlitch();
                } else {
                    pushToast("WORLD EVENT: " + ev.text, "info");
                }
            }

            // 2. Autonomous Quest Modification on its own
            if (res.quest_modification && gameState.player.activeCargo) {
                const mod = res.quest_modification;
                const cargo = gameState.player.activeCargo;
                // Never mutate canonical Ghost Ping milestone (#SD-1409 at Apt 14B)
                if (!cargo.isGhostPing && (!cargo.id || !cargo.id.includes("SD-1409"))) {
                    let changed = false;
                    if (mod.dropId && mod.dropId !== cargo.dropId) {
                        cargo.dropId = mod.dropId;
                        cargo.dropLabel = mod.dropLabel || mod.dropId;
                        cargo.dropCoords = mod.dropCoords || cargo.dropCoords;
                        changed = true;
                    }
                    if (mod.basePay && mod.basePay !== cargo.basePay) {
                        cargo.basePay = mod.basePay;
                        changed = true;
                    }
                    if (mod.fragile !== undefined) {
                        cargo.fragile = mod.fragile;
                        changed = true;
                    }
                    if (changed) {
                        syncObjectiveAndTarget();
                        const modReason = mod.reason || "Autonomous route rebalancing by PARALLAX engine";
                        pushPhoneNotification("DISPATCH ROUTE MODIFIED", modReason);
                        pushToast("PARALLAX ROUTE UPDATE: " + modReason, "info");
                        window.AUDIO && window.AUDIO.playPing && window.AUDIO.playPing();
                    }
                }
            }

            // 3. Autonomous Quest caching
            if (res.autonomous_quest) {
                if (!gameState.parallaxQuests) gameState.parallaxQuests = [];
                // Keep pool bounded to 4
                if (!gameState.parallaxQuests.some(q => q.id === res.autonomous_quest.id)) {
                    gameState.parallaxQuests.push(res.autonomous_quest);
                    if (gameState.parallaxQuests.length > 4) gameState.parallaxQuests.shift();
                }
            }
        } catch (err) {
            console.debug("PARALLAX autonomous cycle skipped:", err);
        }
    }

    function update(dt) {
        if (!gameState) return;

        if (deliveryTimerActive && gameState.player.activeCargo) {
            gameState.player.activeCargo.timeLeft = Math.max(0, gameState.player.activeCargo.timeLeft - dt);
        }

        if (ghostPingPendingTimer > 0) {
            ghostPingPendingTimer -= dt;
            if (ghostPingPendingTimer <= 0) {
                ghostPingPendingTimer = -1;
                window.AUDIO.playGhostPing();
                assignNextDelivery(); // Assigns the IDENTICAL Ticket #SD-1409!
                const c = gameState.player.activeCargo;
                if (c) c.pickedUp = true; // Auto-loaded duplicate ticket right on his rack!
                syncObjectiveAndTarget();
                pushToast("NEW PING: Ticket #SD-1409 -> Block 7, Apt 14B (Wait... wasn't that just delivered?)", "anomaly");
                pushPhoneNotification("SwiftDrop Dispatch", "Duplicate Order #SD-1409 active: Hot Chicken Rolls -> Block 7, Apt 14B.");
            }
        }

        // Periodic autonomous PARALLAX cognition cycle (every 11 seconds)
        parallaxCycleTimer += dt;
        if (parallaxCycleTimer >= 11.0) {
            parallaxCycleTimer = 0;
            triggerParallaxCycle();
        }
    }

    return {
        init,
        pushToast,
        pushPhoneMessage,
        pushPhoneNotification,
        unlockEvidence,
        recordChoice,
        setKnowledgeState,
        assignNextDelivery,
        syncObjectiveAndTarget,
        getActiveTarget,
        getActiveTargetDistanceText,
        getQuestHudText,
        handleZoneInteraction,
        advanceDeductionFromNotes,
        update
    };
})();
