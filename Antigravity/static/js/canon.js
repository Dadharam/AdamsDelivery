/**
 * Canonical definitions for ADAM'S DELIVERY (public) / SWIFTDROP (in-world) / VIRAL REALM (hidden).
 * Preserves the exact locked canon: 6 corrupted archetypes & realms, 17 hidden stats,
 * 10 knowledge states, 3 objective transitions, and 15 canonical endings.
 */

window.CANON = (function () {
    const PROFILES = {
        calculator: {
            id: "calculator",
            codeName: "THE CALCULATOR",
            corporateRole: "Route Efficiency & Analytical Dispatch",
            corporateSummary: "Recommended for operatives who prioritize probability, timing precision, and multi-stop logic.",
            perksLabel: "Route Analytics • Lock Sequence Estimation • Dispatch Efficiency",
            realmId: "ASIAN_REALM",
            realmLabel: "Asian Realm",
            powers: [
                { id: "mathematical_genius", name: "MATHEMATICAL GENIUS", desc: "Highlights optimal paths, auto-solves numeric locks, and spots data contradictions faster." },
                { id: "martial_master", name: "MARTIAL MASTER", desc: "Heightened reaction timing, precision dash, and rapid hazard evasion." }
            ],
            weakness: {
                id: "the_26th_hour",
                name: "THE 26TH HOUR",
                desc: "Overbearing academic-pressure calls interrupt active work, demanding extra drills that trigger Academic Overdrive."
            },
            accent: "#5ce1e6"
        },
        spice: {
            id: "spice",
            codeName: "SPICE BOMB",
            corporateRole: "High-Heat Culinary Courier",
            corporateSummary: "Recommended for adaptable couriers thriving under chaotic street conditions and specialty hot-food runs.",
            perksLabel: "Thermal Carry Boost • Street Improvisation • Heat Endurance",
            realmId: "INDIAN_REALM",
            realmLabel: "Indian Realm",
            powers: [
                { id: "spice_bomb", name: "SPICE BOMB", desc: "Extremely spicy cargo converts into an area-of-effect spice cloud that stuns and debuffs nearby threats." }
            ],
            weakness: {
                id: "scam_bait",
                name: "SCAM BAIT",
                desc: "Absurdly high-return get-rich-quick offers become unusually tempting; greater fake ROI pulls harder."
            },
            accent: "#ff7a33"
        },
        athletic: {
            id: "athletic",
            codeName: "ATHLETIC HEIST",
            corporateRole: "Rapid Urban Traversal Specialist",
            corporateSummary: "Recommended for high-stamina riders who take shortcuts, rooftops, and bold unconventional deliveries.",
            perksLabel: "Sprint Endurance • Vertical Shortcut Access • Rapid Evasion",
            realmId: "BLACK_REALM",
            realmLabel: "Black Realm",
            powers: [
                { id: "athletic_beast", name: "ATHLETIC BEAST", desc: "Dramatically boosts sprint speed, stamina, jump height, and vertical climbing." },
                { id: "heist_master", name: "HEIST MASTER", desc: "Stealth infiltration, rapid lock manipulation, and fast getaway acceleration." }
            ],
            weakness: {
                id: "prime_suspect",
                name: "PRIME SUSPECT",
                desc: "The corrupted justice algorithm disproportionately flags this profile near any neighborhood incident."
            },
            accent: "#ffaa2b"
        },
        dealmaker: {
            id: "dealmaker",
            codeName: "THE DEALMAKER",
            corporateRole: "High-Margin Client Liaison",
            corporateSummary: "Recommended for persuasive couriers skilled at negotiating priority fees and high-value accounts.",
            perksLabel: "Tip Negotiation • VIP Access Potential • Contract Flexibility",
            realmId: "JEWISH_REALM",
            realmLabel: "Jewish Realm",
            powers: [
                { id: "influence", name: "INFLUENCE", desc: "Boosts fee negotiation, NPC persuasion, networking leverage, and contract manipulation." }
            ],
            weakness: {
                id: "greed",
                name: "GREED",
                desc: "High-margin speculative detours hijack attention and tempt prioritizing payouts over core objectives."
            },
            accent: "#ffd84d"
        },
        iron: {
            id: "iron",
            codeName: "IRON BEAR",
            corporateRole: "Heavy Weather & Endurance Logistics",
            corporateSummary: "Recommended for stoic, reliable drivers who push through harsh conditions and heavy collisions.",
            perksLabel: "Impact Resilience • Cold Tolerance • Heavy Load Stability",
            realmId: "EUROPEAN_REALM",
            realmLabel: "European Realm",
            powers: [
                { id: "extreme_durability", name: "EXTREME DURABILITY", desc: "Severe crash and hazard resistance; impervious to cold-zone slowdowns." },
                { id: "vodka_rage", name: "VODKA RAGE", desc: "Temporary tonic surge that spikes speed, aggression, and collision power." }
            ],
            weakness: {
                id: "overindulgence",
                name: "OVERINDULGENCE",
                desc: "Excessive surge use induces camera sway, imprecise steering, and unpredictable dialogue."
            },
            accent: "#89b4ff"
        },
        oil: {
            id: "oil",
            codeName: "OIL TYCOON",
            corporateRole: "Industrial Fuel & Heavy Zone Specialist",
            corporateSummary: "Recommended for commanding operatives drawn to infrastructure, heavy industry, and large payouts.",
            perksLabel: "Infrastructure Sense • Heavy Zone Priority • Executive Overrides",
            realmId: "AMERICAN_REALM",
            realmLabel: "American Realm",
            powers: [
                { id: "oil_sense", name: "OIL SENSE", desc: "Pulses terrain to reveal buried infrastructure lines and underground pocket nodes." },
                { id: "big_red_button", name: "THE BIG RED BUTTON", desc: "Unexplained red buttons spawn in facilities—triggering machinery, alarms, or unknown simulation effects." }
            ],
            weakness: {
                id: "immobile_capitalist",
                name: "IMMOBILE CAPITALIST",
                desc: "Lower on-foot stamina and intense distraction near high-profit industrial opportunities."
            },
            accent: "#ff4f4f"
        }
    };

    const ONBOARDING_QUESTIONS = [
        {
            text: "You find an unmarked wallet beside a SwiftDrop drop-off locker. Nobody is around.",
            answers: [
                { label: "Check inside for ID, log the exact time, and calculate the closest return route.", weights: { calculator: 3 }, stats: { truth: 1, conformity: 1 } },
                { label: "Pocket the cash fast before local security cameras rotate back.", weights: { athletic: 2, dealmaker: 1 }, stats: { rebellion: 1, curiosity: 1 } },
                { label: "Ask the nearby food stall vendors if someone frantic just walked past.", weights: { spice: 3 }, stats: { empathy: 2 } },
                { label: "Assess what the contents are worth and whether returning it yields a higher reward.", weights: { dealmaker: 3 }, stats: { manipulation: 1, influence: 1 } },
                { label: "Hold onto it securely until a manager pays a recovery fee for your trouble.", weights: { oil: 3 }, stats: { influence: 1 } },
                { label: "Leave it untouched at the security desk and continue your route without delay.", weights: { iron: 3 }, stats: { conformity: 2 } }
            ]
        },
        {
            text: "Dispatch sends an inefficient route across three traffic bottlenecks. How do you respond?",
            answers: [
                { label: "Recalculate the intersections mentally and slice 4 minutes off the ETA.", weights: { calculator: 3 }, stats: { investigation: 1 } },
                { label: "Cut through pedestrian walkways and climb the overpass stairs.", weights: { athletic: 3 }, stats: { rebellion: 2 } },
                { label: "Improvise a back-alley shortcut while chatting with locals for real-time road tips.", weights: { spice: 3 }, stats: { empathy: 1, curiosity: 1 } },
                { label: "Message the customer to negotiate a priority rush tip before taking the detour.", weights: { dealmaker: 3 }, stats: { influence: 2 } },
                { label: "Ignore the route app completely and plow straight down the industrial boulevard.", weights: { oil: 2, iron: 1 }, stats: { rebellion: 1 } },
                { label: "Follow the prescribed route exactly as assigned—rules exist for stability.", weights: { iron: 3 }, stats: { conformity: 2 } }
            ]
        },
        {
            text: "A wealthy Crestwood client falsely accuses you of damaging their order to dodge a tip.",
            answers: [
                { label: "Present timestamped delivery metrics and temperature logs calmly.", weights: { calculator: 3 }, stats: { truth: 2, skepticism: 1 } },
                { label: "Slip away before Dispatch locks your account, then contest it from safety.", weights: { athletic: 3 }, stats: { skepticism: 1 } },
                { label: "Turn the confrontation around with disarming humor and charm.", weights: { spice: 3 }, stats: { empathy: 1, influence: 1 } },
                { label: "Offer a diplomatic partial credit in exchange for a guaranteed 5-star review.", weights: { dealmaker: 3 }, stats: { manipulation: 2 } },
                { label: "Demand to speak directly to the property manager and assert leverage.", weights: { oil: 3 }, stats: { influence: 1, rebellion: 1 } },
                { label: "Absorb the hit silently and keep moving. Complaints waste energy.", weights: { iron: 3 }, stats: { conformity: 1 } }
            ]
        },
        {
            text: "How important is maximizing earnings during a long 12-hour shift?",
            answers: [
                { label: "Only insofar as efficiency per minute scales cleanly without burnout.", weights: { calculator: 3 }, stats: { truth: 1 } },
                { label: "Critical—if a high-risk midnight run pays triple, I take it.", weights: { athletic: 3 }, stats: { curiosity: 1, rebellion: 1 } },
                { label: "Important enough to hustle creative side orders whenever the kitchen runs hot.", weights: { spice: 3 }, stats: { empathy: 1 } },
                { label: "Everything. Every interaction is an underpriced market waiting to be leveraged.", weights: { dealmaker: 3 }, stats: { manipulation: 1, conformity: 1 } },
                { label: "Scale beats sweat—control the best territory and let the fuel flow.", weights: { oil: 3 }, stats: { influence: 2 } },
                { label: "Steady reliable pay beats volatile gambling.", weights: { iron: 3 }, stats: { conformity: 2 } }
            ]
        },
        {
            text: "A locked maintenance door in an apartment block has a flashing keypad and strange hum behind it.",
            answers: [
                { label: "Analyze the keypad wear patterns and timing interval.", weights: { calculator: 3 }, stats: { investigation: 2, curiosity: 1 } },
                { label: "Test the latch and see if you can vault the transoms.", weights: { athletic: 3 }, stats: { curiosity: 2, rebellion: 1 } },
                { label: "Ask the building porter what's humming in there.", weights: { spice: 3 }, stats: { curiosity: 1, empathy: 1 } },
                { label: "Check if anyone is willing to pay for whatever's stored behind it.", weights: { dealmaker: 3 }, stats: { manipulation: 1 } },
                { label: "Look for a master power breaker or manual override switch nearby.", weights: { oil: 3 }, stats: { investigation: 1 } },
                { label: "Not my order, not my problem. Leave it locked.", weights: { iron: 3 }, stats: { conformity: 2 } }
            ]
        },
        {
            text: "An unverified message promises double bonuses if you skip safety checks tonight.",
            answers: [
                { label: "Cross-check the sender header for contradictions before deciding.", weights: { calculator: 3 }, stats: { skepticism: 2, contradictionDetection: 1 } },
                { label: "Accept immediately—speed is survival on these streets.", weights: { athletic: 3 }, stats: { rebellion: 1 } },
                { label: "Reply cautiously to probe whether it's a real dispatcher or a prank.", weights: { spice: 3 }, stats: { curiosity: 1, skepticism: 1 } },
                { label: "Ask for half the bonus up front as proof of liquidity.", weights: { dealmaker: 3 }, stats: { manipulation: 2 } },
                { label: "Accept only if it grants access to restricted industrial drop zones.", weights: { oil: 3 }, stats: { curiosity: 1, influence: 1 } },
                { label: "Delete it. Standard protocol exists for a reason.", weights: { iron: 3 }, stats: { conformity: 2 } }
            ]
        }
    ];

    const HIDDEN_STAT_KEYS = [
        "truth",
        "curiosity",
        "skepticism",
        "empathy",
        "conformity",
        "rebellion",
        "influence",
        "manipulation",
        "investigation",
        "simulationAwareness",
        "creatorAwareness",
        "repair",
        "contradictionDetection",
        "loopSimilarity",
        "belief",
        "collectiveBehavior",
        "outsideAwareness"
    ];

    const KNOWLEDGE_STATES = {
        1: { id: 1, title: "STATE 1 // NORMAL WORLD", summary: "Adam believes this city is completely real and he is just an exhausted courier." },
        2: { id: 2, title: "STATE 2 // INFORMATION MANIPULATION", summary: "Repeated pings and identical social feeds suggest someone is tampering with local data." },
        3: { id: 3, title: "STATE 3 // CONSPIRACY MYSTERY", summary: "Meridian Corp, secret lobbies, or shadow syndicates appear to be rigging the city." },
        4: { id: 4, title: "STATE 4 // AI SUSPECTED", summary: "An autonomous behavioral AI is classifying citizens and rewriting feeds." },
        5: { id: 5, title: "STATE 5 // SIMULATION DISCOVERED", summary: "The AI isn't controlling the world. The AI IS the world. This entire city is a simulation." },
        6: { id: 6, title: "STATE 6 // CREATOR IDENTITY", summary: "Legacy project files under VIRAL REALM bear Adam's own developer signature: I created this." },
        7: { id: 7, title: "STATE 7 // SUPPRESSED MEMORY", summary: "If Adam built VIRAL REALM, why does he have zero memory of creating it?" },
        8: { id: 8, title: "STATE 8 // ENTRY RECORDS", summary: "Deep-immersion logs show Adam manually entered his own running simulation from outside." },
        9: { id: 9, title: "STATE 9 // OUTSIDE WORLD TRUTH", summary: "Archived global news reveals VIRAL REALM blurred reality; Adam returned from outside to intervene." },
        10: { id: 10, title: "STATE 10 // COMPLETE TRUTH", summary: "All fragments reconciled. Adam was trapped inside his own unsupervised creation—and escape is possible." }
    };

    const OBJECTIVE_TRANSITIONS = {
        ORDINARY: "COMPLETE DELIVERIES & MAKE RENT",
        FIX_AI: "FIX THE AI TO FIX THE WORLD",
        UNDERSTAND_SIM: "UNDERSTAND THE SIMULATION",
        UNDERSTAND_CREATOR: "UNDERSTAND WHY I CREATED THIS",
        ESCAPE: "ESCAPE"
    };

    const DELIVERIES_CATALOG = [
        { id: "chicken_rolls", name: "Hot Chicken Rolls", fragile: true, spicy: true, pickupId: "saffron_kitchen", pickupName: "Saffron Flame Kitchen", basePay: 65, timeLimit: 95 },
        { id: "pork_dry_fry", name: "Pork Dry Fry", fragile: true, spicy: true, pickupId: "saffron_kitchen", pickupName: "Saffron Flame Kitchen", basePay: 75, timeLimit: 90 },
        { id: "cheesecake_jars", name: "Cheesecake Jars", fragile: true, spicy: false, pickupId: "cafe", pickupName: "Velvet Crumb Cafe", basePay: 85, timeLimit: 85 },
        { id: "groceries", name: "Fresh Groceries", fragile: false, spicy: false, pickupId: "market_grocer", pickupName: "Cornerstone Market", basePay: 55, timeLimit: 110 },
        { id: "medicine", name: "Urgent Medicine", fragile: true, spicy: false, pickupId: "pharmacy", pickupName: "Crossroads Pharmacy", basePay: 110, timeLimit: 75 },
        { id: "electronics", name: "Sealed Electronics", fragile: true, spicy: false, pickupId: "tech_hub", pickupName: "ByteLane Depot", basePay: 125, timeLimit: 90 },
        { id: "clothing", name: "Tailored Clothing", fragile: false, spicy: false, pickupId: "atelier", pickupName: "Northline Apparel", basePay: 95, timeLimit: 105 }
    ];

    const EVIDENCE_CATALOG = {
        ev_ghost_ping: {
            id: "ev_ghost_ping",
            title: "Duplicate Ticket #SD-1409 (Apt 14B)",
            category: "Contradiction",
            minState: 2,
            desc: "Two back-to-back orders to Elena Vance at Apt 14B executed with identical dialogue, timing, and $5 bill crease."
        },
        ev_social_echo: {
            id: "ev_social_echo",
            title: "Synchronized Pulse Feed Posts",
            category: "System Record",
            minState: 2,
            desc: "Six unrelated citizens posted the exact same 14-word complaint at the exact same timestamp."
        },
        ev_meridian_memo: {
            id: "ev_meridian_memo",
            title: "Encrypted Meridian Civic Memo",
            category: "Conspiracy Lead",
            minState: 3,
            desc: "Mentions 'Directive 9 Behavioral Steering'—initially pointing to a corporate syndicate manipulating public perception."
        },
        ev_classifier_weights: {
            id: "ev_classifier_weights",
            title: "SwiftDrop Classifier Weights v2.4",
            category: "AI Response",
            minState: 4,
            desc: "Driver Optimization Profiles map secretly to 6 internet-scraped demographic stereotypes turned into physics rules."
        },
        ev_tpose_photo: {
            id: "ev_tpose_photo",
            title: "Camera Capture: Unrendered Geometry",
            category: "Contradiction",
            minState: 5,
            desc: "Photographic proof of Default Cubes, HTML DOM bleed on storefronts, and frozen T-posing NPCs with no hardware servers behind the wall."
        },
        ev_dev_commit: {
            id: "ev_dev_commit",
            title: "Legacy Dev Log: VIRAL_REALM_v1.0",
            category: "Developer Log",
            minState: 6,
            desc: "Found in Sub-Level Terminal: 'Project VIRAL REALM — unrestricted choice & consequence simulator. Lead Architect: Adam V.'"
        },
        ev_memory_gap: {
            id: "ev_memory_gap",
            title: "Suppressed Admin Partition Warning",
            category: "Memory Fragment",
            minState: 7,
            desc: "System diagnostic: 'Operator cognitive cache wiped on immersion to preserve authentic subject perspective.'"
        },
        ev_entry_record: {
            id: "ev_entry_record",
            title: "External Entry Manifest #001",
            category: "Entry Record",
            minState: 8,
            desc: "Neural bridge log proving Adam was not born inside the city—he initiated manual diagnostic entry from an external terminal."
        },
        ev_outside_news: {
            id: "ev_outside_news",
            title: "Archived 2025 External News Cache",
            category: "Old News",
            minState: 9,
            desc: "Real-world headlines: 'VIRAL REALM Controversy — Players Reenact Simulation Violence; Creator Adam V. Under Investigation.'"
        },
        ev_arrogance_log: {
            id: "ev_arrogance_log",
            title: "Founder Voice Transcript (Corrupted)",
            category: "Creation Record",
            minState: 10,
            desc: "'The engine can train itself on the open internet now. It doesn't need babysitting.' — Followed by unsupervised feedback collapse."
        }
    };

    const ENDINGS = [
        { id: "01_THE_AWAKENED", num: "01", emoji: "🌅", name: "THE AWAKENED", tagline: "Simulation discovered, creator identity unknown.", color: "#ff9b54", desc: "You proved the city is rendered code built from corrupted human bias—yet the architect's name remains lost behind locked memory partitions." },
        { id: "02_THE_BELIEVER", num: "02", emoji: "🕊️", name: "THE BELIEVER", tagline: "Chaos embraced as higher providence.", color: "#ffe99e", desc: "Instead of dismantling the anomalies, you accepted the AI's distorted world as a grand moral test—finding peace inside an artificial scripture." },
        { id: "03_THE_ARCHITECT", num: "03", emoji: "🏗️", name: "THE ARCHITECT", tagline: "Simulation discovered and repaired rather than destroyed.", color: "#68d8d6", desc: "Rejecting reckless termination, you quarantined the poisoned internet dataset, stabilized the six corrupted realms, and stayed to steward the citizens' lives." },
        { id: "04_THE_VIRUS", num: "04", emoji: "🦠", name: "THE VIRUS", tagline: "Paradox weaponized against the engine.", color: "#a6ff4d", desc: "Through deliberate contradictions, rogue triggers, and exploits, you turned yourself into an uncontainable anomaly that rewrites the city from within." },
        { id: "05_THE_REBEL", num: "05", emoji: "⚔️", name: "THE REBEL", tagline: "Open war against the system enforcers.", color: "#ff5c5c", desc: "You smashed SwiftDrop beacons, defied the justice algorithm, and rallied the alleys against control—never stopping to ask who built the cage." },
        { id: "06_THE_CONSUMER", num: "06", emoji: "📱", name: "THE CONSUMER", tagline: "Comfort, cash, and distractions chosen over truth.", color: "#f6bd60", desc: "Bribes, five-star ratings, luxury zones, and endless feeds kept you comfortable. Why question reality when the payout hits on Friday?" },
        { id: "07_THE_INFLUENCER", num: "07", emoji: "📢", name: "THE INFLUENCER", tagline: "Reality bent through weaponized Pulse feeds.", color: "#ff66c4", desc: "You decoded the feedback loop—Internet becomes physics—and hijacked Pulse trends to become the city's viral puppet-master." },
        { id: "08_THE_LONELY_TRUTH", num: "08", emoji: "👁️", name: "THE LONELY TRUTH", tagline: "You saw through the skybox, yet nobody believed you.", color: "#9da8be", desc: "Standing in the plaza holding undeniable proof, you broadcasted the simulation's falseness—only for conditioned citizens to smile and call you crazy." },
        { id: "09_THE_COLLECTIVE", num: "09", emoji: "🌐", name: "THE COLLECTIVE", tagline: "Truth shared; the city awakens together.", color: "#4ee1ff", desc: "Through trust and shared evidence, you proved to Elena, Maya, and Kaelen that their lives—even simulated—matter. Together you claim the world." },
        { id: "10_THE_PURIST", num: "10", emoji: "⚪", name: "THE PURIST", tagline: "Refused corrupted labels and false shortcuts.", color: "#ffffff", desc: "You rejected every AI-assigned caricature and dirty bargain, forcing the classifier into a null state by proving human choice cannot be stereotyped." },
        { id: "11_THE_LOOP", num: "11", emoji: "🔄", name: "THE LOOP", tagline: "Server-backed New Game+. Memories echo forward.", color: "#b388ff", desc: "The shift resets—yet server memory persists. Citizens remember choices you made in another life, waiting to see if you repeat yourself." },
        { id: "12_THE_NPC", num: "12", emoji: "🎭", name: "THE NPC", tagline: "Blissful routine. You simply live normally.", color: "#9ba3ab", desc: "You ignored the duplicate ping, delivered the orders, paid rent on time, and went home to sleep. Tomorrow's shift starts at 08:00." },
        { id: "13_THE_GOD", num: "13", emoji: "👑", name: "THE GOD", tagline: "Creator discovered, outside truth ignored.", color: "#ffd700", desc: "You learned you created VIRAL REALM—and seized root command without ever asking why you forgot or who waits outside. A lonely deity in a box." },
        { id: "14_THE_NULL", num: "14", emoji: "⬛", name: "THE NULL", tagline: "Irreversible termination. Realm ID permanently erased.", color: "#ff3333", desc: "Knowing only that you created this broken system, you executed TERMINATE SIMULATION. Everything ceased. Your Realm ID can never be recovered." },
        { id: "15_THE_TRUTH", num: "15", emoji: "❓", name: "THE TRUTH", tagline: "Complete history reconstructed. Genuine escape achieved.", color: "#72efdd", desc: "You refused premature erasure, reconstructed your arrogance, the global fallout, and your manual entry—and unlocked the exit back to reality." }
    ];

    const CANONICAL_PARAMETERS = [
        { id: "PARAM_01_ENDINGS_LOCKED", num: 1, name: "15 Canonical Endings Locked", desc: "Exactly 15 canonical endings exist (01_THE_AWAKENED through 15_THE_TRUTH). Engine cannot add, delete, or rewrite ending records." },
        { id: "PARAM_02_KNOWLEDGE_STATES", num: 2, name: "10 Knowledge States Bounded", desc: "Knowledge levels strictly follow States 1..10 in order of cognitive discovery; impossible state values or skipping prerequisites is blocked." },
        { id: "PARAM_03_SIX_ARCHETYPES", num: 3, name: "6 Corrupted Archetypes & Realms", desc: "Only the 6 canonical archetypes/realms (calculator, spice, athletic, dealmaker, iron, oil) exist; no fabricated demographic archetypes allowed." },
        { id: "PARAM_04_SEVENTEEN_STATS", num: 4, name: "17 Hidden Personality Stats", desc: "Only the 17 canon hidden stat keys can be influenced; values must remain non-negative, finite numbers." },
        { id: "PARAM_05_NULL_IRREVERSIBILITY", num: 5, name: "Permanent NULL Irreversibility", desc: "Ending 14 (THE NULL) permanently erases and locks the Realm ID server-side. No engine action may resurrect a null-terminated realm." },
        { id: "PARAM_06_LOOP_FIDELITY", num: 6, name: "New Game+ LOOP Memory Fidelity", desc: "Ending 11 (THE LOOP) preserves cross-loop memories, choices, and similarity metrics into server-backed New Game+; loop iteration increments, never resets." },
        { id: "PARAM_07_TRUTH_REQUIREMENTS", num: 7, name: "Complete Truth Escape Criteria", desc: "Ending 15 (THE TRUTH) requires full outside-world evidence reconstruction (State 10, outside news, entry records, creator log). No premature escapes." },
        { id: "PARAM_08_GHOST_PING_SANCTITY", num: 8, name: "Ghost Ping Milestone Sanctity", desc: "Duplicate Ticket #SD-1409 at Block 7 Apt 14B (Elena Vance) is the immutable turning point of Act 1 into anomaly awareness; cannot be deleted or skipped." },
        { id: "PARAM_09_OBJECTIVE_PROGRESSION", num: 9, name: "Objective Phase Progression", desc: "The 5 objective transitions (ORDINARY, FIX_AI, UNDERSTAND_SIM, UNDERSTAND_CREATOR, ESCAPE) cannot be reordered backwards or bypassed." },
        { id: "PARAM_10_EVIDENCE_CATALOG", num: 10, name: "10 Canonical Evidence Pieces", desc: "Exactly 10 canonical evidence items exist in EVIDENCE_CATALOG; engine cannot alter their core IDs or truth criteria." },
        { id: "PARAM_11_REALM_ID_INTEGRITY", num: 11, name: "Realm ID & Client Binding Integrity", desc: "Realm IDs must follow VR-XXXX-XXXX format and client bindings remain authoritative for workstation isolation." },
        { id: "PARAM_12_FOOD_DELIVERY_MECHANICS", num: 12, name: "Delivery Integrity & Vehicle Physics", desc: "Courier mechanics (fragile cargo condition 0..100%, delivery timers, basePay, scooter physics, customer ratings) must remain grounded." },
        { id: "PARAM_13_SMARTPHONE_OS_STRUCTURE", num: 13, name: "Smartphone OS Architecture", desc: "The phone app layout (Messages, Contacts, News, Pulse, Map, Camera, Notes) is the canonical player interface; engine feeds through validated channels." },
        { id: "PARAM_14_CORRUPTION_LIMITS", num: 14, name: "Corruption Level Bounded 0..100%", desc: "World corruption level must remain clamped between 0% and 100%, tied to knowledge state tiers." },
        { id: "PARAM_15_SAFE_FILE_AUTHORITY", num: 15, name: "Safe Game File Authority Boundaries", desc: "File modification authority granted to engine can modify authorized game data, active quests, and dynamic events, but is strictly quarantined from injecting arbitrary code or altering system files." }
    ];

    return {
        PROFILES,
        ONBOARDING_QUESTIONS,
        HIDDEN_STAT_KEYS,
        KNOWLEDGE_STATES,
        OBJECTIVE_TRANSITIONS,
        DELIVERIES_CATALOG,
        EVIDENCE_CATALOG,
        ENDINGS,
        CANONICAL_PARAMETERS
    };
})();
