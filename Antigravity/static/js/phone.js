/**
 * In-world Smartphone OS ([Tab] / [M]).
 * Apps: Messages, Contacts, News, Pulse (Social Media), Map, Camera, Notes (Evidence Board), Notifications.
 * Initially reinforces grounded everyday life; later reveals contradictions,
 * developer archives, and external news leaks.
 */

window.PHONE = (function () {
    let isOpen = false;
    let activeApp = "home";

    function toggle(gameState) {
        const el = document.getElementById("phoneOverlay");
        if (!el) return;
        isOpen = !isOpen;
        el.style.display = isOpen ? "flex" : "none";
        if (isOpen) {
            document.exitPointerLock && document.exitPointerLock();
            gameState.phone.unread = 0;
            render(gameState);
        }
        return isOpen;
    }

    function openApp(appId, gameState) {
        activeApp = appId;
        if (!isOpen) {
            isOpen = true;
            document.getElementById("phoneOverlay").style.display = "flex";
            document.exitPointerLock && document.exitPointerLock();
        }
        gameState.phone.unread = 0;
        render(gameState);
    }

    function close() {
        isOpen = false;
        const el = document.getElementById("phoneOverlay");
        if (el) el.style.display = "none";
    }

    function getDynamicNews(gameState) {
        const ks = gameState.story.knowledgeState;
        const corr = gameState.story.corruptionLevel;
        const items = [
            { tag: "LOCAL", title: "City Council Weighs Dedicated Scooter Lanes Near Market Street", body: "Commuters cite rising SwiftDrop traffic along 4th Avenue during lunch rush." },
            { tag: "HOUSING", title: "Crestwood Heights HOA Tightens Courier Gate Threshold to 4.20★", body: "Security barrier systems now verify live SwiftDrop ratings prior to gate clearance." }
        ];
        if (corr >= 18 || ks >= 2) {
            items.unshift({
                tag: "TECH",
                title: "SwiftDrop Announces 'Autonomous Route & Compatibility Update v2.4'",
                body: "Company spokesperson insists no manual behavior profiling occurs outside standard logistics."
            });
        }
        if (ks >= 3) {
            items.unshift({
                tag: "INVESTIGATION",
                title: "Citizens Report Identical Conversations & Repeating Weather Across District 4",
                body: "Whistleblowers point toward Meridian Civic Systems and closed-door data brokers."
            });
        }
        if (corr >= 40 || ks >= 4) {
            items.unshift({
                tag: "ECONOMY",
                title: "City Zoning Board Adopts Internet Poll Trends as Immediate Municipal Bylaws",
                body: "Neighborhoods report inexplicable terrain & behavioral shifts matching trending stereotype threads."
            });
        }
        if (ks >= 7) {
            items.unshift({
                tag: "LEAK // CACHE",
                title: "[ARCHIVED 2025] VIRAL REALM Controversy: Real-World Copycats Trigger Senate Inquiry",
                body: "Before disappearing from public view, creator Adam V. claimed 'the simulation engine can govern itself.'"
            });
        }
        return items;
    }

    function getDynamicSocialPosts(gameState) {
        const ks = gameState.story.knowledgeState;
        const corr = gameState.story.corruptionLevel;
        const posts = [...(gameState.phone.customSocialPosts || [])];

        if (corr >= 45) {
            posts.push(
                { handle: "@ledger_arbitrage", time: "1m", text: "Just sold a 3-second delivery future for $900. Why doesn't everyone optimize every breath??" },
                { handle: "@26th_hour_dad", time: "3m", text: "If you aren't practicing calculus at 25:30 you are falling behind. #AcademicOverdrive" },
                { handle: "@redbutton_fan", time: "4m", text: "Found another unmarked red button in Gusher Strip. Pressed it. Three streetlamps exploded. Freedom baby!!" }
            );
        }
        if (corr >= 20 || ks >= 2) {
            posts.push(
                { handle: "@user_88412", time: "9m", text: "Man traffic on 4th is wild today, almost dropped my hot chicken roll." },
                { handle: "@user_31094", time: "9m", text: "Man traffic on 4th is wild today, almost dropped my hot chicken roll." },
                { handle: "@user_90211", time: "9m", text: "Man traffic on 4th is wild today, almost dropped my hot chicken roll." }
            );
        }
        posts.push(
            { handle: "@maya_k", time: "22m", text: "Whoever ordered cheesecake jars in rush hour traffic, tip your courier properly." },
            { handle: "@swift_rider_09", time: "41m", text: "Beat-up scooters still carrying this entire city on their backs." }
        );
        return posts;
    }

    function takeCameraSnapshot(gameState) {
        window.AUDIO.playShutter();
        const pos = window.PLAYER.getPosition();
        const corr = gameState.story.corruptionLevel;
        const ks = gameState.story.knowledgeState;

        let subject = "Ordinary Street Corner";
        let unlocked = null;

        // Detect nearby anomalies or world clues
        if (corr >= 25 && Math.hypot(pos.x - 14, pos.z - 62) < 28) {
            subject = "HTML UI Bleed on Civic Billboard (<div class='city-facade'>)";
            unlocked = "ev_tpose_photo";
        } else if (corr >= 25 && Math.hypot(pos.x - 40, pos.z - 39) < 25) {
            subject = "Duplicate Elena Vance Instance at Block 7";
            unlocked = "ev_tpose_photo";
        } else if (corr >= 18) {
            subject = "Unrendered Grey Default Cube & Z-Fighting Facade";
            unlocked = "ev_tpose_photo";
        } else if (Math.hypot(pos.x - 38, pos.z - 36) < 16 && gameState.story.ghostPingTriggered) {
            subject = "Apartment 14B Stoop — Identical Ticket Residue";
            unlocked = "ev_ghost_ping";
        }

        const entry = {
            id: "photo_" + (gameState.evidence.photos.length + 1),
            subject,
            coords: `${pos.x.toFixed(0)}, ${pos.z.toFixed(0)}`,
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        };
        gameState.evidence.photos.unshift(entry);
        gameState.stats.investigation += 1;

        if (unlocked) {
            window.NARRATIVE.unlockEvidence(unlocked);
        }
        window.NARRATIVE.pushToast(`Captured: ${subject}`, unlocked ? "anomaly" : "info");
        window.API.saveGameState(gameState);
        if (isOpen) render(gameState);
    }

    function render(gameState) {
        const screen = document.getElementById("phoneScreen");
        const headerTitle = document.getElementById("phoneAppTitle");
        if (!screen || !headerTitle) return;

        // Status bar
        document.getElementById("phoneClock").textContent =
            gameState.story.corruptionLevel >= 55 && gameState.player.archetype === "calculator"
                ? "25:42"
                : "16:" + String(10 + (gameState.story.deliveriesCompleted * 7) % 49).padStart(2, "0");

        const ks = gameState.story.knowledgeState;
        const signalEl = document.getElementById("phoneSignal");
        if (signalEl) {
            signalEl.textContent = ks >= 5 ? "VIRAL_BUS" : ks >= 3 ? "5G?" : "5G";
        }

        if (activeApp === "home") {
            headerTitle.textContent = "SWIFTDROP MOBILE OS";
            const evCount = gameState.evidence.discovered.length;
            screen.innerHTML = `
                <div class="phoneGrid">
                    <button class="appTile" data-app="messages"><span>💬</span><small>Messages (${gameState.phone.messages.length})</small></button>
                    <button class="appTile" data-app="contacts"><span>👥</span><small>Contacts</small></button>
                    <button class="appTile" data-app="news"><span>📰</span><small>News</small></button>
                    <button class="appTile" data-app="social"><span>📡</span><small>Pulse</small></button>
                    <button class="appTile" data-app="map"><span>🗺️</span><small>Map</small></button>
                    <button class="appTile" data-app="camera"><span>📷</span><small>Camera</small></button>
                    <button class="appTile" data-app="notes"><span>📓</span><small>Notes (${evCount})</small></button>
                    <button class="appTile" data-app="alerts"><span>🔔</span><small>Alerts</small></button>
                </div>
                <div class="phoneQuickStatus">
                    <div><b>Driver Rating:</b> ★ ${(gameState.player.ratingSum / Math.max(1, gameState.player.ratingCount)).toFixed(2)}</div>
                    <div><b>Cash:</b> $${gameState.player.money} | <b>Rent Due:</b> ${gameState.player.rentPaid ? "PAID" : "$" + gameState.player.rentDue}</div>
                    <div><b>Active Cargo:</b> ${gameState.player.activeCargo ? gameState.player.activeCargo.name + " (" + gameState.player.activeCargo.condition + "%)" : "None"}</div>
                </div>
            `;
            screen.querySelectorAll(".appTile").forEach((btn) => {
                btn.onclick = () => openApp(btn.dataset.app, gameState);
            });
            return;
        }

        const titles = {
            messages: "MESSAGES",
            contacts: "CONTACTS",
            news: "CITY WIRE NEWS",
            social: "PULSE SOCIAL",
            map: "DISTRICT MAP",
            camera: "CAMERA // SNAPSHOTS",
            notes: "NOTES & EVIDENCE",
            alerts: "SYSTEM ALERTS"
        };
        headerTitle.textContent = titles[activeApp] || "PHONE";

        if (activeApp === "messages") {
            let html = `<div class="phoneList">`;
            gameState.phone.messages.forEach((m) => {
                m.read = true;
                html += `
                    <div class="phoneCard">
                        <div class="pcHead"><b>${m.from}</b><span>${m.time}</span></div>
                        <div class="pcRole">${m.role}</div>
                        <div class="pcBody">${m.text}</div>
                        ${m.actionId ? `<button class="phoneMiniBtn" data-msg-action="${m.actionId}">${m.actionLabel}</button>` : ""}
                    </div>
                `;
            });
            html += `</div>`;
            screen.innerHTML = html;
            screen.querySelectorAll("[data-msg-action]").forEach((btn) => {
                btn.onclick = () => {
                    handlePhoneMessageAction(btn.dataset.msgAction, gameState);
                    render(gameState);
                };
            });
        } else if (activeApp === "contacts") {
            const rel = gameState.relationships;
            const contacts = [
                { name: "Mara (SwiftDrop Dispatch)", trust: rel.mara, status: "Shift Supervisor" },
                { name: "Maya K.", trust: rel.maya, status: gameState.loopCount > 0 ? "Wait... did we talk about Apt 14B before?" : "Friend • Oakwood" },
                { name: "Elena Vance", trust: rel.elena, status: "Block 7, Apt 14B" },
                { name: "Kaelen", trust: rel.kaelen, status: ks >= 3 ? "Encrypted Alley Contact" : "Unlisted" },
                { name: "Vance (Street Buyer)", trust: rel.vance, status: "Side Hustle" },
                { name: "Mr. Hale", trust: rel.mr_hale, status: "Crestwood Heights" }
            ];
            screen.innerHTML = `<div class="phoneList">${contacts.map((c) => `
                <div class="phoneCard">
                    <div class="pcHead"><b>${c.name}</b><span>Rapport: ${c.trust}</span></div>
                    <div class="pcRole">${c.status}</div>
                </div>
            `).join("")}</div>`;
        } else if (activeApp === "news") {
            const news = getDynamicNews(gameState);
            screen.innerHTML = `<div class="phoneList">${news.map((n) => `
                <div class="phoneCard">
                    <div class="pcRole">[${n.tag}]</div>
                    <div class="pcHead"><b>${n.title}</b></div>
                    <div class="pcBody">${n.body}</div>
                </div>
            `).join("")}</div>`;
        } else if (activeApp === "social") {
            const posts = getDynamicSocialPosts(gameState);
            const canPostTruth = ks >= 5;
            const canHijack = ks >= 4 && gameState.player.profileActivated;
            let controls = "";
            if (canPostTruth || canHijack) {
                controls = `<div class="phoneActionBar">
                    ${canPostTruth ? `<button class="phoneMiniBtn" id="postTruthBtn">Broadcast Evidence Clip</button>` : ""}
                    ${canHijack ? `<button class="phoneMiniBtn warn" id="postViralBtn">Inject Viral Trend</button>` : ""}
                </div>`;
            }
            screen.innerHTML = controls + `<div class="phoneList">${posts.map((p) => `
                <div class="phoneCard">
                    <div class="pcHead"><b>${p.handle}</b><span>${p.time}</span></div>
                    <div class="pcBody">${p.text}</div>
                </div>
            `).join("")}</div>`;

            const tBtn = document.getElementById("postTruthBtn");
            if (tBtn) {
                tBtn.onclick = () => {
                    gameState.phone.customSocialPosts.unshift({
                        handle: "@adam_courier",
                        time: "now",
                        text: "Look at Block 7 and the Civic Plaza billboard. The same dialogues are looping. Something isn't real."
                    });
                    gameState.stats.truth += 2;
                    gameState.stats.collectiveBehavior += 2;
                    window.NARRATIVE.pushToast("Broadcasted anomaly evidence on Pulse.", "anomaly");
                    render(gameState);
                };
            }
            const vBtn = document.getElementById("postViralBtn");
            if (vBtn) {
                vBtn.onclick = () => {
                    gameState.phone.customSocialPosts.unshift({
                        handle: "@adam_courier",
                        time: "now",
                        text: "TRENDING OVERRIDE: Every delivery in District 4 pays triple today! #ViralAlgorithm"
                    });
                    gameState.stats.influence += 3;
                    gameState.stats.manipulation += 3;
                    gameState.story.corruptionLevel = Math.min(100, gameState.story.corruptionLevel + 8);
                    window.NARRATIVE.pushToast("Injected viral meme spike into the AI feedback loop!", "anomaly");
                    render(gameState);
                };
            }
        } else if (activeApp === "map") {
            const px = gameState.player.position.x.toFixed(0);
            const pz = gameState.player.position.z.toFixed(0);
            const sx = gameState.scooter.x.toFixed(0);
            const sz = gameState.scooter.z.toFixed(0);
            screen.innerHTML = `
                <div class="phoneCard">
                    <div class="pcHead"><b>GPS TELEMETRY</b><span>(${px}, ${pz})</span></div>
                    <div class="pcBody">Scooter Parked: (${sx}, ${sz})</div>
                    <div class="pcBody" style="margin-top:6px;">
                        • SwiftDrop HQ: (0, -14)<br>
                        • Saffron Flame: (32, -24)<br>
                        • Velvet Crumb Cafe: (-34, -22)<br>
                        • Block 7 (Apt 14B): (38, 36)<br>
                        • Alleyway (Kaelen): (-33, -50)<br>
                        • Crestwood Gate: (78, 34)<br>
                        • Relay Substation: (-86, -40)<br>
                        • Civic Plaza: (0, 85)
                    </div>
                </div>
            `;
        } else if (activeApp === "camera") {
            screen.innerHTML = `
                <div class="phoneActionBar">
                    <button class="phoneMiniBtn" id="snapNowBtn">📸 CAPTURE CURRENT VIEW</button>
                </div>
                <div class="phoneList">
                    ${gameState.evidence.photos.length === 0
                        ? `<div class="phoneCard"><div class="pcBody">No snapshots saved. Press [C] in the world or capture anomalies here.</div></div>`
                        : gameState.evidence.photos.map((ph) => `
                            <div class="phoneCard">
                                <div class="pcHead"><b>${ph.subject}</b><span>${ph.time}</span></div>
                                <div class="pcRole">Location (${ph.coords})</div>
                            </div>
                        `).join("")}
                </div>
            `;
            document.getElementById("snapNowBtn").onclick = () => takeCameraSnapshot(gameState);
        } else if (activeApp === "notes") {
            renderNotesAndEvidence(screen, gameState);
        } else if (activeApp === "alerts") {
            screen.innerHTML = `<div class="phoneList">${gameState.phone.notifications.map((n) => `
                <div class="phoneCard">
                    <div class="pcHead"><b>${n.title}</b><span>${n.time}</span></div>
                    <div class="pcBody">${n.body}</div>
                </div>
            `).join("")}</div>`;
        }
    }

    function renderNotesAndEvidence(screen, gameState) {
        const ksInfo = window.CANON.KNOWLEDGE_STATES[gameState.story.knowledgeState];
        const discovered = gameState.evidence.discovered.map((id) => window.CANON.EVIDENCE_CATALOG[id]).filter(Boolean);

        let deductionButton = "";
        const ks = gameState.story.knowledgeState;
        if (ks === 2 && discovered.some((e) => e.id === "ev_ghost_ping")) {
            deductionButton = `<button class="phoneMiniBtn" id="deduceBtn">Link Ghost Ping + Pulse Echoes</button>`;
        } else if (ks === 3 && discovered.some((e) => e.id === "ev_meridian_memo")) {
            deductionButton = `<button class="phoneMiniBtn" id="deduceBtn">Trace Meridian Directive to Substation</button>`;
        } else if (ks === 4 && discovered.some((e) => e.id === "ev_classifier_weights")) {
            deductionButton = `<button class="phoneMiniBtn" id="deduceBtn">Cross-Reference Classifier + City Physics</button>`;
        } else if (ks === 6 && discovered.some((e) => e.id === "ev_dev_commit")) {
            deductionButton = `<button class="phoneMiniBtn" id="deduceBtn">Compare Creator Signature vs Own Memory</button>`;
        } else if (ks >= 7 && ks < 10 && discovered.length >= 7) {
            deductionButton = `<button class="phoneMiniBtn" id="deduceBtn">Reconcile Entry & Outside World Records</button>`;
        }

        const canonParamsHtml = (ks >= 4 && window.CANON && window.CANON.CANONICAL_PARAMETERS) ? `
            <div class="phoneCard" style="border-left: 3px solid #5ce1e6; margin-top: 10px;">
                <div class="pcRole" style="color: #5ce1e6;">ENGINE GUARDRAIL // 15 CANONICAL PARAMETERS</div>
                <div class="pcBody" style="font-size: 11px; line-height: 1.4; max-height: 160px; overflow-y: auto;">
                    ${window.CANON.CANONICAL_PARAMETERS.map(p => `<b>${p.num}. ${p.name}</b>: ${p.desc}`).join("<br>")}
                </div>
            </div>
        ` : "";

        screen.innerHTML = `
            <div class="phoneCard">
                <div class="pcRole">${ksInfo.title}</div>
                <div class="pcBody">${ksInfo.summary}</div>
                ${deductionButton ? `<div style="margin-top:8px;">${deductionButton}</div>` : ""}
            </div>
            <div class="phoneList">
                ${discovered.length === 0
                    ? `<div class="phoneCard"><div class="pcBody">Shift Notes: Pay $400 rent by Friday. Maintain ≥ 4.20★ for Crestwood runs.</div></div>`
                    : discovered.map((ev) => `
                        <div class="phoneCard">
                            <div class="pcRole">${ev.category.toUpperCase()}</div>
                            <div class="pcHead"><b>${ev.title}</b></div>
                            <div class="pcBody">${ev.desc}</div>
                        </div>
                    `).join("")}
                ${canonParamsHtml}
            </div>
        `;

        const dBtn = document.getElementById("deduceBtn");
        if (dBtn) {
            dBtn.onclick = () => {
                window.NARRATIVE.advanceDeductionFromNotes();
                render(gameState);
            };
        }
    }

    function handlePhoneMessageAction(actionId, gameState) {
        if (actionId === "pay_rent") {
            if (gameState.player.money >= gameState.player.rentDue && !gameState.player.rentPaid) {
                gameState.player.money -= gameState.player.rentDue;
                gameState.player.rentPaid = true;
                gameState.stats.conformity += 2;
                window.NARRATIVE.pushToast("Rent paid ($400)!", "info");
            } else {
                window.NARRATIVE.pushToast("Need $400 to settle Oakwood rent.", "warn");
            }
        } else if (actionId === "study_drill") {
            window.PROFILES.grantAcademicOverdrive(gameState);
            const msg = gameState.phone.messages.find((m) => m.actionId === "study_drill");
            if (msg) msg.actionId = null;
        } else if (actionId === "scam_click") {
            if (gameState.player.money >= 50) {
                gameState.player.money -= 50;
                gameState.story.worldStates.scamBaitClicked += 1;
                gameState.stats.manipulation += 1;
                window.NARRATIVE.pushToast("SCAM BAIT! Lost $50 to fake chit fund.", "warn");
            }
        } else if (actionId === "confide_maya") {
            gameState.relationships.maya += 2;
            gameState.stats.empathy += 2;
            gameState.stats.collectiveBehavior += 1;
            const msg = gameState.phone.messages.find((m) => m.actionId === "confide_maya");
            if (msg) msg.actionId = null;
            window.NARRATIVE.pushPhoneMessage(
                "Maya",
                "Friend",
                "Wait... you saw Elena loop twice? Meet me mentally on this—save photos of anything glitched. Don't trust SwiftDrop's update."
            );
        }
        window.API.saveGameState(gameState);
    }

    return {
        toggle,
        openApp,
        close,
        render,
        takeCameraSnapshot,
        isOpen: () => isOpen
    };
})();
