/**
 * Believable browser/3D-engine glitch & reality-instability system.
 * Avoids cliché Matrix green rain; focuses on Z-fighting, grey Default Cubes,
 * T-posing NPCs, missing textures, HTML UI bleed, duplicate NPCs, and impossible props.
 */

window.GLITCHES = (function () {
    let missingTex = null;
    let htmlBleedTex = null;
    const activeGlitchMeshes = [];
    const defaultCubes = [];
    const zFightPanels = [];
    const impossibleProps = [];
    let appliedLevel = 0;

    function createMissingTexture() {
        if (missingTex) return missingTex;
        const c = document.createElement("canvas");
        c.width = 64;
        c.height = 64;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#ff00ff";
        ctx.fillRect(0, 0, 64, 64);
        ctx.fillStyle = "#111111";
        ctx.fillRect(0, 0, 32, 32);
        ctx.fillRect(32, 32, 32, 32);
        missingTex = new THREE.CanvasTexture(c);
        missingTex.wrapS = THREE.RepeatWrapping;
        missingTex.wrapT = THREE.RepeatWrapping;
        return missingTex;
    }

    function createHtmlBleedTexture(labelText) {
        const c = document.createElement("canvas");
        c.width = 512;
        c.height = 256;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#f2f2f2";
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = "#1e293b";
        ctx.font = "bold 18px monospace";
        ctx.fillText("<div class=\"city-facade\" id=\"node_404\">", 16, 36);
        ctx.fillStyle = "#dc2626";
        ctx.font = "16px monospace";
        ctx.fillText("  ERR_REALM_CLASSIFIER_BLEED: " + labelText, 16, 72);
        ctx.fillStyle = "#0f172a";
        ctx.fillText("  <span data-npc-seed=\"0x4F2A\">DEFAULT_LABEL</span>", 16, 108);
        ctx.fillText("  border: 1px solid undefined;", 16, 142);
        ctx.fillText("  <!-- InternetWeights -> Physics.apply() -->", 16, 178);
        ctx.fillStyle = "#2563eb";
        ctx.fillText("</div>", 16, 214);
        const tex = new THREE.CanvasTexture(c);
        return tex;
    }

    function resetGlitches(scene) {
        activeGlitchMeshes.forEach((m) => scene.remove(m));
        activeGlitchMeshes.length = 0;
        defaultCubes.length = 0;
        zFightPanels.length = 0;
        impossibleProps.length = 0;
        appliedLevel = 0;
    }

    function spawnDefaultCubes(scene, count) {
        const positions = [
            [-14, 1.2, -14], [18, 1.2, 16], [-38, 1.2, -16],
            [42, 1.2, 24], [-10, 1.2, 68], [8, 1.2, 82]
        ];
        const mat = new THREE.MeshLambertMaterial({ color: 0x8a8a8a });
        for (let i = 0; i < Math.min(count, positions.length); i++) {
            const [x, y, z] = positions[i];
            const cube = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 2.4), mat);
            cube.position.set(x, y, z);
            cube.userData = { isGlitchArtifact: true, label: "DEFAULT_CUBE_0" + (i + 1) };
            scene.add(cube);
            activeGlitchMeshes.push(cube);
            defaultCubes.push(cube);
        }
    }

    function spawnZFightWall(scene, x, y, z) {
        const p1 = new THREE.Mesh(
            new THREE.PlaneGeometry(7, 4),
            new THREE.MeshBasicMaterial({ color: 0xd9c2a3, side: THREE.DoubleSide })
        );
        const p2 = new THREE.Mesh(
            new THREE.PlaneGeometry(7, 4),
            new THREE.MeshBasicMaterial({ color: 0x3b4958, side: THREE.DoubleSide })
        );
        p1.position.set(x, y, z);
        p2.position.set(x, y, z + 0.008);
        scene.add(p1);
        scene.add(p2);
        activeGlitchMeshes.push(p1, p2);
        zFightPanels.push({ p1, p2 });
    }

    function spawnHtmlBleedBillboard(scene, x, y, z, tag) {
        htmlBleedTex = createHtmlBleedTexture(tag);
        const mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(9, 4.5),
            new THREE.MeshBasicMaterial({ map: htmlBleedTex, side: THREE.DoubleSide })
        );
        mesh.position.set(x, y, z);
        scene.add(mesh);
        activeGlitchMeshes.push(mesh);
    }

    function spawnImpossibleProps(scene) {
        // Upside-down streetlamp hovering slightly off the plaza edge
        const lamp = new THREE.Group();
        const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.14, 5, 6),
            new THREE.MeshLambertMaterial({ color: 0x2a2e33 })
        );
        const head = new THREE.Mesh(
            new THREE.BoxGeometry(1.1, 0.25, 1.1),
            new THREE.MeshBasicMaterial({ color: 0xffd28a })
        );
        head.position.y = -2.6;
        lamp.add(pole, head);
        lamp.position.set(-14, 5.8, 72);
        lamp.rotation.z = 0.28;
        scene.add(lamp);
        activeGlitchMeshes.push(lamp);
        impossibleProps.push(lamp);

        // Floating park bench rotated impossibly above a roof
        const bench = new THREE.Mesh(
            new THREE.BoxGeometry(3.2, 0.6, 1.1),
            new THREE.MeshLambertMaterial({ color: 0x6b4f3b })
        );
        bench.position.set(24, 9.5, 18);
        bench.rotation.set(0.35, 0.5, -0.4);
        scene.add(bench);
        activeGlitchMeshes.push(bench);
        impossibleProps.push(bench);
    }

    function applyCorruptionTier(scene, worldRefs, corruptionLevel, knowledgeState) {
        // Keep Act I completely clean until corruption >= 20
        const targetTier =
            corruptionLevel >= 75 ? 4 :
            corruptionLevel >= 50 ? 3 :
            corruptionLevel >= 30 ? 2 :
            corruptionLevel >= 18 ? 1 : 0;

        if (targetTier <= appliedLevel) return;

        if (targetTier >= 1 && appliedLevel < 1) {
            // Subtle first signs: one Z-fighting panel near Block 7 + 2 Default Cubes in alley
            spawnZFightWall(scene, 31, 3.2, 32);
            spawnDefaultCubes(scene, 2);
        }
        if (targetTier >= 2 && appliedLevel < 2) {
            // Missing texture facade + T-posing crowd behavior enabled
            if (worldRefs && worldRefs.glitchableBuildings && worldRefs.glitchableBuildings.length > 0) {
                const tex = createMissingTexture();
                const b = worldRefs.glitchableBuildings[0];
                b.material = new THREE.MeshLambertMaterial({ map: tex });
            }
            spawnHtmlBleedBillboard(scene, 14, 5.2, 62, "CIVIC_BILLBOARD_02");
        }
        if (targetTier >= 3 && appliedLevel < 3) {
            spawnDefaultCubes(scene, 6);
            spawnImpossibleProps(scene);
            spawnHtmlBleedBillboard(scene, -16, 4.8, 12, "SWIFTDROP_AD_SLOT");
            if (worldRefs && worldRefs.glitchableBuildings && worldRefs.glitchableBuildings.length > 1) {
                const tex = createMissingTexture();
                worldRefs.glitchableBuildings[1].material = new THREE.MeshLambertMaterial({ map: tex });
            }
        }
        if (targetTier >= 4 && appliedLevel < 4) {
            // Skybox / fog instability + nexus anomaly flare
            if (worldRefs && worldRefs.skyColorTarget) {
                worldRefs.skyColorTarget.setHex(0x2a2433);
            }
            if (worldRefs && worldRefs.nexusCrystal) {
                worldRefs.nexusCrystal.visible = true;
            }
        }

        // Duplicate NPCs appear at tier 2+
        if (worldRefs && worldRefs.duplicateNpc) {
            worldRefs.duplicateNpc.visible = targetTier >= 2;
        }
        // T-pose flag on select street NPCs
        if (worldRefs && worldRefs.npcs) {
            worldRefs.npcs.forEach((npc, idx) => {
                if (targetTier >= 2 && idx % 4 === 0) {
                    npc.userData.tPose = true;
                }
                if (targetTier >= 3 && idx % 5 === 1) {
                    npc.userData.frozen = true;
                }
            });
        }

        // Update HUD slight DOM bleed if knowledgeState >= 5
        const domBleed = document.getElementById("domBleedTag");
        if (domBleed) {
            domBleed.style.display = knowledgeState >= 5 || corruptionLevel >= 65 ? "inline-block" : "none";
        }

        appliedLevel = targetTier;
    }

    function updateGlitches(timeSec, corruptionLevel) {
        if (corruptionLevel < 15) return;
        // Rapidly alternate Z-fighting offset so WebGL creates classic plane flicker
        zFightPanels.forEach((pair, idx) => {
            const jitter = Math.sin(timeSec * 38 + idx) * 0.015;
            pair.p2.position.z = pair.p1.position.z + jitter;
        });
        impossibleProps.forEach((prop, idx) => {
            prop.rotation.y += 0.004 * (idx + 1);
        });
    }

    return {
        resetGlitches,
        applyCorruptionTier,
        updateGlitches
    };
})();
