/**
 * Adam & Beat-Up SwiftDrop Scooter controller.
 * Supports on-foot exploration and scooter riding ([F] mount/dismount),
 * reckless driving collision detection affecting food integrity & Driver Rating,
 * Crestwood Heights rating barrier enforcement, and post-activation archetype physics.
 */

window.PLAYER = (function () {
    let playerGroup = null;
    let cameraRef = null;
    let yaw = 0;
    let pitch = 0;
    let velY = 0;
    let grounded = true;
    let crashCooldown = 0;
    let cameraShake = 0;
    let vodkaWobblePhase = 0;

    function initPlayer(scene, camera, gameState) {
        cameraRef = camera;
        playerGroup = new THREE.Group();
        playerGroup.position.set(
            gameState.player.position.x || 0,
            gameState.player.position.y || 0,
            gameState.player.position.z || -8
        );
        camera.position.set(0, 1.68, 0);
        playerGroup.add(camera);
        scene.add(playerGroup);

        // Sync scooter initial position
        const refs = window.WORLD.getWorldRefs();
        if (refs.scooterMesh && gameState.scooter) {
            refs.scooterMesh.position.set(gameState.scooter.x, 0, gameState.scooter.z);
            refs.scooterMesh.rotation.y = gameState.scooter.yaw || 0;
        }
    }

    function onMouseMove(dx, dy) {
        yaw -= dx * 0.0023;
        pitch -= dy * 0.0023;
        pitch = Math.max(-Math.PI / 2.15, Math.min(Math.PI / 2.15, pitch));
    }

    function checkCrestwoodGateBlocked(nextX, nextZ, gameState) {
        if (nextX > 81.5 && nextZ > 22 && nextZ < 68) {
            const rating = gameState.player.ratingCount > 0
                ? gameState.player.ratingSum / gameState.player.ratingCount
                : 5.0;
            if (rating < 4.2 && playerGroup.position.x <= 81.5) {
                return true;
            }
        }
        return false;
    }

    function applyCrashImpact(gameState, severity) {
        if (crashCooldown > 0) return;
        crashCooldown = 0.85;
        cameraShake = 0.45;
        window.AUDIO.playCrash();

        // Iron Bear Extreme Durability absorbs most crash damage once activated
        const isIron = gameState.player.profileActivated && gameState.player.archetype === "iron";
        const factor = isIron ? 0.35 : 1.0;

        gameState.scooter.durability = Math.max(15, gameState.scooter.durability - Math.round(severity * 8 * factor));

        const cargo = gameState.player.activeCargo;
        if (cargo) {
            const penalty = Math.round((cargo.fragile ? 22 : 12) * severity * factor);
            cargo.condition = Math.max(10, cargo.condition - penalty);
            window.NARRATIVE.pushToast(
                `CRASH! ${cargo.name} condition dropped to ${cargo.condition}%`,
                "warn"
            );
            // Reckless driving damages Driver Rating immediately on hard hits
            if (severity >= 0.85 && !isIron) {
                gameState.player.ratingSum += 2.8;
                gameState.player.ratingCount += 1;
                gameState.stats.rebellion += 1;
            }
        } else {
            window.NARRATIVE.pushToast("Reckless impact! Watch traffic and curbs.", "warn");
        }
    }

    function toggleMountScooter(gameState) {
        const refs = window.WORLD.getWorldRefs();
        const scooter = refs.scooterMesh;
        if (!scooter) return;

        if (gameState.player.onScooter) {
            gameState.player.onScooter = false;
            gameState.scooter.speed = 0;
            // Dismount slightly to the left of the scooter
            const sideX = scooter.position.x - Math.cos(scooter.rotation.y) * 1.4;
            const sideZ = scooter.position.z + Math.sin(scooter.rotation.y) * 1.4;
            if (!window.WORLD.isPositionBlocked(sideX, sideZ, 0.5)) {
                playerGroup.position.set(sideX, 0, sideZ);
            }
            window.AUDIO.updateScooterEngine(false, 0);
            window.NARRATIVE.pushToast("Dismounted SwiftDrop Scooter.", "info");
            return true;
        }

        const dist = playerGroup.position.distanceTo(scooter.position);
        if (dist <= 4.2) {
            gameState.player.onScooter = true;
            playerGroup.position.set(scooter.position.x, 0, scooter.position.z);
            yaw = scooter.rotation.y;
            window.NARRATIVE.pushToast("Mounted Scooter — [W/S] Throttle, [A/D] Steer, [F] Dismount.", "info");
            return true;
        }
        return false;
    }

    function toggleHeadlight(gameState) {
        const refs = window.WORLD.getWorldRefs();
        if (!refs.scooterHeadlight) return;
        gameState.scooter.headlight = !gameState.scooter.headlight;
        refs.scooterHeadlight.intensity = gameState.scooter.headlight ? 1.4 : 0;
    }

    function update(dt, keys, gameState, uiBlocked) {
        window.__UPDATE_CALLED__ = (window.__UPDATE_CALLED__ || 0) + 1;
        if (!playerGroup || !cameraRef) return;
        if (crashCooldown > 0) crashCooldown = Math.max(0, crashCooldown - dt);
        if (cameraShake > 0) cameraShake = Math.max(0, cameraShake - dt * 1.4);

        // Keyboard yaw turning fallback
        if (!uiBlocked) {
            if (keys["ArrowLeft"]) yaw += 1.9 * dt;
            if (keys["ArrowRight"]) yaw -= 1.9 * dt;
        }

        const refs = window.WORLD.getWorldRefs();
        const activeBoosts = window.PROFILES.getActiveModifiers(gameState);

        window.__PLAYER_UPDATE_DEBUG__ = {
            onScooter: !!gameState?.player?.onScooter,
            hasMesh: !!refs?.scooterMesh,
            uiBlocked, dt, keyW: !!keys?.["KeyW"],
            diag: window.DIALOGUE ? window.DIALOGUE.isOpen() : false,
            phone: window.PHONE ? window.PHONE.isOpen() : false,
            prof: uiBlocked
        };

        if (gameState.player.onScooter && refs.scooterMesh) {
            const scooter = refs.scooterMesh;
            const maxSpeed = 23 * (activeBoosts.speedMult || 1);
            const accel = keys["KeyW"] ? 26 : keys["KeyS"] ? -22 : 0;
            if (!uiBlocked) {
                if (accel !== 0) {
                    gameState.scooter.speed += accel * dt;
                } else {
                    gameState.scooter.speed *= Math.pow(0.2, dt);
                    if (Math.abs(gameState.scooter.speed) < 0.25) gameState.scooter.speed = 0;
                }
                gameState.scooter.speed = Math.max(-9, Math.min(maxSpeed, gameState.scooter.speed));

                if (keys["Space"]) {
                    gameState.scooter.speed *= Math.pow(0.03, dt);
                }

                const steerPower = (Math.abs(gameState.scooter.speed) > 0.6 ? 2.1 : 0.7) * (activeBoosts.steerMult || 1);
                const steerSign = gameState.scooter.speed >= -0.1 ? 1 : -1;
                if (keys["KeyA"]) scooter.rotation.y += steerPower * steerSign * dt;
                if (keys["KeyD"]) scooter.rotation.y -= steerPower * steerSign * dt;

                // Overindulgence sway if Vodka Rage active
                if (activeBoosts.vodkaSway) {
                    vodkaWobblePhase += dt * 4.5;
                    scooter.rotation.y += Math.sin(vodkaWobblePhase) * 0.4 * dt;
                }
            }

            const fwdX = -Math.sin(scooter.rotation.y);
            const fwdZ = -Math.cos(scooter.rotation.y);
            const stepX = fwdX * gameState.scooter.speed * dt;
            const stepZ = fwdZ * gameState.scooter.speed * dt;

            const tryX = scooter.position.x + stepX;
            const tryZ = scooter.position.z + stepZ;

            if (checkCrestwoodGateBlocked(tryX, scooter.position.z, gameState)) {
                gameState.scooter.speed = -2;
                window.NARRATIVE.pushToast("CRESTWOOD GATE LOCKED — Driver Rating below 4.20★", "warn");
            } else if (!window.WORLD.isPositionBlocked(tryX, scooter.position.z, 0.9)) {
                scooter.position.x = tryX;
            } else {
                if (Math.abs(gameState.scooter.speed) > 10) applyCrashImpact(gameState, 0.85);
                gameState.scooter.speed *= -0.25;
            }

            if (!window.WORLD.isPositionBlocked(scooter.position.x, tryZ, 0.9)) {
                scooter.position.z = tryZ;
            } else {
                if (Math.abs(gameState.scooter.speed) > 10) applyCrashImpact(gameState, 0.85);
                gameState.scooter.speed *= -0.25;
            }

            if (window.WORLD.checkTrafficCollision(scooter.position.x, scooter.position.z)) {
                applyCrashImpact(gameState, 1.15);
                gameState.scooter.speed = -4;
            }

            gameState.scooter.x = scooter.position.x;
            gameState.scooter.z = scooter.position.z;
            gameState.scooter.yaw = scooter.rotation.y;

            playerGroup.position.set(scooter.position.x, 0.28, scooter.position.z);
            yaw = scooter.rotation.y;
            window.AUDIO.updateScooterEngine(!uiBlocked, Math.abs(gameState.scooter.speed));
        } else {
            window.AUDIO.updateScooterEngine(false, 0);
            if (!uiBlocked) {
                const move = new THREE.Vector3();
                if (keys["KeyW"]) move.z -= 1;
                if (keys["KeyS"]) move.z += 1;
                if (keys["KeyA"]) move.x -= 1;
                if (keys["KeyD"]) move.x += 1;
                if (move.lengthSq() > 0) move.normalize();

                const sprinting = (keys["ShiftLeft"] || keys["ShiftRight"]) && gameState.player.stamina > 5;
                if (sprinting && move.lengthSq() > 0) {
                    const drain = activeBoosts.staminaDrain || 22;
                    gameState.player.stamina = Math.max(0, gameState.player.stamina - drain * dt);
                } else {
                    gameState.player.stamina = Math.min(100, gameState.player.stamina + 16 * dt);
                }

                const walkSpeed = (sprinting ? 12.2 : 7.0) * (activeBoosts.speedMult || 1);
                move.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);

                const nextX = playerGroup.position.x + move.x * walkSpeed * dt;
                const nextZ = playerGroup.position.z + move.z * walkSpeed * dt;

                if (checkCrestwoodGateBlocked(nextX, playerGroup.position.z, gameState)) {
                    window.NARRATIVE.pushToast("Crestwood Security: Minimum 4.20★ Driver Rating required.", "warn");
                } else if (!window.WORLD.isPositionBlocked(nextX, playerGroup.position.z, 0.6)) {
                    playerGroup.position.x = nextX;
                }

                if (!window.WORLD.isPositionBlocked(playerGroup.position.x, nextZ, 0.6)) {
                    playerGroup.position.z = nextZ;
                }

                if (keys["Space"] && grounded) {
                    velY = activeBoosts.jumpVel || 8.2;
                    grounded = false;
                }
            }

            velY -= 22 * dt;
            playerGroup.position.y += velY * dt;
            if (playerGroup.position.y <= 0) {
                playerGroup.position.y = 0;
                velY = 0;
                grounded = true;
            }
        }

        // Persist player pos
        gameState.player.position.x = playerGroup.position.x;
        gameState.player.position.y = playerGroup.position.y;
        gameState.player.position.z = playerGroup.position.z;

        // Apply camera rotation & shake/sway
        playerGroup.rotation.y = yaw;
        let shakeX = cameraShake > 0 ? (Math.random() - 0.5) * 0.08 * cameraShake : 0;
        let shakeY = cameraShake > 0 ? (Math.random() - 0.5) * 0.08 * cameraShake : 0;
        if (activeBoosts.vodkaSway) {
            shakeX += Math.sin(vodkaWobblePhase * 1.4) * 0.04;
        }
        cameraRef.rotation.x = pitch + shakeX;
        cameraRef.rotation.z = shakeY;
    }

    function getPosition() {
        return playerGroup ? playerGroup.position : new THREE.Vector3(0, 0, 0);
    }

    function isNearScooter() {
        const refs = window.WORLD.getWorldRefs();
        if (!playerGroup || !refs.scooterMesh) return false;
        return playerGroup.position.distanceTo(refs.scooterMesh.position) <= 4.2;
    }

    return {
        initPlayer,
        onMouseMove,
        toggleMountScooter,
        toggleHeadlight,
        update,
        getPosition,
        isNearScooter,
        getYaw: () => yaw,
        setYaw: (v) => { yaw = v; }
    };
})();
