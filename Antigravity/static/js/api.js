/**
 * Server API and state management layer for ADAM'S DELIVERY.
 * Synchronizes Realm ID, active saves, THE LOOP New Game+ memory,
 * and server-enforced irreversible termination for THE NULL.
 */

window.API = (function () {
    const LOCAL_REALM_KEY = "ADAMS_DELIVERY_REALM_ID";
    const LOCAL_STATE_KEY = "ADAMS_DELIVERY_STATE_V3";
    const LOCAL_NULL_LOCKS_KEY = "ADAMS_DELIVERY_NULL_LOCKS";
    const LOCAL_ENDINGS_ARCHIVE_KEY = "ADAMS_DELIVERY_ENDINGS_ARCHIVE";
    const LOCAL_LOOP_KEY_PREFIX = "ADAMS_DELIVERY_LOOP_";
    let isOfflineMode = (window.location.protocol === "file:");

    function createDefaultStats() {
        const stats = {};
        window.CANON.HIDDEN_STAT_KEYS.forEach((key) => {
            stats[key] = 0;
        });
        return stats;
    }

    function createFreshState(realmData) {
        const loopMemory = realmData ? realmData.loop_memory : null;
        const loopCount = realmData ? realmData.loop_count || 0 : 0;

        return {
            realmId: realmData ? realmData.realm_id : null,
            loopCount: loopCount,
            loopMemory: loopMemory,
            player: {
                archetype: null,
                profileActivated: false,
                money: 45,
                rentDue: 400,
                rentPaid: false,
                deliveries: 0,
                ratingSum: 25,
                ratingCount: 5, // Starts at 5.00★
                onScooter: false,
                stamina: 100,
                activeCargo: null, // { id, name, pickupId, dropId, dropLabel, fragile, spicy, condition, basePay, timeLeft, isGhostPing }
                position: { x: 0, y: 0, z: -8 }
            },
            scooter: {
                x: 5,
                z: -12,
                yaw: 0,
                speed: 0,
                headlight: true,
                durability: 100
            },
            story: {
                act: 1,
                knowledgeState: 1,
                objective: window.CANON.OBJECTIVE_TRANSITIONS.ORDINARY,
                phase: "onboarding_done", // dispatch_intro -> act1_deliveries -> ghost_ping_1 -> ghost_ping_2 -> firmware_update -> conspiracy -> ai_suspect -> sim_discovered -> creator_discovered -> memory_questioned -> entry_discovered -> outside_discovered -> truth_ready -> climax
                deliveriesCompleted: 0,
                ghostPingTriggered: false,
                ghostPingCompleted: false,
                systemUpdateApplied: false,
                corruptionLevel: 0, // 0..100
                choices: {},
                unlockedZones: {
                    crestwood: true // Dynamically gated when rating < 4.20
                },
                missionOutcomes: {},
                worldStates: {
                    alleyBuyerMet: false,
                    substationUnlocked: false,
                    devTerminalUnlocked: false,
                    nexusUnlocked: false,
                    broadcastAttempted: false,
                    redButtonsPressed: 0,
                    scamBaitClicked: 0,
                    spiceBombsUsed: 0,
                    vodkaSurgesUsed: 0,
                    studyInterruptionsCleared: 0
                }
            },
            stats: createDefaultStats(),
            evidence: {
                discovered: [], // Array of evidence IDs
                photos: [],     // Snapshot descriptions/IDs taken via Camera app
                connectedPairs: [] // Evidence deductions linked in Notes
            },
            relationships: {
                mara: 0,   // SwiftDrop Dispatcher
                elena: 0,  // Apartment 14B customer
                maya: 1,   // Close friend via Messages
                kaelen: 0, // Alleyway whistleblower
                vance: 0,  // Shady street buyer
                mr_hale: 0 // Crestwood Heights resident
            },
            npcFlags: {},
            phone: {
                unread: 2,
                messages: [
                    {
                        id: "msg_landlord_1",
                        from: "Landlord (Mr. Vance-H)",
                        role: "Oakwood Rentals",
                        time: "07:45",
                        text: "Morning Adam. Rent ($400) clears Friday. Keep those SwiftDrop shifts moving.",
                        read: false
                    },
                    {
                        id: "msg_maya_1",
                        from: "Maya",
                        role: "Friend",
                        time: "08:02",
                        text: "You look half-asleep on your scooter already. Drink water between runs today!",
                        read: false
                    }
                ],
                notifications: [
                    {
                        id: "notif_welcome",
                        title: "SwiftDrop Driver App",
                        body: "Shift initialized. Head to SwiftDrop HQ dispatch desk to clock in.",
                        time: "08:05"
                    }
                ],
                newsOffset: 0,
                socialOffset: 0,
                customSocialPosts: []
            }
        };
    }

    async function requestJson(url, options = {}, timeoutMs = 2500) {
        if (isOfflineMode) {
            throw new Error("Offline standalone mode active.");
        }
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const resp = await fetch(url, {
                headers: { "Content-Type": "application/json", ...(options.headers || {}) },
                signal: controller.signal,
                ...options
            });
            clearTimeout(tid);
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) {
                const err = new Error(data.detail || `HTTP ${resp.status}`);
                err.status = resp.status;
                err.payload = data;
                throw err;
            }
            return data;
        } catch (err) {
            clearTimeout(tid);
            throw err;
        }
    }

    async function bootstrapRealm() {
        const storedId = localStorage.getItem(LOCAL_REALM_KEY);
        if (!isOfflineMode) {
            try {
                const query = storedId ? `?realm_id=${encodeURIComponent(storedId)}` : "";
                const data = await requestJson(`/api/realm/bootstrap${query}`, {}, 1200);
                localStorage.setItem(LOCAL_REALM_KEY, data.realm_id);
                return data;
            } catch (err) {
                if (err && err.status === 410) throw err;
                console.info("Python server not active: running in Butter-Smooth Pure HTML Mode (zero command prompt).");
                isOfflineMode = true;
            }
        }

        // ── Pure HTML Standalone Mode (Runs without server or command prompt!) ──
        let realmId = storedId;
        if (!realmId) {
            realmId = "VR-LOCAL-" + Math.random().toString(36).substring(2, 10).toUpperCase();
            localStorage.setItem(LOCAL_REALM_KEY, realmId);
        }

        let nullLocks = [];
        try { nullLocks = JSON.parse(localStorage.getItem(LOCAL_NULL_LOCKS_KEY) || "[]"); } catch (e) { nullLocks = []; }
        const nullRecord = nullLocks.find(r => r.realm_id === realmId);
        if (nullRecord) {
            return {
                realm_id: realmId,
                status: "null_terminated",
                active_state: null,
                loop_count: 0,
                loop_memory: null,
                terminated_at: nullRecord.timestamp || new Date().toISOString(),
                null_reason: nullRecord.reason || "Terminated Simulation",
                null_summary: nullRecord.summary || {},
                terminated_realms: nullLocks,
                is_offline: true
            };
        }

        let loopData = { count: 0, memory: null };
        try {
            const rawLoop = localStorage.getItem(LOCAL_LOOP_KEY_PREFIX + realmId);
            if (rawLoop) loopData = JSON.parse(rawLoop);
        } catch (e) {}

        let activeState = null;
        try {
            const rawState = localStorage.getItem(LOCAL_STATE_KEY);
            if (rawState) activeState = JSON.parse(rawState);
        } catch (e) {}

        return {
            realm_id: realmId,
            status: "active",
            active_state: activeState,
            loop_count: loopData.count || 0,
            loop_memory: loopData.memory || null,
            terminated_realms: nullLocks,
            is_offline: true
        };
    }

    async function provisionNewRealm() {
        if (!isOfflineMode) {
            try {
                const data = await requestJson("/api/realm/provision-new", { method: "POST" });
                localStorage.setItem(LOCAL_REALM_KEY, data.realm_id);
                localStorage.removeItem(LOCAL_STATE_KEY);
                return data;
            } catch (err) {
                isOfflineMode = true;
            }
        }

        const newId = "VR-LOCAL-" + Math.random().toString(36).substring(2, 10).toUpperCase();
        localStorage.setItem(LOCAL_REALM_KEY, newId);
        localStorage.removeItem(LOCAL_STATE_KEY);

        let nullLocks = [];
        try { nullLocks = JSON.parse(localStorage.getItem(LOCAL_NULL_LOCKS_KEY) || "[]"); } catch (e) { nullLocks = []; }
        return {
            realm_id: newId,
            status: "active",
            terminated_realms: nullLocks,
            is_offline: true
        };
    }

    async function saveGameState(state) {
        if (!state || !state.realmId) return null;
        localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(state));
        if (!isOfflineMode) {
            try {
                return await requestJson("/api/realm/save", {
                    method: "POST",
                    body: JSON.stringify({ realm_id: state.realmId, state })
                });
            } catch (err) {
                if (err && err.status === 410) throw err;
                return { status: "saved_local", active_state: state };
            }
        }
        return { status: "saved_local", active_state: state };
    }

    async function resetActiveSave(realmId) {
        localStorage.removeItem(LOCAL_STATE_KEY);
        if (!isOfflineMode && realmId) {
            try {
                return await requestJson("/api/realm/reset", {
                    method: "POST",
                    body: JSON.stringify({ realm_id: realmId })
                });
            } catch (err) {
                if (err && err.status === 410) throw err;
            }
        }
        return { status: "reset", active_state: null };
    }

    async function terminateNull(realmId, reason, summary) {
        localStorage.removeItem(LOCAL_STATE_KEY);
        let nullLocks = [];
        try { nullLocks = JSON.parse(localStorage.getItem(LOCAL_NULL_LOCKS_KEY) || "[]"); } catch (e) { nullLocks = []; }
        if (!nullLocks.some(r => r.realm_id === realmId)) {
            nullLocks.unshift({ realm_id: realmId, reason, summary, timestamp: new Date().toISOString() });
            localStorage.setItem(LOCAL_NULL_LOCKS_KEY, JSON.stringify(nullLocks));
        }
        if (!isOfflineMode) {
            try {
                return await requestJson("/api/realm/null", {
                    method: "POST",
                    body: JSON.stringify({ realm_id: realmId, reason, summary })
                });
            } catch (err) {
                if (err && err.status === 410) throw err;
            }
        }
        return { status: "null_terminated", realm_id: realmId };
    }

    async function triggerLoop(state, previousEnding, summary) {
        const npcMemories = {
            maraLastTone: state.relationships.mara,
            elenaGhostWitnessed: state.story.ghostPingCompleted,
            kaelenTrust: state.relationships.kaelen,
            vanceBribeTaken: !!state.story.choices.alley_bribe_taken,
            mayaConfided: state.relationships.maya >= 3,
            pastArchetype: state.player.archetype,
            pastKnowledgeState: state.story.knowledgeState
        };
        localStorage.removeItem(LOCAL_STATE_KEY);

        let curLoopCount = 0;
        try {
            const raw = localStorage.getItem(LOCAL_LOOP_KEY_PREFIX + state.realmId);
            if (raw) curLoopCount = JSON.parse(raw).count || 0;
        } catch (e) {}
        const nextLoopCount = curLoopCount + 1;
        const loopPayload = {
            count: nextLoopCount,
            memory: {
                previous_ending: previousEnding,
                choices: state.story.choices,
                stats: state.stats,
                relationships: state.relationships,
                mission_outcomes: state.story.missionOutcomes,
                world_states: state.story.worldStates,
                npc_memories: npcMemories,
                summary
            }
        };
        localStorage.setItem(LOCAL_LOOP_KEY_PREFIX + state.realmId, JSON.stringify(loopPayload));

        if (!isOfflineMode) {
            try {
                return await requestJson("/api/realm/loop", {
                    method: "POST",
                    body: JSON.stringify({
                        realm_id: state.realmId,
                        previous_ending: previousEnding,
                        choices: state.story.choices,
                        stats: state.stats,
                        relationships: state.relationships,
                        mission_outcomes: state.story.missionOutcomes,
                        world_states: state.story.worldStates,
                        npc_memories: npcMemories,
                        summary
                    })
                });
            } catch (err) {
                if (err && err.status === 410) throw err;
            }
        }
        return {
            realm_id: state.realmId,
            loop_count: nextLoopCount,
            loop_memory: loopPayload.memory
        };
    }

    async function recordEnding(realmId, endingId, endingName, summary, markStatus = null) {
        let archive = [];
        try { archive = JSON.parse(localStorage.getItem(LOCAL_ENDINGS_ARCHIVE_KEY) || "[]"); } catch (e) { archive = []; }
        const existing = archive.find(e => e.ending_id === endingId);
        if (existing) {
            existing.times_reached = (existing.times_reached || 1) + 1;
            existing.last_reached_at = new Date().toISOString();
        } else {
            archive.push({
                ending_id: endingId,
                ending_name: endingName,
                first_realm_id: realmId,
                times_reached: 1,
                last_reached_at: new Date().toISOString()
            });
        }
        localStorage.setItem(LOCAL_ENDINGS_ARCHIVE_KEY, JSON.stringify(archive));

        if (!isOfflineMode) {
            try {
                return await requestJson("/api/realm/ending", {
                    method: "POST",
                    body: JSON.stringify({
                        realm_id: realmId,
                        ending_id: endingId,
                        ending_name: endingName,
                        summary,
                        mark_status: markStatus
                    })
                });
            } catch (err) {
                if (err && err.status === 410) throw err;
            }
        }
        return { status: "recorded" };
    }

    async function getEndingsArchive() {
        if (!isOfflineMode) {
            try {
                return await requestJson("/api/endings");
            } catch (err) {}
        }
        let archive = [];
        try { archive = JSON.parse(localStorage.getItem(LOCAL_ENDINGS_ARCHIVE_KEY) || "[]"); } catch (e) { archive = []; }
        let nullLocks = [];
        try { nullLocks = JSON.parse(localStorage.getItem(LOCAL_NULL_LOCKS_KEY) || "[]"); } catch (e) { nullLocks = []; }
        return {
            archive: archive,
            terminated_realms: nullLocks
        };
    }

    async function sendParallaxStep(realmId, action = null, outcome = null, externalWorldObs = null, knowledgeState = 1) {
        if (!isOfflineMode) {
            try {
                return await requestJson("/api/parallax/step", {
                    method: "POST",
                    body: JSON.stringify({
                        realm_id: realmId,
                        action,
                        outcome,
                        external_world_observation: externalWorldObs,
                        knowledge_state: knowledgeState
                    })
                });
            } catch (err) {
                if (err && err.status === 410) throw err;
            }
        }
        return { step: 1, world_intents: [], active_quests: [], dynamic_events: [] };
    }

    async function sendParallaxTick(realmId, externalWorldObs = null, knowledgeState = 1) {
        if (!isOfflineMode) {
            try {
                return await requestJson("/api/parallax/tick", {
                    method: "POST",
                    body: JSON.stringify({
                        realm_id: realmId,
                        external_world_observation: externalWorldObs,
                        knowledge_state: knowledgeState
                    })
                });
            } catch (err) {
                if (err && err.status === 410) throw err;
            }
        }
        return { step: 1, world_intents: [] };
    }

    async function fetchParallaxQuests(realmId) {
        if (!isOfflineMode) {
            try {
                return await requestJson(`/api/parallax/quests?realm_id=${encodeURIComponent(realmId)}`);
            } catch (err) {}
        }
        return { active_quests: [], dynamic_events: [] };
    }

    async function generateParallaxQuest(realmId, knowledgeState = 1) {
        if (!isOfflineMode) {
            try {
                return await requestJson("/api/parallax/quest/generate", {
                    method: "POST",
                    body: JSON.stringify({ realm_id: realmId, knowledge_state: knowledgeState })
                });
            } catch (err) {}
        }
        return null;
    }

    async function modifyParallaxQuest(realmId, questId, modifications = null, reason = "Autonomous PARALLAX route rebalancing") {
        if (!isOfflineMode) {
            try {
                return await requestJson("/api/parallax/quest/modify", {
                    method: "POST",
                    body: JSON.stringify({
                        realm_id: realmId,
                        quest_id: questId,
                        modifications,
                        reason
                    })
                });
            } catch (err) {}
        }
        return null;
    }

    async function generateParallaxEvent(realmId, knowledgeState = 1) {
        if (!isOfflineMode) {
            try {
                return await requestJson("/api/parallax/event/generate", {
                    method: "POST",
                    body: JSON.stringify({ realm_id: realmId, knowledge_state: knowledgeState })
                });
            } catch (err) {}
        }
        return null;
    }

    async function acknowledgeParallaxIntent(realmId, intentId, result = {}) {
        if (!isOfflineMode) {
            try {
                return await requestJson("/api/parallax/acknowledge", {
                    method: "POST",
                    body: JSON.stringify({ realm_id: realmId, intent_id: intentId, result })
                });
            } catch (err) {}
        }
        return { acknowledged: false };
    }

    async function getParallaxTelemetry(realmId) {
        if (!isOfflineMode) {
            try {
                return await requestJson(`/api/parallax/telemetry?realm_id=${encodeURIComponent(realmId)}`);
            } catch (err) {}
        }
        return null;
    }

    return {
        LOCAL_REALM_KEY,
        LOCAL_STATE_KEY,
        createDefaultStats,
        createFreshState,
        bootstrapRealm,
        provisionNewRealm,
        saveGameState,
        resetActiveSave,
        terminateNull,
        triggerLoop,
        recordEnding,
        getEndingsArchive,
        sendParallaxStep,
        sendParallaxTick,
        fetchParallaxQuests,
        generateParallaxQuest,
        modifyParallaxQuest,
        generateParallaxEvent,
        acknowledgeParallaxIntent,
        getParallaxTelemetry
    };
})();
