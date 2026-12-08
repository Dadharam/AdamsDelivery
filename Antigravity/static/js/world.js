/**
 * ADAM'S DELIVERY — Enhanced 3D City District
 * Warm Kodak-amber lighting, dense layered fog, animated day/night cycle,
 * rich building facades with windows/neon signs, vegetation, urban props,
 * post-processing bloom, weather particles, and 6 corrupted realm pockets.
 */

window.WORLD = (function () {
    const WORLD_SIZE = 320;
    let scene, camera, renderer, composer;
    let sunLight, hemiLight, fillLight;
    let skyColor = new THREE.Color(0xcf9e72);
    let fogColor  = new THREE.Color(0xcf9e72);
    const worldColliders = [];
    const interactables   = [];
    const cars  = [];
    const npcs  = [];
    const lamps = [];          // { mesh, light, basePulse }
    const particles = [];      // rain / exhaust
    let rainSystem = null;
    let gameTime = 14.5;       // 14:30 when shift starts
    const worldRefs = {
        glitchableBuildings: [],
        npcs, duplicateNpc: null,
        crestwoodGateArm: null, nexusCrystal: null,
        realmPockets: {}, skyColorTarget: new THREE.Color(0xcf9e72),
        fogColorCurrent: new THREE.Color(0xcf9e72),
        scooterMesh: null, scooterHeadlight: null,
        exhaustParticles: null,
        elenaNpc: null, maraNpc: null, kaelenNpc: null, vanceNpc: null,
        bigRedButtons: [], oilNodes: [], primeSuspectBeam: null,
        allLamps: lamps, neonSigns: [], antennaBeacons: []
    };

    // ── Materials (Shared & Fast Gouraud Vertex Shading, matching Version 2's smooth engine) ──
    const lambertMatCache = {};
    function mat(color, emissive = 0x000000, rough = 0.85) {
        const key = `${color}_${emissive}`;
        if (lambertMatCache[key]) return lambertMatCache[key];
        const m = new THREE.MeshLambertMaterial({ color, emissive });
        lambertMatCache[key] = m;
        return m;
    }
    function basicMat(color) { return new THREE.MeshBasicMaterial({ color }); }

    // ── Canvas textures ────────────────────────────────────────────────────
    const facadeTexCache = {};

    function makeRealisticFacadeTexture(cols, rows, baseColorHex, accentColorHex, glowHex, style = 'brick') {
        const key = `${cols}_${rows}_${style}_${baseColorHex}_${accentColorHex}_${glowHex}`;
        if (facadeTexCache[key]) return facadeTexCache[key];

        const c = document.createElement('canvas');
        const W = 512, H = 512;
        c.width = W; c.height = H;
        const ctx = c.getContext('2d');

        const baseC = new THREE.Color(baseColorHex);
        const baseR = Math.floor(baseC.r * 255);
        const baseG = Math.floor(baseC.g * 255);
        const baseB = Math.floor(baseC.b * 255);

        // Base wall tone
        ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
        ctx.fillRect(0, 0, W, H);

        if (style === 'brick' || style === 'brick_apartments' || style === 'restaurant_bodega') {
            // Brick courses with mortar lines
            ctx.fillStyle = 'rgba(28, 24, 20, 0.55)';
            ctx.fillRect(0, 0, W, H);
            const brickH = Math.max(6, Math.floor(H / (rows * 7)));
            const brickW = brickH * 2.3;
            const numBrickRows = Math.floor(H / brickH);
            for (let br = 0; br < numBrickRows; br++) {
                const y = br * brickH;
                const offset = (br % 2 === 0) ? 0 : brickW / 2;
                for (let bx = -brickW; bx < W + brickW; bx += brickW + 2) {
                    const x = bx + offset;
                    const rVar = (Math.sin(br * 14.3 + bx * 3.7) * 0.14);
                    const brR = Math.max(0, Math.min(255, Math.floor(baseR * (1 + rVar))));
                    const brG = Math.max(0, Math.min(255, Math.floor(baseG * (1 + rVar * 0.85))));
                    const brB = Math.max(0, Math.min(255, Math.floor(baseB * (1 + rVar * 0.7))));
                    ctx.fillStyle = `rgb(${brR}, ${brG}, ${brB})`;
                    ctx.fillRect(x + 1, y + 1, brickW - 1, brickH - 1);
                }
            }
        } else if (style === 'modern_glass') {
            // Tinted dark curtain wall with aluminum mullion grid
            ctx.fillStyle = '#101724';
            ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#2d384c';
            ctx.lineWidth = 3;
            const gridW = W / cols;
            for (let gx = 0; gx <= W; gx += gridW) {
                ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
            }
        } else {
            // Ashlar stone masonry (commercial stone, civic, luxury)
            const blockH = Math.max(12, Math.floor(H / (rows * 3.5)));
            const blockW = blockH * 2.1;
            const numRows = Math.floor(H / blockH);
            for (let sr = 0; sr < numRows; sr++) {
                const y = sr * blockH;
                const offset = (sr % 2 === 0) ? 0 : blockW / 2;
                for (let sx = -blockW; sx < W + blockW; sx += blockW + 3) {
                    const x = sx + offset;
                    const stoneVar = (Math.sin(sr * 7.7 + sx * 2.1) * 0.09);
                    const sR = Math.max(0, Math.min(255, Math.floor(baseR * (1 + stoneVar))));
                    const sG = Math.max(0, Math.min(255, Math.floor(baseG * (1 + stoneVar))));
                    const sB = Math.max(0, Math.min(255, Math.floor(baseB * (1 + stoneVar))));
                    ctx.fillStyle = `rgb(${sR}, ${sG}, ${sB})`;
                    ctx.fillRect(x + 1, y + 1, blockW - 2, blockH - 2);
                    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(x + 1, y + 1, blockW - 2, blockH - 2);
                }
            }
        }

        // Ambient vertical shadow gradient
        const vGrad = ctx.createLinearGradient(0, 0, 0, H);
        vGrad.addColorStop(0, 'rgba(0,0,0,0.35)');
        vGrad.addColorStop(0.12, 'rgba(0,0,0,0.0)');
        vGrad.addColorStop(0.85, 'rgba(0,0,0,0.0)');
        vGrad.addColorStop(1.0, 'rgba(0,0,0,0.38)');
        ctx.fillStyle = vGrad;
        ctx.fillRect(0, 0, W, H);

        // Windows on upper floors
        const floorH = H / rows;
        const bayW = W / cols;

        for (let r = 0; r < rows - 1; r++) { // rows - 1 leaves bottom floor for storefront
            const winY = r * floorH + floorH * 0.22;
            const winH = floorH * 0.58;

            for (let cIdx = 0; cIdx < cols; cIdx++) {
                const winX = cIdx * bayW + bayW * 0.20;
                const winW = bayW * 0.60;

                // Window stone lintel
                ctx.fillStyle = '#e8ded0';
                ctx.fillRect(winX - 2, winY - 4, winW + 4, 4);

                // Dark outer frame
                ctx.fillStyle = '#161311';
                ctx.fillRect(winX - 1, winY, winW + 2, winH);

                // Upper shadow in pane
                ctx.fillStyle = 'rgba(0,0,0,0.48)';
                ctx.fillRect(winX, winY, winW, 4);

                // Window pane glass
                const isLit = (Math.sin(r * 17.1 + cIdx * 31.7) > -0.15);
                const isWarm = (Math.sin(r * 5.3 + cIdx * 11.2) > -0.3);

                if (isLit) {
                    const glowCol = isWarm ? (glowHex || '#ffdf88') : '#d8ecff';
                    ctx.fillStyle = glowCol;
                    ctx.fillRect(winX + 1, winY + 2, winW - 2, winH - 3);

                    // Venetian blinds
                    if (Math.sin(r * 9.2 + cIdx * 7.1) > 0.1) {
                        const blindPct = 0.3 + (Math.sin(r * 4.1 + cIdx) * 0.3 + 0.3) * 0.4;
                        ctx.fillStyle = 'rgba(35, 28, 20, 0.55)';
                        for (let by = winY + 3; by < winY + winH * blindPct; by += 4) {
                            ctx.fillRect(winX + 1, by, winW - 2, 2);
                        }
                    }
                } else {
                    const gGrad = ctx.createLinearGradient(0, winY, 0, winY + winH);
                    gGrad.addColorStop(0, '#222d3d');
                    gGrad.addColorStop(1, '#0e1218');
                    ctx.fillStyle = gGrad;
                    ctx.fillRect(winX + 1, winY + 2, winW - 2, winH - 3);
                }

                // Mullion divider cross
                ctx.strokeStyle = '#181512';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(winX + winW / 2, winY + 2);
                ctx.lineTo(winX + winW / 2, winY + winH - 1);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(winX + 1, winY + winH * 0.42);
                ctx.lineTo(winX + winW - 1, winY + winH * 0.42);
                ctx.stroke();

                // Projecting stone sill
                ctx.fillStyle = '#f0e6d6';
                ctx.fillRect(winX - 3, winY + winH - 1, winW + 6, 4);
                ctx.fillStyle = 'rgba(0,0,0,0.3)';
                ctx.fillRect(winX - 3, winY + winH + 3, winW + 6, 2);
            }
        }

        // Ground Floor Storefront
        const gfY = (rows - 1) * floorH;
        const gfH = floorH;

        // Fascia band
        ctx.fillStyle = '#1e1a16';
        ctx.fillRect(0, gfY, W, 8);
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.fillRect(0, gfY, W, 2);

        // Base kickplate
        ctx.fillStyle = '#161310';
        ctx.fillRect(0, H - 14, W, 14);

        // Storefront display windows
        const numStoreWindows = Math.max(2, cols);
        const swWidth = W / numStoreWindows;
        for (let si = 0; si < numStoreWindows; si++) {
            const sx = si * swWidth + 6;
            const swW = swWidth - 12;
            const sy = gfY + 12;
            const swH = gfH - 28;

            ctx.fillStyle = '#161310';
            ctx.fillRect(sx - 1, sy - 1, swW + 2, swH + 2);

            const sGrad = ctx.createLinearGradient(0, sy, 0, sy + swH);
            sGrad.addColorStop(0, '#fff4cc');
            sGrad.addColorStop(0.65, '#fcd783');
            sGrad.addColorStop(1, '#4e3818');
            ctx.fillStyle = sGrad;
            ctx.fillRect(sx, sy, swW, swH);

            ctx.strokeStyle = '#221c16';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(sx, sy + swH * 0.28);
            ctx.lineTo(sx + swW, sy + swH * 0.28);
            ctx.stroke();

            ctx.fillStyle = 'rgba(38, 26, 16, 0.42)';
            ctx.fillRect(sx + swW * 0.15, sy + swH * 0.55, swW * 0.7, swH * 0.45);
        }

        const tex = new THREE.CanvasTexture(c);
        facadeTexCache[key] = tex;
        return tex;
    }

    function makeWindowTex(w, h, color, glowColor) {
        return makeRealisticFacadeTexture(w, h, color, color, glowColor, 'brick');
    }

    function makeSignTex(text, bg, fg, font='bold 42px Arial') {
        const c = document.createElement('canvas'); c.width = 512; c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = bg; ctx.fillRect(0,0,512,128);
        ctx.strokeStyle = fg; ctx.lineWidth=4; ctx.strokeRect(4,4,504,120);
        ctx.fillStyle = fg; ctx.font = font; ctx.textAlign='center'; ctx.textBaseline='middle';
        ctx.fillText(text, 256, 66);
        return new THREE.CanvasTexture(c);
    }

    function makeRoofTexture() {
        const key = 'roof_tar_gravel';
        if (facadeTexCache[key]) return facadeTexCache[key];
        const c = document.createElement('canvas'); c.width = 256; c.height = 256;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#23201d';
        ctx.fillRect(0, 0, 256, 256);
        // Tar seams
        ctx.strokeStyle = '#141210';
        ctx.lineWidth = 4;
        ctx.strokeRect(6, 6, 244, 244);
        ctx.beginPath(); ctx.moveTo(128, 6); ctx.lineTo(128, 250); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(6, 128); ctx.lineTo(250, 128); ctx.stroke();
        // Gravel noise
        for (let i = 0; i < 600; i++) {
            const rx = Math.random() * 256, ry = Math.random() * 256;
            ctx.fillStyle = Math.random() > 0.5 ? '#332e29' : '#161412';
            ctx.fillRect(rx, ry, 2, 2);
        }
        const tex = new THREE.CanvasTexture(c);
        facadeTexCache[key] = tex;
        return tex;
    }

    function makeRealisticAsphaltTexture() {
        const key = 'asphalt_gta5_v2';
        if (facadeTexCache[key]) return facadeTexCache[key];
        const c = document.createElement('canvas'); c.width = 512; c.height = 512;
        const ctx = c.getContext('2d');
        // Rich deep slate charcoal asphalt with crisp contrast
        ctx.fillStyle = '#181a1f';
        ctx.fillRect(0, 0, 512, 512);

        // Micro-aggregate grit / stone noise
        for (let i = 0; i < 5000; i++) {
            const rx = Math.random() * 512, ry = Math.random() * 512;
            const rSize = Math.random() < 0.85 ? 1 : 2;
            const lum = 18 + Math.floor(Math.random() * 32);
            ctx.fillStyle = `rgb(${lum}, ${lum + 2}, ${lum + 5})`;
            ctx.fillRect(rx, ry, rSize, rSize);
        }

        // Longitudinal aggregate grain & tire roller streaks
        ctx.fillStyle = 'rgba(10, 12, 16, 0.35)';
        for (let i = 0; i < 35; i++) {
            const y = Math.random() * 512;
            ctx.fillRect(0, y, 512, 3 + Math.random() * 7);
        }

        // Subtle road oil sheen patches
        for (let i = 0; i < 8; i++) {
            const ox = Math.random() * 512, oy = Math.random() * 512;
            const rad = 14 + Math.random() * 24;
            const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, rad);
            g.addColorStop(0, 'rgba(8, 10, 14, 0.45)');
            g.addColorStop(1, 'rgba(8, 10, 14, 0.0)');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(ox, oy, rad, 0, Math.PI * 2); ctx.fill();
        }

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(12, 12);
        facadeTexCache[key] = tex;
        return tex;
    }

    function makeSidewalkTexture() {
        const key = 'sidewalk_paving_v2';
        if (facadeTexCache[key]) return facadeTexCache[key];
        const c = document.createElement('canvas'); c.width = 256; c.height = 256;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#6a655e';
        ctx.fillRect(0, 0, 256, 256);
        // Concrete tile grid with dark contrast seams
        ctx.strokeStyle = '#36322b';
        ctx.lineWidth = 3;
        for (let i = 0; i <= 256; i += 64) {
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
        }
        // Micro bevel on paving slabs
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        for (let i = 2; i <= 256; i += 64) {
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
        }
        for (let i = 0; i < 500; i++) {
            const rx = Math.random() * 256, ry = Math.random() * 256;
            ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.14)';
            ctx.fillRect(rx, ry, 2, 2);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(8, 8);
        facadeTexCache[key] = tex;
        return tex;
    }

    function makeSunsetSkyTexture() {
        const key = 'sky_sunset_gta_v2';
        if (facadeTexCache[key]) return facadeTexCache[key];
        const c = document.createElement('canvas'); c.width = 512; c.height = 512;
        const ctx = c.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0.0, '#0f1724');  // deep contrast dusk navy at zenith
        grad.addColorStop(0.32, '#28364e'); // rich twilight blue
        grad.addColorStop(0.58, '#644252'); // dusky rose / mauve
        grad.addColorStop(0.76, '#b6522c'); // rich saturated sunset amber
        grad.addColorStop(0.90, '#e0723a'); // glowing horizon peach
        grad.addColorStop(1.0, '#f29550');  // warm sunset gold at ground
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 512);
        const tex = new THREE.CanvasTexture(c);
        facadeTexCache[key] = tex;
        return tex;
    }

    function makeRoadTex() {
        return makeRealisticAsphaltTexture();
    }

    // ── Generic helpers ────────────────────────────────────────────────────
    function addBox(w, h, d, color, x, y, z, collide=true, tag=null, emissive=0x000000) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat(color, emissive));
        mesh.position.set(x,y,z);
        mesh.castShadow = true; mesh.receiveShadow = true;
        scene.add(mesh);
        if (collide && h > 0.6) worldColliders.push({ minX:x-w/2, maxX:x+w/2, minZ:z-d/2, maxZ:z+d/2, maxY:y+h/2, id:tag });
        return mesh;
    }

    function addZone(id, label, x, z, radius=2.6, color=0xffc878) {
        const geo = new THREE.TorusGeometry(radius, 0.08, 6, 32);
        const ring = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent:true, opacity:0.65 }));
        ring.rotation.x = -Math.PI/2; ring.position.set(x,0.06,z);

        const fill = new THREE.Mesh(new THREE.CircleGeometry(radius-0.1, 32),
            new THREE.MeshBasicMaterial({ color, transparent:true, opacity:0.08, side:THREE.DoubleSide }));
        fill.rotation.x = -Math.PI/2; fill.position.set(x,0.05,z);

        const g = new THREE.Group(); g.position.set(x,0,z);
        ring.position.set(0,0.06,0); fill.position.set(0,0.05,0);
        g.add(ring, fill);
        g.userData = { interaction:id, label, baseRadius:radius, active:true };
        scene.add(g); interactables.push(g);
        return g;
    }

    // ── Building factory ───────────────────────────────────────────────────
    function buildBlock(x, z, w, d, h, baseColor, accentColor, windowGlow, label=null) {
        // Auto-detect architectural style
        let style = 'brick';
        if (label === 'hq_building' || label === 'crestwood_villa') style = 'commercial_stone';
        else if (label === 'saffron' || label === 'market' || label === 'pharmacy') style = 'restaurant_bodega';
        else if (label === 'tech' || label === 'substation') style = 'modern_glass';
        else if (label === 'alley1' || label === 'alley2') style = 'brick';
        else if (baseColor > 0x656565) style = 'commercial_stone';

        const rows = Math.max(2, Math.floor(h / 3.0));
        const fColsZ = Math.max(2, Math.floor(w / 3.0));
        const fColsX = Math.max(2, Math.floor(d / 3.0));

        const texZ = makeRealisticFacadeTexture(fColsZ, rows, baseColor, accentColor, windowGlow, style);
        const texX = makeRealisticFacadeTexture(fColsX, rows, baseColor, accentColor, windowGlow, style);
        const texRoof = makeRoofTexture();

        const matZ = new THREE.MeshStandardMaterial({ map: texZ, roughness: 0.82, metalness: 0.08 });
        const matX = new THREE.MeshStandardMaterial({ map: texX, roughness: 0.82, metalness: 0.08 });
        const matRoof = new THREE.MeshStandardMaterial({ map: texRoof, roughness: 0.94, metalness: 0.04 });
        const matBottom = new THREE.MeshBasicMaterial({ color: 0x111111 });

        // Solid 3D Box with properly mapped multi-materials:
        // Order: [+X (East), -X (West), +Y (Roof), -Y (Bottom), +Z (South), -Z (North)]
        const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [
            matX, matX, matRoof, matBottom, matZ, matZ
        ]);
        base.position.set(x, h / 2, z);
        base.castShadow = true;
        base.receiveShadow = true;
        scene.add(base);
        worldColliders.push({ minX: x - w/2, maxX: x + w/2, minZ: z - d/2, maxZ: z + d/2, maxY: h, id: label });

        // 3D Architectural Belt Courses / Stringcourses between floors
        if (w >= 6 && d >= 6) {
            const floorH = h / rows;
            for (let r = 1; r < rows; r++) {
                const beltY = r * floorH;
                const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.25, 0.22, d + 0.25), mat(accentColor));
                belt.position.set(x, beltY, z);
                scene.add(belt);
            }
        }

        // Storefront Awning & Entrance Light on road-facing side
        if (w >= 10 && d >= 8 && h >= 6 && label !== 'crestwood_villa') {
            const frontNz = z <= 0 ? 1 : -1;
            const awnW = Math.min(w * 0.72, 14);
            const awn = new THREE.Mesh(new THREE.BoxGeometry(awnW, 0.12, 1.6), mat(accentColor));
            awn.position.set(x, 3.2, z + frontNz * (d/2 + 0.8));
            awn.rotation.x = frontNz * 0.22;
            scene.add(awn);

            // Awning support struts
            [[-awnW*0.45], [awnW*0.45]].forEach(([dx]) => {
                const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.2), mat(0x222222));
                strut.position.set(x + dx, 3.4, z + frontNz * (d/2 + 0.6));
                strut.rotation.x = frontNz * -0.45;
                scene.add(strut);
            });

            // Entrance door frame under awning
            const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.7, 0.12), mat(0x1a1614));
            doorFrame.position.set(x, 1.35, z + frontNz * (d/2 + 0.06));
            scene.add(doorFrame);

            // Warm door sconce light (point light only on key quest hubs for high FPS)
            const sconce = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25),
                new THREE.MeshStandardMaterial({ color: 0xffe890, emissive: 0xffe890, emissiveIntensity: 1.2 }));
            sconce.position.set(x, 2.9, z + frontNz * (d/2 + 0.2));
            scene.add(sconce);
            if (label === 'hq_building' || label === 'saffron' || label === 'block7') {
                const doorLight = new THREE.PointLight(0xffdd80, 0.65, 7);
                doorLight.position.set(x, 2.8, z + frontNz * (d/2 + 0.4));
                scene.add(doorLight);
            }
        }

        // 3D Rooftop Parapet Wall (flush with the solid roof perimeter)
        const pHeight = 0.75;
        const pThick = 0.28;
        if (w >= 8 && d >= 8) {
            // N & S parapet walls
            [[-1], [1]].forEach(([pz]) => {
                const pw = new THREE.Mesh(new THREE.BoxGeometry(w, pHeight, pThick), mat(accentColor));
                pw.position.set(x, h + pHeight / 2, z + pz * (d/2 - pThick/2));
                scene.add(pw);
            });
            // E & W parapet walls
            [[-1], [1]].forEach(([px]) => {
                const pw = new THREE.Mesh(new THREE.BoxGeometry(pThick, pHeight, d - pThick * 2), mat(accentColor));
                pw.position.set(x + px * (w/2 - pThick/2), h + pHeight / 2, z);
                scene.add(pw);
            });
            // 4 Corner pillars
            [[-1,-1], [-1,1], [1,-1], [1,1]].forEach(([px, pz]) => {
                const pillar = new THREE.Mesh(new THREE.BoxGeometry(pThick * 1.4, pHeight * 1.2, pThick * 1.4), mat(accentColor));
                pillar.position.set(x + px * (w/2 - pThick/2), h + (pHeight * 1.2) / 2, z + pz * (d/2 - pThick/2));
                pillar.castShadow = true; scene.add(pillar);
            });
        }

        // Setback Tower Crown (for Tall Buildings h >= 10)
        if (h >= 10 && w >= 16 && d >= 14) {
            const sb = new THREE.Mesh(new THREE.BoxGeometry(w * 0.80, 2.4, d * 0.80), mat(accentColor));
            sb.position.set(x, h + pHeight + 1.2, z);
            sb.castShadow = true; scene.add(sb);
            const sbCornice = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.32, d * 0.84), mat(baseColor));
            sbCornice.position.set(x, h + pHeight + 2.5, z);
            scene.add(sbCornice);
        }

        // Rooftop Infrastructure Equipment
        if (h >= 7 && w >= 10 && d >= 10) {
            // 1. Stairwell Access Penthouse (Bulkhead)
            const ph = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.2, 3.0), mat(0x35312e));
            ph.position.set(x - w * 0.22, h + pHeight + 1.1, z - d * 0.18);
            ph.castShadow = true; scene.add(ph);
            // Steel exit door
            const phDoor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.06), mat(0x505560));
            phDoor.position.set(x - w * 0.22, h + pHeight + 0.85, z - d * 0.18 + 1.53);
            scene.add(phDoor);

            // 2. Commercial HVAC Chiller Unit
            const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 1.8), mat(0x6a7280));
            hvac.position.set(x + w * 0.2, h + pHeight + 0.65, z + d * 0.15);
            hvac.castShadow = true; scene.add(hvac);
            // Circular fan grilles on top
            [[-0.6], [0.6]].forEach(([fx]) => {
                const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.08, 12), mat(0x282c34));
                fan.position.set(x + w * 0.2 + fx, h + pHeight + 1.34, z + d * 0.15);
                scene.add(fan);
            });

            // 3. Water Tower (for Buildings h >= 8.5)
            if (h >= 8.5) {
                const wtBaseY = h + pHeight;
                [[-0.8, -0.8], [-0.8, 0.8], [0.8, -0.8], [0.8, 0.8]].forEach(([lx, lz]) => {
                    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), mat(0x2d3238));
                    leg.position.set(x + w * 0.22 + lx, wtBaseY + 1.1, z - d * 0.22 + lz);
                    scene.add(leg);
                });
                const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.0, 14), mat(0x6e5238));
                tank.position.set(x + w * 0.22, wtBaseY + 2.2 + 1.0, z - d * 0.22);
                tank.castShadow = true; scene.add(tank);
                const cone = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.85, 14), mat(0x483522));
                cone.position.set(x + w * 0.22, wtBaseY + 2.2 + 2.0 + 0.42, z - d * 0.22);
                scene.add(cone);
            }

            // 4. Communication Antenna Mast with Pulsing Aviation Beacon
            if (h >= 9) {
                const antH = Math.min(h * 0.8, 9.5);
                const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.12, antH, 6), mat(0x88909c));
                const antY = h + pHeight + antH / 2;
                ant.position.set(x, antY, z);
                scene.add(ant);
                const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8),
                    new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff0000, emissiveIntensity: 1.5 }));
                beacon.position.set(x, h + pHeight + antH, z);
                scene.add(beacon);
                if (worldRefs.antennaBeacons) {
                    worldRefs.antennaBeacons.push({ mesh: beacon });
                }
            }

            // 5. Satellite Dish
            const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.12, 0.15, 12), mat(0xd0d5dd));
            dish.rotation.x = 0.55;
            dish.rotation.y = 0.35;
            dish.position.set(x - w * 0.15, h + pHeight + 0.8, z + d * 0.22);
            scene.add(dish);
            const dishPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 6), mat(0x353840));
            dishPole.position.set(x - w * 0.15, h + pHeight + 0.4, z + d * 0.22);
            scene.add(dishPole);
        }

        // 3D Fire Escape on Side Facade (for Brick & Apartment Buildings)
        if ((style === 'brick' || label === 'block7' || label === 'cafe_bld' || label === 'alley1' || label === 'alley2') && h >= 7 && d >= 12) {
            const sideX = x + w / 2 + 0.8;
            const floorH = h / rows;
            for (let fl = 1; fl < rows; fl++) {
                const py = fl * floorH;
                const plat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 2.6), mat(0x1a1a1a));
                plat.position.set(sideX, py, z);
                plat.castShadow = true; scene.add(plat);
                const rail = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.05), mat(0x181818));
                rail.position.set(sideX, py + 0.35, z + 1.28);
                scene.add(rail);
                const rail2 = rail.clone();
                rail2.position.set(sideX, py + 0.35, z - 1.28);
                scene.add(rail2);
                const railOuter = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.65, 2.6), mat(0x181818));
                railOuter.position.set(sideX + 0.72, py + 0.35, z);
                scene.add(railOuter);
                if (fl < rows - 1) {
                    const lad = new THREE.Mesh(new THREE.BoxGeometry(0.28, floorH * 1.15, 0.08), mat(0x161616));
                    lad.position.set(sideX + 0.4, py + floorH / 2, z - 0.7);
                    lad.rotation.z = 0.22;
                    scene.add(lad);
                }
            }
        }

        return base;
    }

    // ── Neon sign factory ──────────────────────────────────────────────────
    function addNeonSign(text, bgColor, textColor, x, y, z, rotY=0, w=10, h=2.4, glowColor=null) {
        const tex = makeSignTex(text, bgColor, textColor);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ map:tex, side:THREE.DoubleSide }));
        sign.position.set(x,y,z); sign.rotation.y = rotY;
        scene.add(sign); worldRefs.neonSigns.push(sign);

        if (glowColor !== null && (text.includes('SWIFTDROP') || text.includes('SAFFRON') || text.includes('BLOCK 7'))) {
            const glow = new THREE.PointLight(glowColor, 0.85, 10);
            glow.position.set(x, y, z + (rotY===0 ? 0.6 : 0));
            scene.add(glow); worldRefs.neonSigns.push(glow);
        }
        return sign;
    }

    // ── Street Lamp factory ────────────────────────────────────────────────
    function addLamp(x, z) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.12,5,6), mat(0x2a2d33));
        pole.position.set(x,2.5,z); scene.add(pole);

        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4,0.1,0.1), mat(0x2a2d33));
        arm.position.set(x+0.7,5.1,z); scene.add(arm);

        const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.22,0.22,0.35,8),
            new THREE.MeshStandardMaterial({ color:0xffe8a0, emissive:0xffe8a0, emissiveIntensity:1.0 }));
        bulb.position.set(x+1.3,5.0,z); scene.add(bulb);

        const pLight = new THREE.PointLight(0xffcb7a, 1.4, 20, 2);
        pLight.position.set(x+1.3,4.8,z);
        pLight.visible = false; // Initially inactive during daytime
        scene.add(pLight);
        lamps.push({ bulb, light: pLight, basePulse: Math.random()*Math.PI*2 });
    }

    // ── Vegetation ─────────────────────────────────────────────────────────
    function addTree(x, z, h=5) {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.22,h*0.45,6), mat(0x4a3728));
        trunk.position.set(x, h*0.225, z); scene.add(trunk);
        // Canopy — 2 offset spheres for depth
        [0,0.9].forEach((dy,i) => {
            const r = h * (i===0 ? 0.28 : 0.22);
            const canopy = new THREE.Mesh(new THREE.IcosahedronGeometry(r,0),
                mat(i===0 ? 0x2d5a27 : 0x3d7a35));
            canopy.position.set(x + (i===0?0:0.3), h*0.45 + dy, z + (i===0?0:-0.2));
            if (i === 0) canopy.castShadow = true;
            scene.add(canopy);
        });
    }

    function addBench(x,z,ry=0) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(2.4,0.14,0.7), mat(0x7a5c40));
        seat.position.set(x,0.72,z); seat.rotation.y=ry; scene.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(2.4,0.6,0.1), mat(0x7a5c40));
        back.position.set(x,1.1,z+(Math.cos(ry)*0.3)); back.rotation.y=ry; scene.add(back);
        [[-0.9],[0.9]].forEach(([dx]) => {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1,0.7,0.6), mat(0x2d2d2d));
            leg.position.set(x+dx*Math.cos(ry),0.35,z+dx*Math.sin(ry)); leg.rotation.y=ry; scene.add(leg);
        });
    }

    function addTrashCan(x,z) {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22,0.18,0.9,8), mat(0x2a4a2a));
        body.position.set(x,0.45,z); scene.add(body);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.24,0.24,0.08,8), mat(0x1a3a1a));
        lid.position.set(x,0.94,z); scene.add(lid);
    }

    function addVendingMachine(x,z,ry=0) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.8,1.9,0.5), mat(0x1a2a4a));
        body.position.set(x,0.95,z); body.rotation.y=ry; body.castShadow=true; scene.add(body);
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.5,0.6),
            new THREE.MeshStandardMaterial({ color:0x44aaff, emissive:0x224488, emissiveIntensity:0.8 }));
        screen.position.set(x, 1.1, z + (Math.cos(ry)*0.26)); screen.rotation.y=ry; scene.add(screen);
        const pLight = new THREE.PointLight(0x4488ff, 0.6, 5);
        pLight.position.set(x,1.2,z); scene.add(pLight);
    }

    // ── Road system (GTA V Style with Double Center Lines & Crisp Edge Markings) ──
    function createRoads() {
        const asphaltTex = makeRealisticAsphaltTexture();
        const asphaltMat = new THREE.MeshLambertMaterial({ map: asphaltTex });

        const sidewalkTex = makeSidewalkTexture();
        const swMat = new THREE.MeshLambertMaterial({ map: sidewalkTex });

        const curbMat = mat(0x8a857e, 0x000000, 0.9);

        // Continuous road tarmac definitions: [w, h, d, x, y, z]
        const roadDefs = [
            // Main East-West Boulevard (width 18, z=0)
            [WORLD_SIZE, 0.08, 18, 0, 0.04, 0],
            // Secondary North East-West Avenue (width 14, z=-72)
            [WORLD_SIZE, 0.08, 14, 0, 0.04, -72],
            // Secondary South East-West Avenue (width 14, z=72)
            [WORLD_SIZE, 0.08, 14, 0, 0.04, 72],
            // West North-South Avenue (width 14, x=-72)
            [14, 0.08, WORLD_SIZE, -72, 0.04, 0],
            // East North-South Avenue (width 14, x=72)
            [14, 0.08, WORLD_SIZE, 72, 0.04, 0],
            // SwiftDrop HQ Paved Entry Bay (x=0, from Main Ave z=-9 to HQ apron z=-24)
            [18, 0.08, 22, 0, 0.04, -13],
            // Civic Promenade (x=0, from Main Ave z=9 to Plaza apron z=88)
            [18, 0.08, 80, 0, 0.04, 49]
        ];

        roadDefs.forEach(([w, h, d, x, y, z]) => {
            const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), asphaltMat);
            m.position.set(x, y, z);
            m.receiveShadow = true;
            scene.add(m);
        });

        // ── Road Linework & Curbs Structured by Clear Intersection Segments ──
        const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const yellowMat = new THREE.MeshBasicMaterial({ color: 0xffbe1a });
        const centerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

        function addCurbSeg(x, z, w, d) {
            const curb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d), curbMat);
            curb.position.set(x, 0.11, z);
            curb.castShadow = true; curb.receiveShadow = true;
            scene.add(curb);
        }

        function addLineSeg(x, z, w, d, lineMaterial = edgeMat) {
            const line = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), lineMaterial);
            line.position.set(x, 0.055, z);
            scene.add(line);
        }

        // 1. Main Boulevard (z = 0, width 18). Shoulders at z = ±9.0.
        // Intersections: West Ave at x=-72 ([-79,-65]), Center at x=0 ([-9,9]), East Ave at x=72 ([65,79]).
        const mainXSegs = [
            { x: -114.5, len: 71 }, // -150 to -79
            { x: -37.0,  len: 56 }, // -65 to -9
            { x: 37.0,   len: 56 }, // 9 to 65
            { x: 114.5,  len: 71 }  // 79 to 150
        ];
        mainXSegs.forEach(seg => {
            // Raised curbs on north and south shoulders
            addCurbSeg(seg.x, -9.18, seg.len, 0.36);
            addCurbSeg(seg.x, 9.18, seg.len, 0.36);
            // Solid white edge lines (inside shoulder)
            addLineSeg(seg.x, -8.45, seg.len, 0.20, edgeMat);
            addLineSeg(seg.x, 8.45, seg.len, 0.20, edgeMat);
            // Double solid yellow center divider
            addLineSeg(seg.x, -0.18, seg.len, 0.14, yellowMat);
            addLineSeg(seg.x, 0.18, seg.len, 0.14, yellowMat);
            // Dashed white lane division for 4-lane boulevard
            const numDashes = Math.floor(seg.len / 5);
            for (let d = 0; d < numDashes; d++) {
                const dx = seg.x - seg.len / 2 + d * 5 + 2.5;
                addLineSeg(dx, -4.5, 2.4, 0.14, centerMat);
                addLineSeg(dx, 4.5, 2.4, 0.14, centerMat);
            }
        });

        // 2. North Avenue (z = -72, width 14). Shoulders at z = -79.0 and z = -65.0.
        // Intersections: West Ave ([-79,-65]) and East Ave ([65,79]).
        const sideXSegs = [
            { x: -114.5, len: 71 }, // -150 to -79
            { x: 0.0,    len: 130 },// -65 to 65
            { x: 114.5,  len: 71 }  // 79 to 150
        ];
        sideXSegs.forEach(seg => {
            // North Ave curbs & lines
            addCurbSeg(seg.x, -79.18, seg.len, 0.36);
            addCurbSeg(seg.x, -64.82, seg.len, 0.36);
            addLineSeg(seg.x, -78.45, seg.len, 0.20, edgeMat);
            addLineSeg(seg.x, -65.55, seg.len, 0.20, edgeMat);
            addLineSeg(seg.x, -72.18, seg.len, 0.14, yellowMat);
            addLineSeg(seg.x, -71.82, seg.len, 0.14, yellowMat);

            // South Ave curbs & lines
            addCurbSeg(seg.x, 64.82, seg.len, 0.36);
            addCurbSeg(seg.x, 79.18, seg.len, 0.36);
            addLineSeg(seg.x, 65.55, seg.len, 0.20, edgeMat);
            addLineSeg(seg.x, 78.45, seg.len, 0.20, edgeMat);
            addLineSeg(seg.x, 71.82, seg.len, 0.14, yellowMat);
            addLineSeg(seg.x, 72.18, seg.len, 0.14, yellowMat);
        });

        // 3. West & East Avenues (x = -72 and x = 72, width 14).
        // Intersections: North Ave ([-79,-65]), Main Ave ([-9,9]), South Ave ([65,79]).
        const sideZSegs = [
            { z: -114.5, len: 71 }, // -150 to -79
            { z: -37.0,  len: 56 }, // -65 to -9
            { z: 37.0,   len: 56 }, // 9 to 65
            { z: 114.5,  len: 71 }  // 79 to 150
        ];
        sideZSegs.forEach(seg => {
            // West Ave curbs & lines
            addCurbSeg(-79.18, seg.z, 0.36, seg.len);
            addCurbSeg(-64.82, seg.z, 0.36, seg.len);
            addLineSeg(-78.45, seg.z, 0.20, seg.len, edgeMat);
            addLineSeg(-65.55, seg.z, 0.20, seg.len, edgeMat);
            addLineSeg(-72.18, seg.z, 0.14, seg.len, yellowMat);
            addLineSeg(-71.82, seg.z, 0.14, seg.len, yellowMat);

            // East Ave curbs & lines
            addCurbSeg(64.82, seg.z, 0.36, seg.len);
            addCurbSeg(79.18, seg.z, 0.36, seg.len);
            addLineSeg(65.55, seg.z, 0.20, seg.len, edgeMat);
            addLineSeg(78.45, seg.z, 0.20, seg.len, edgeMat);
            addLineSeg(71.82, seg.z, 0.14, seg.len, yellowMat);
            addLineSeg(72.18, seg.z, 0.14, seg.len, yellowMat);
        });

        // ── Pedestrian Zebra Crosswalks at Major Intersections ──
        const crosswalkMat = new THREE.MeshBasicMaterial({ color: 0xf2f4f8 });
        const crossings = [
            // Center Intersection (x=0, z=0)
            [0, -10.5, 'x', 14, 2.6],
            [0, 10.5, 'x', 14, 2.6],
            [-10.5, 0, 'z', 2.6, 14],
            [10.5, 0, 'z', 2.6, 14],
            // West Intersection (x=-72, z=0)
            [-72, -10.5, 'x', 12, 2.6],
            [-72, 10.5, 'x', 12, 2.6],
            [-80.5, 0, 'z', 2.6, 14],
            [-63.5, 0, 'z', 2.6, 14],
            // East Intersection (x=72, z=0)
            [72, -10.5, 'x', 12, 2.6],
            [72, 10.5, 'x', 12, 2.6],
            [63.5, 0, 'z', 2.6, 14],
            [80.5, 0, 'z', 2.6, 14],
            // Perimeter Corners
            [-72, -63.5, 'x', 12, 2.6],
            [-63.5, -72, 'z', 2.6, 12],
            [72, -63.5, 'x', 12, 2.6],
            [63.5, -72, 'z', 2.6, 12],
            [-72, 63.5, 'x', 12, 2.6],
            [-63.5, 72, 'z', 2.6, 12],
            [72, 63.5, 'x', 12, 2.6],
            [63.5, 72, 'z', 2.6, 12],
        ];
        crossings.forEach(([cx, cz, cAxis, cw, cd]) => {
            const numBars = 6;
            const step = (cAxis === 'x' ? cw : cd) / numBars;
            for (let b = 0; b < numBars; b++) {
                const bar = new THREE.Mesh(
                    new THREE.BoxGeometry(cAxis === 'x' ? step * 0.58 : 0.65, 0.07, cAxis === 'x' ? 0.65 : step * 0.58),
                    crosswalkMat
                );
                const bx = cAxis === 'x' ? (cx - cw/2 + b * step + step/2) : cx;
                const bz = cAxis === 'x' ? cz : (cz - cd/2 + b * step + step/2);
                bar.position.set(bx, 0.056, bz);
                scene.add(bar);
            }
        });

        // ── Sidewalks with Paver Texture ──
        [
            [WORLD_SIZE, 0.12, 7.5, 0, 0.06, -13.2],
            [WORLD_SIZE, 0.12, 7.5, 0, 0.06, 13.2],
            [7.5, 0.12, WORLD_SIZE, -13.2, 0.06, 0],
            [7.5, 0.12, WORLD_SIZE, 13.2, 0.06, 0],
        ].forEach(([w, h, d, x, y, z]) => {
            const sw = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), swMat);
            sw.position.set(x, y, z);
            sw.receiveShadow = true;
            scene.add(sw);
        });

        // ── Wet Puddles (High-contrast reflective sheen planes) ──
        const puddleMat = new THREE.MeshStandardMaterial({
            color: 0x223040,
            roughness: 0.06,
            metalness: 0.88,
            transparent: true,
            opacity: 0.65
        });
        [[0,0],[68,0],[-68,0],[0,68],[0,-68],[-72,-72],[72,-72],[-72,72],[72,72]].forEach(([px,pz]) => {
            const p = new THREE.Mesh(new THREE.CircleGeometry(3 + Math.random()*2, 14), puddleMat);
            p.rotation.x = -Math.PI/2;
            p.position.set(px + Math.random()*3-1.5, 0.062, pz + Math.random()*3-1.5);
            scene.add(p);
        });

        // ── Roadside Grass & Lush Countryside Trees (Matching Screenshot 2!) ──
        createRoadsideVegetation();
    }

    function createRoadsideVegetation() {
        const pineMat1 = mat(0x284a22);
        const pineMat2 = mat(0x355e2d);
        const trunkMat = mat(0x4a3625);
        const bushMat = mat(0x3a5c28);
        const grassMat = mat(0x446830, 0x000000, 0.95);

        // Green grassy verges along outer borders
        [
            [WORLD_SIZE, 0.15, 38, 0, 0.05, -140],
            [WORLD_SIZE, 0.15, 38, 0, 0.05, 140],
            [38, 0.15, WORLD_SIZE, -140, 0.05, 0],
            [38, 0.15, WORLD_SIZE, 140, 0.05, 0],
        ].forEach(([w, h, d, x, y, z]) => {
            const grass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), grassMat);
            grass.position.set(x, y, z);
            grass.receiveShadow = true;
            scene.add(grass);
        });

        // Conifer / Pine trees along perimeter road shoulders (like Screenshot 2)
        const pineCoords = [
            [-130, -22], [-124, -32], [-135, -48], [-120, -62],
            [130, -22], [124, -32], [135, -48], [120, -62],
            [-130, 22], [-124, 32], [-135, 48], [-120, 62],
            [130, 22], [124, 32], [135, 48], [120, 62],
            [-22, -130], [-32, -124], [-48, -135], [-62, -120],
            [22, -130], [32, -124], [48, -135], [62, -120],
            [-22, 130], [-32, 124], [-48, 135], [-62, 120],
            [22, 130], [32, 124], [48, 135], [62, 120],
        ];

        pineCoords.forEach(([px, pz]) => {
            const pGroup = new THREE.Group();
            pGroup.position.set(px, 0, pz);
            const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.5, 6), trunkMat);
            tr.position.y = 1.25; pGroup.add(tr);
            [
                { y: 2.5, r: 1.8, h: 2.2, m: pineMat1 },
                { y: 3.8, r: 1.4, h: 2.0, m: pineMat2 },
                { y: 5.0, r: 0.9, h: 1.8, m: pineMat1 }
            ].forEach(tier => {
                const c = new THREE.Mesh(new THREE.ConeGeometry(tier.r, tier.h, 7), tier.m);
                c.position.y = tier.y; pGroup.add(c);
            });
            scene.add(pGroup);
        });

        // Roadside bushes / shrubs
        for (let i = -110; i <= 110; i += 28) {
            if (Math.abs(i) > 16) {
                const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), bushMat);
                bush.position.set(i + (Math.sin(i)*2), 0.55, -18.5);
                bush.castShadow = true; scene.add(bush);
                const bush2 = bush.clone();
                bush2.position.set(i + (Math.cos(i)*2), 0.55, 18.5);
                scene.add(bush2);
            }
        }
    }

    // ── City blocks with rich facades ──────────────────────────────────────
    function createLandmarks() {
        // ── 1. SWIFTDROP HQ ──
        buildBlock(0,-28, 28,22, 10, 0x3a4756, 0x2a3545, '#a8c8ff', 'hq_building');
        addNeonSign('SWIFTDROP DISPATCH', '#1a2535', '#f7b259', 0,8.6,-16.5, 0, 16, 2.8, 0xffa040);
        addZone('hq','SWIFTDROP DISPATCH (MARA)', 0,-14, 2.8, 0xffaa44);
        worldRefs.maraNpc = buildNpc(0x28557a, 0xd8b498, 'Mara'); worldRefs.maraNpc.position.set(3,-16.8); scene.add(worldRefs.maraNpc);

        // ── 2. SAFFRON FLAME KITCHEN ──
        buildBlock(36,-34, 18,14, 7, 0x8f4e39, 0x6b3220, '#ffb060', 'saffron');
        addNeonSign('🌶 SAFFRON FLAME', '#5c2012', '#ff9933', 36,5.6,-26.8, 0, 11, 2.2, 0xff6600);
        addZone('saffron_kitchen','SAFFRON FLAME KITCHEN', 32,-24, 2.5, 0xff7733);
        addBench(26,-28); addTrashCan(42,-28);

        // ── 3. VELVET CRUMB CAFE ──
        buildBlock(-36,-32, 16,14, 7, 0x735947, 0x523d30, '#ffe5be', 'cafe_bld');
        addNeonSign('VELVET CRUMB CAFE', '#3f2e22', '#ffe5be', -36,5.4,-24.8, 0, 11, 2.2, 0xffcc88);
        addZone('cafe','VELVET CRUMB CAFE', -34,-22, 2.5, 0xffd394);
        addBench(-42,-28, Math.PI/2); addVendingMachine(-28,-24);

        // ── 4. CORNERSTONE MARKET ──
        const mkt = buildBlock(-54,34, 18,14, 7, 0x5c6d58, 0x3d4d3a, '#d8f0c8', 'market');
        worldRefs.glitchableBuildings.push(mkt);
        addNeonSign('CORNERSTONE MARKET', '#2d3b2b', '#d8f0c8', -54,5.6,26.8, 0, 12, 2.2, 0x88cc66);
        addZone('market_grocer','CORNERSTONE MARKET', -54,24, 2.5, 0x99d98c);
        addTree(-48,30); addTree(-60,30); addBench(-54,20);

        // ── 5. CROSSROADS PHARMACY ──
        buildBlock(-28,52, 15,13, 7, 0x4f6870, 0x344852, '#aee6f5', 'pharmacy');
        addNeonSign('+ CROSSROADS RX', '#1c3842', '#aee6f5', -28,5.4,45.2, 0, 11, 2.2, 0x44ccff);
        addZone('pharmacy','CROSSROADS PHARMACY', -26,42, 2.5, 0x7bdff2);
        addTree(-20,56); addTrashCan(-34,46);

        // ── 6. BYTELANE DEPOT ──
        const tech = buildBlock(54,26, 18,14, 8, 0x434d5b, 0x2d3545, '#96e0ff', 'tech');
        worldRefs.glitchableBuildings.push(tech);
        addNeonSign('BYTELANE DEPOT', '#18202c', '#96e0ff', 54,6.2,18.8, 0, 11, 2.2, 0x4488ff);
        addZone('tech_hub','BYTELANE DEPOT', 54,18, 2.5, 0x70c1ff);
        addVendingMachine(62,20, Math.PI/2);

        // ── 7. NORTHLINE APPAREL ──
        buildBlock(28,55, 16,12, 7, 0x6b5862, 0x4a3a44, '#f7d4e6', 'atelier');
        addNeonSign('NORTHLINE APPAREL', '#382830', '#f7d4e6', 28,5.4,48.8, 0, 11, 2.2, 0xff88cc);
        addZone('atelier','NORTHLINE APPAREL', 28,46, 2.5, 0xf2b5d4);
        addTree(22,58); addBench(34,50);

        // ── 8. BLOCK 7 — APARTMENT 14B ──
        buildBlock(44,48, 18,16, 13, 0x695a4f, 0x473c34, '#ffe0b2', 'block7');
        addNeonSign('BLOCK 7 // APT 14B', '#2b2520', '#ffe0b2', 44,8.8,39.8, 0, 11, 2.4, 0xffaa44);
        addZone('block7','BLOCK 7 — APARTMENT 14B', 38,36, 2.6, 0xffd166);
        worldRefs.elenaNpc = buildNpc(0x9a7b5c, 0xdfb99a, 'Elena'); worldRefs.elenaNpc.position.set(40,0,39); scene.add(worldRefs.elenaNpc);
        worldRefs.duplicateNpc = buildNpc(0x9a7b5c, 0xdfb99a, 'Elena_DUP'); worldRefs.duplicateNpc.position.set(42.2,0,39); worldRefs.duplicateNpc.visible=false; scene.add(worldRefs.duplicateNpc);
        addBench(50,38); addTree(36,44);

        // ── 9. SHADY STREET BUYER ──
        worldRefs.vanceNpc = buildNpc(0x2a2420, 0xc8a382, 'Vance'); worldRefs.vanceNpc.position.set(27,0,12); scene.add(worldRefs.vanceNpc);
        addZone('shadyGuy','STREET BUYER (VANCE)', 26,12, 2.2, 0xff9f43);
        addTrashCan(24,16); addTrashCan(30,16);

        // ── 10. BRICK ALLEYWAY ──
        buildBlock(-42,-51, 8,20, 9, 0x453b37, 0x2f2824, '#888888', 'alley1');
        buildBlock(-24,-51, 8,20, 9, 0x453b37, 0x2f2824, '#888888', 'alley2');
        worldRefs.kaelenNpc = buildNpc(0x2e353d, 0xd4ad8e, 'Kaelen'); worldRefs.kaelenNpc.position.set(-33,0,-53); scene.add(worldRefs.kaelenNpc);
        addZone('alley','BACK ALLEY // KAELEN', -33,-47, 2.5, 0xa8dadc);

        // ── 11. CRESTWOOD HEIGHTS ──
        buildBlock(82,28, 4,4, 5.5, 0x7d7266, 0x5a5248, '#ffe0a0');
        buildBlock(82,40, 4,4, 5.5, 0x7d7266, 0x5a5248, '#ffe0a0');
        const gateArm = new THREE.Mesh(new THREE.BoxGeometry(0.4,0.3,10), mat(0xe63946, 0x880020));
        gateArm.position.set(82,1.5,34); scene.add(gateArm); worldRefs.crestwoodGateArm = gateArm;
        addNeonSign('CRESTWOOD HEIGHTS  ★4.20 MIN', '#232a30', '#ffd166', 82,5.8,34, Math.PI/2, 11, 2, 0xffcc44);
        addZone('crestwood_gate','CRESTWOOD SECURITY GATE', 78,34, 2.6, 0xffd166);
        // Villa inside Crestwood
        buildBlock(110,52, 24,18, 10, 0xd6cab8, 0xbfb09e, '#fff8e8');
        addNeonSign('HALE RESIDENCE', '#443d34', '#fff0d6', 110,7.8,42.8, 0, 10, 2.2, 0xffe8a0);
        addZone('crestwood_villa','HALE RESIDENCE (CRESTWOOD)', 104,40, 2.8, 0xf6bd60);
        addTree(100,48); addTree(118,48); addBench(104,46);

        // ── 12. RELAY SUBSTATION ──
        buildBlock(-96,-50, 20,18, 9, 0x3b4046, 0x252a30, '#f4a261');
        addNeonSign('CIVIC RELAY SUBSTATION', '#1e2226', '#f4a261', -96,7.4,-40.8, 0, 13, 2.4, 0xf4a261);
        addZone('substation','RELAY SUBSTATION / TERMINAL', -86,-40, 2.8, 0x90e0ef);

        // ── 13. CIVIC PLAZA ──
        const plazaGround = new THREE.Mesh(new THREE.CircleGeometry(14,32), mat(0x888070));
        plazaGround.rotation.x=-Math.PI/2; plazaGround.position.set(0,0.06,96); scene.add(plazaGround);
        addBox(5,1.5,5, 0x958c80, 0,0.75,96, true);
        addBox(1.2,4,1.2, 0xaaa090, 0,2.75,96, false);
        const nexusCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(3,0),
            new THREE.MeshStandardMaterial({ color:0x4ee1ff, emissive:0x004466, emissiveIntensity:0.6, wireframe:true }));
        nexusCrystal.position.set(0,8,96); nexusCrystal.visible=false; scene.add(nexusCrystal); worldRefs.nexusCrystal=nexusCrystal;
        addZone('civic_plaza','CIVIC PLAZA MONUMENT', 0,85, 3.2, 0x4ee1ff);
        addTree(-8,90); addTree(8,90); addTree(-8,102); addTree(8,102);
        addBench(-6,88); addBench(6,88);
    }

    // ── Filler city blocks ─────────────────────────────────────────────────
    function createFillerBlocks() {
        const configs = [
            [-18,-54, 10,12, 9, 0x6e6258, 0x524e4a, '#ccbbaa'],
            [18,-54, 12,14, 11, 0x5d646b, 0x454c52, '#aabbcc'],
            [-54,-56, 12,16, 13, 0x635c56, 0x4a4540, '#ccbbaa'],
            [58,-56, 10,10, 8, 0x666462, 0x4e4c4a, '#bbbbaa'],
            [-18,22, 10,10, 10, 0x6e6258, 0x524e4a, '#ccbbaa'],
            [-18,-20, 10,11, 8, 0x5d646b, 0x454c52, '#aabbcc'],
            [18,22, 10,8, 9, 0x6e6258, 0x524e4a, '#ccbbaa'],
            [18,-22, 10,12, 10, 0x5d646b, 0x454c52, '#aabbcc'],
            [-54,-18, 12,15, 11, 0x665e56, 0x4e4740, '#ccbbaa'],
            [-96,-16, 14,11, 9, 0x5a6066, 0x42484e, '#aabbcc'],
            [98,17, 14,10, 12, 0x666462, 0x4e4c4a, '#bbbbaa'],
            [-52,53, 12,13, 10, 0x5c6d58, 0x3d4d3a, '#ccddbb'],
            [52,53, 12,14, 11, 0x626462, 0x4a4c4a, '#bbccaa'],
            [-22,92, 12,10, 9, 0x6e6258, 0x524e4a, '#ccbbaa'],
            [22,92, 12,12, 10, 0x5d646b, 0x454c52, '#aabbcc'],
            [-52,-94, 14,11, 8, 0x635c56, 0x4a4540, '#ccbbaa'],
        ];
        configs.forEach(([x,z,w,d,h,base,acc,glow]) => buildBlock(x,z,w,d,h,base,acc,glow));

        // Street furniture along main avenues
        for (let i=-90; i<=90; i+=28) {
            if (Math.abs(i) > 10) {
                addLamp(i, -11); addLamp(i, 11); addLamp(-11, i); addLamp(11, i);
                if (i % 56 === 0) { addTree(i+5,-15); addTree(i+5,15); }
            }
        }
        // Extra benches and bins
        [[-6,-11],[6,-11],[6,11],[-6,11]].forEach(([x,z]) => { addBench(x,z); addTrashCan(x+8,z); });
    }

    // ── Corrupted Realm Pockets ────────────────────────────────────────────
    function createRealmPockets() {
        // Indian Realm — Spice Alley
        const gInd = new THREE.Group();
        const kiosk = new THREE.Mesh(new THREE.BoxGeometry(5,4.5,4), mat(0xd96b27,0x662200));
        kiosk.position.set(54,2.25,-56); gInd.add(kiosk);
        const spiceMist = new THREE.Mesh(new THREE.SphereGeometry(6,12,8),
            new THREE.MeshBasicMaterial({ color:0xff6a00, transparent:true, opacity:0.18, wireframe:true }));
        spiceMist.position.set(54,2,-50); gInd.add(spiceMist);
        gInd.visible=false; scene.add(gInd);
        const kioskSign = addNeonSign('💰 GUARANTEED 4000% RETURN!', '#ff4500', '#ffff00', 54,5.5,-53.8, 0, 7.5, 1.9, 0xff4400);
        kioskSign.visible=false;
        worldRefs.realmPockets.indian = { group:gInd, extras:[kioskSign] };
        addZone('realm_indian','SPICE ALLEY // OFFER TERMINAL', 54,-48, 2.6, 0xff7a33);

        // Black Realm — Algorithmic Scanner
        const gBlk = new THREE.Group();
        const tower = new THREE.Mesh(new THREE.BoxGeometry(3,9,3), mat(0x22272e,0x001122));
        tower.position.set(-96,4.5,52); gBlk.add(tower);
        const scanner = new THREE.Mesh(new THREE.ConeGeometry(6,10,12,1,true),
            new THREE.MeshBasicMaterial({ color:0xff4444, transparent:true, opacity:0.14, side:THREE.DoubleSide }));
        scanner.position.set(-92,4.5,48); gBlk.add(scanner);
        worldRefs.primeSuspectBeam=scanner;
        gBlk.visible=false; scene.add(gBlk);
        worldRefs.realmPockets.black = { group:gBlk, extras:[] };
        addZone('realm_black','COMPLIANCE SCANNER // PIER', -92,46, 2.6, 0xffaa2b);

        // Jewish Realm — Ledger Exchange
        const gJew = new THREE.Group();
        const exch = new THREE.Mesh(new THREE.BoxGeometry(8,7.5,6), mat(0xb89638,0x665500));
        exch.position.set(52,3.75,-96); gJew.add(exch);
        const exSign = addNeonSign('ARBITRAGE LEDGER EXCHANGE', '#2a2208', '#ffd84d', 52,6,-92.8, 0, 8, 2, 0xffcc00);
        exSign.visible=false; gJew.visible=false; scene.add(gJew);
        worldRefs.realmPockets.jewish = { group:gJew, extras:[exSign] };
        addZone('realm_jewish','LEDGER ROW // CONTRACT DESK', 52,-86, 2.6, 0xffd84d);

        // European Realm — Foundry Yard
        const gEur = new THREE.Group();
        const foundry = new THREE.Mesh(new THREE.BoxGeometry(10,9,8), mat(0x526273,0x112233));
        foundry.position.set(-96,4.5,96); gEur.add(foundry);
        const crate = new THREE.Mesh(new THREE.BoxGeometry(2.4,1.6,2.4), mat(0x3a7ca5,0x003355));
        crate.position.set(-90,0.8,90); gEur.add(crate);
        gEur.visible=false; scene.add(gEur);
        worldRefs.realmPockets.european = { group:gEur, extras:[] };
        addZone('realm_european','FOUNDRY YARD // TONIC CRATE', -90,88, 2.6, 0x89b4ff);

        // Asian Realm — 26th Hour Plaza
        const gAsi = new THREE.Group();
        const clock = new THREE.Mesh(new THREE.CylinderGeometry(2,2,15,8), mat(0x283645,0x001122));
        clock.position.set(96,7.5,-18); gAsi.add(clock);
        const clockFace = new THREE.Mesh(new THREE.CircleGeometry(1.9,16),
            new THREE.MeshStandardMaterial({ color:0x1a2a3a, emissive:0x0044aa, emissiveIntensity:0.6 }));
        clockFace.rotation.x=-Math.PI/2; clockFace.position.set(96,15.1,-18); gAsi.add(clockFace);
        const clkSign = addNeonSign('25:59:59 // STUDY HOUR', '#091b24', '#5ce1e6', 94,11,-15.8, -Math.PI/2, 7, 2.1, 0x00ccff);
        clkSign.visible=false; gAsi.visible=false; scene.add(gAsi);
        worldRefs.realmPockets.asian = { group:gAsi, extras:[clkSign] };
        addZone('realm_asian','26TH HOUR PLAZA // LOGIC NODE', 90,-18, 2.6, 0x5ce1e6);

        // American Realm — Gusher Strip
        const gAme = new THREE.Group();
        const derrick = new THREE.Mesh(new THREE.ConeGeometry(3.5,14,4), mat(0x303030,0x111111));
        derrick.position.set(98,7,-94); gAme.add(derrick);
        const ped = new THREE.Mesh(new THREE.BoxGeometry(1.2,1.5,1.2), mat(0x454a52));
        ped.position.set(92,0.75,-86); gAme.add(ped);
        const redBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.5,0.5,0.28,16),
            new THREE.MeshStandardMaterial({ color:0xff2222, emissive:0xaa0000, emissiveIntensity:0.8 }));
        redBtn.position.set(92,1.6,-86); gAme.add(redBtn);
        worldRefs.bigRedButtons.push(redBtn);
        gAme.visible=false; scene.add(gAme);
        worldRefs.realmPockets.american = { group:gAme, extras:[] };
        addZone('realm_american','GUSHER STRIP // BIG RED BUTTON', 92,-84, 2.6, 0xff4f4f);

        // Substation mysterious button
        const subPed = new THREE.Mesh(new THREE.BoxGeometry(1,1.4,1), mat(0x3a3f46));
        subPed.position.set(-78,0.7,-36); subPed.visible=false; scene.add(subPed);
        const subBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.42,0.42,0.24,16),
            new THREE.MeshStandardMaterial({ color:0xff2222, emissive:0xaa0000, emissiveIntensity:0.8 }));
        subBtn.position.set(-78,1.52,-36); subBtn.visible=false; scene.add(subBtn);
        worldRefs.realmPockets.american.extras.push(subPed, subBtn);
        addZone('big_red_btn_sub','MYSTERIOUS RED BUTTON', -78,-36, 2.0, 0xff4f4f);

        // Oil Nodes
        const oilMat = new THREE.MeshBasicMaterial({ color:0xffe600, side:THREE.DoubleSide, transparent:true, opacity:0.85 });
        [{x:92,z:-76},{x:18,z:-82},{x:-64,z:12},{x:60,z:62}].forEach(pos => {
            const node = new THREE.Mesh(new THREE.RingGeometry(1.3,2.6,16), oilMat);
            node.rotation.x=-Math.PI/2; node.position.set(pos.x,0.15,pos.z); node.visible=false;
            scene.add(node); worldRefs.oilNodes.push(node);
        });
    }

    // ── Scooter ────────────────────────────────────────────────────────────
    function buildScooter() {
        const root = new THREE.Group();

        // Chassis
        const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.72,0.18,1.9), mat(0xd49b38,0x442200));
        chassis.position.y=0.34; root.add(chassis);

        // Front cowl
        const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.68,0.95,0.26), mat(0x4a5562));
        cowl.position.set(0,0.82,-0.72); root.add(cowl);

        // Handlebar
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.0,0.1,0.14), mat(0x1f242a));
        bar.position.set(0,1.28,-0.72); root.add(bar);
        const grip_l = new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.07,0.28,8), mat(0x111111));
        grip_l.rotation.z=Math.PI/2; grip_l.position.set(-0.52,1.28,-0.72); root.add(grip_l);
        const grip_r = grip_l.clone(); grip_r.position.set(0.52,1.28,-0.72); root.add(grip_r);

        // Seat
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52,0.22,0.78), mat(0x1a1c20));
        seat.position.set(0,0.69,0.14); root.add(seat);

        // SwiftDrop cargo box
        const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.6,0.56,0.58), mat(0xf0f1f4));
        cargo.position.set(0,0.88,0.76); root.add(cargo);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.62,0.16,0.60), mat(0xff8c24, 0x441800));
        stripe.position.set(0,0.72,0.76); root.add(stripe);
        const logoText = new THREE.Mesh(new THREE.PlaneGeometry(0.44,0.22),
            new THREE.MeshBasicMaterial({ color:0xff8c24 }));
        logoText.rotation.y=Math.PI; logoText.position.set(0,0.9,1.07); root.add(logoText);

        // Wheels — CylinderGeometry rotated as discs
        const wheelGeo = new THREE.CylinderGeometry(0.28,0.28,0.2,14);
        const wheelMat = mat(0x141618);
        const spokeMat = mat(0x303438);
        [[-0.76],[0.76]].forEach(([z]) => {
            const w = new THREE.Mesh(wheelGeo, wheelMat);
            w.rotation.z=Math.PI/2; w.position.set(0,0.28,z); root.add(w);
            // spokes
            for(let i=0;i<4;i++){
                const sp = new THREE.Mesh(new THREE.BoxGeometry(0.04,0.22,0.5), spokeMat);
                sp.rotation.y=i*Math.PI/4; sp.position.set(0,0.28,z); root.add(sp);
            }
        });

        // Headlight
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.24,0.18,0.1),
            new THREE.MeshStandardMaterial({ color:0xffee90, emissive:0xffee90, emissiveIntensity:1.4 }));
        bulb.position.set(0,1.0,-0.86); root.add(bulb);

        const spot = new THREE.SpotLight(0xffdd80, 2.2, 38, Math.PI/4.5, 0.5, 1.4);
        spot.position.set(0,1.0,-0.9);
        const target = new THREE.Object3D(); target.position.set(0,0.1,-16); root.add(target);
        spot.target=target; root.add(spot); worldRefs.scooterHeadlight=spot;

        // Exhaust particles placeholder
        const exhaustGeo = new THREE.SphereGeometry(0.08,4,4);
        const exhaustMat = new THREE.MeshBasicMaterial({ color:0xaaaaaa, transparent:true, opacity:0 });
        const exhaustMesh = new THREE.Mesh(exhaustGeo, exhaustMat);
        exhaustMesh.position.set(0,0.4,0.98); root.add(exhaustMesh);
        worldRefs.exhaustParticles = exhaustMesh;

        root.castShadow=true;
        root.position.set(5,0,-12);
        scene.add(root); worldRefs.scooterMesh=root;
    }

    // ── NPC builder ────────────────────────────────────────────────────────
    function buildNpc(coatColor, skinColor=0xd6b08c, label=null) {
        const g = new THREE.Group();
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.78,1.08,0.46), mat(coatColor));
        torso.position.y=1.12; torso.castShadow=true;
        const legs  = new THREE.Mesh(new THREE.BoxGeometry(0.68,0.62,0.4), mat(0x232830));
        legs.position.y=0.31;
        const head  = new THREE.Mesh(new THREE.BoxGeometry(0.54,0.54,0.54), mat(skinColor));
        head.position.y=1.94; head.castShadow=true;
        // Hair
        const hair = new THREE.Mesh(new THREE.BoxGeometry(0.56,0.18,0.56), mat(Math.random()>0.5?0x1a1008:0x4a3020));
        hair.position.y=2.22;
        const armL = new THREE.Mesh(new THREE.BoxGeometry(0.22,0.84,0.22), mat(coatColor));
        armL.position.set(-0.54,1.14,0);
        const armR = armL.clone(); armR.position.set(0.54,1.14,0);

        g.add(torso,legs,head,hair,armL,armR);
        g.userData = { armL, armR, head, torso, tPose:false, frozen:false, npcLabel:label, walkPhase:Math.random()*Math.PI*2 };
        return g;
    }

    // ── GTA V Style Realistic Sports Coupe & Traffic Cars (Matching Screenshot 2) ──
    function buildRealisticGtaCar(type = 'coupe', colorHex = 0xf0f2f5) {
        const root = new THREE.Group();
        const wheels = [];

        const paintMat = new THREE.MeshStandardMaterial({
            color: colorHex,
            roughness: 0.22,
            metalness: 0.78,
        });

        const darkTrimMat = new THREE.MeshStandardMaterial({
            color: 0x141618,
            roughness: 0.85,
            metalness: 0.2
        });

        const glassMat = new THREE.MeshStandardMaterial({
            color: 0x101a24,
            roughness: 0.08,
            metalness: 0.92,
            transparent: true,
            opacity: 0.88
        });

        const chromeMat = new THREE.MeshStandardMaterial({
            color: 0xeeeeee,
            roughness: 0.15,
            metalness: 0.95
        });

        const rimMat = new THREE.MeshStandardMaterial({
            color: 0xd8dde4,
            roughness: 0.20,
            metalness: 0.88
        });

        const tireMat = new THREE.MeshStandardMaterial({
            color: 0x161616,
            roughness: 0.92,
            metalness: 0.05
        });

        const caliperMat = new THREE.MeshStandardMaterial({
            color: 0xd91414,
            roughness: 0.4,
            metalness: 0.6
        });

        // ── 1. Sculpted Lower Body / Rocker Panels ──
        const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.32, 4.4), darkTrimMat);
        lowerBody.position.y = 0.38;
        lowerBody.castShadow = true;
        root.add(lowerBody);

        // Front splitter
        const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.08, 0.3), darkTrimMat);
        splitter.position.set(0, 0.24, -2.25);
        root.add(splitter);

        // Rear diffuser
        const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.28), darkTrimMat);
        diffuser.position.set(0, 0.28, 2.22);
        root.add(diffuser);

        // ── 2. Sculpted Main Body & Hood ──
        const hood = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.36, 1.6), paintMat);
        hood.position.set(0, 0.64, -1.35);
        hood.rotation.x = -0.06;
        root.add(hood);

        const doors = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.44, 1.8), paintMat);
        doors.position.set(0, 0.66, 0.1);
        root.add(doors);

        const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.42, 1.3), paintMat);
        trunk.position.set(0, 0.68, 1.55);
        trunk.rotation.x = 0.04;
        root.add(trunk);

        const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.08, 0.22), paintMat);
        spoiler.position.set(0, 0.94, 2.12);
        spoiler.rotation.x = 0.15;
        root.add(spoiler);

        // ── 3. Aerodynamic Cabin / Greenhouse (Tinted Glass) ──
        const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.58, 0.85), glassMat);
        windshield.position.set(0, 1.05, -0.65);
        windshield.rotation.x = 0.52;
        root.add(windshield);

        const roofPanel = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 1.15), paintMat);
        roofPanel.position.set(0, 1.28, 0.12);
        root.add(roofPanel);

        const sideWinL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 1.2), glassMat);
        sideWinL.position.set(-0.82, 1.05, 0.12);
        root.add(sideWinL);
        const sideWinR = sideWinL.clone();
        sideWinR.position.x = 0.82;
        root.add(sideWinR);

        const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.55, 0.78), glassMat);
        rearGlass.position.set(0, 1.08, 0.88);
        rearGlass.rotation.x = -0.48;
        root.add(rearGlass);

        // ── 4. Realistic 5-Spoke Star Alloy Wheels (Exact match to Screenshot 2!) ──
        const wheelPositions = [
            [-0.98, 0.36, -1.35],
            [0.98, 0.36, -1.35],
            [-0.99, 0.37, 1.35],
            [0.99, 0.37, 1.35]
        ];

        wheelPositions.forEach(([wx, wy, wz]) => {
            const isLeft = wx < 0;
            const wheelGroup = new THREE.Group();
            wheelGroup.position.set(wx, wy, wz);

            const tire = new THREE.Mesh(
                new THREE.CylinderGeometry(0.36, 0.36, 0.24, 18),
                tireMat
            );
            tire.rotation.z = Math.PI / 2;
            tire.castShadow = true;
            wheelGroup.add(tire);

            const brakeDisc = new THREE.Mesh(
                new THREE.CylinderGeometry(0.24, 0.24, 0.04, 14),
                chromeMat
            );
            brakeDisc.rotation.z = Math.PI / 2;
            brakeDisc.position.x = isLeft ? 0.04 : -0.04;
            wheelGroup.add(brakeDisc);

            const caliper = new THREE.Mesh(
                new THREE.BoxGeometry(0.06, 0.12, 0.14),
                caliperMat
            );
            caliper.position.set(isLeft ? 0.05 : -0.05, 0.12, 0);
            wheelGroup.add(caliper);

            // 5-Spoke Star Alloy Rim (Screenshot 2 star pattern!)
            const rimOuter = new THREE.Mesh(
                new THREE.CylinderGeometry(0.28, 0.28, 0.08, 18),
                rimMat
            );
            rimOuter.rotation.z = Math.PI / 2;
            rimOuter.position.x = isLeft ? -0.09 : 0.09;
            wheelGroup.add(rimOuter);

            for (let s = 0; s < 5; s++) {
                const spoke = new THREE.Mesh(
                    new THREE.BoxGeometry(0.06, 0.26, 0.07),
                    rimMat
                );
                spoke.rotation.x = (s * Math.PI * 2) / 5;
                spoke.position.x = isLeft ? -0.10 : 0.10;
                wheelGroup.add(spoke);
            }

            const hub = new THREE.Mesh(
                new THREE.CylinderGeometry(0.07, 0.07, 0.04, 8),
                chromeMat
            );
            hub.rotation.z = Math.PI / 2;
            hub.position.x = isLeft ? -0.11 : 0.11;
            wheelGroup.add(hub);

            root.add(wheelGroup);
            wheels.push(wheelGroup);
        });

        // ── 5. Front Projector Headlights & Grille ──
        const grille = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.18, 0.08), darkTrimMat);
        grille.position.set(0, 0.44, -2.18);
        root.add(grille);

        const hlMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            emissive: 0xffeeaa,
            emissiveIntensity: 1.4,
            roughness: 0.1
        });
        [[-0.72], [0.72]].forEach(([hx]) => {
            const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.16), hlMat);
            hl.position.set(hx, 0.62, -2.12);
            hl.rotation.y = hx > 0 ? -0.18 : 0.18;
            root.add(hl);
        });

        // Forward headlight spot beams
        const headSpot = new THREE.SpotLight(0xfffae0, 1.8, 42, Math.PI / 5, 0.5, 1.2);
        headSpot.position.set(0, 0.65, -2.2);
        const spotTarget = new THREE.Object3D();
        spotTarget.position.set(0, 0, -25);
        root.add(spotTarget);
        headSpot.target = spotTarget;
        root.add(headSpot);

        // ── 6. Full-Width Horizontal Red LED Taillight Bar (Exact match to Screenshot 2!) ──
        const tailBarMat = new THREE.MeshStandardMaterial({
            color: 0xff1111,
            emissive: 0xff0000,
            emissiveIntensity: 1.6,
            roughness: 0.2
        });
        const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.12, 0.12), tailBarMat);
        tailBar.position.set(0, 0.72, 2.18);
        root.add(tailBar);

        [[-0.48], [0.48]].forEach(([ex]) => {
            const exhaustPipe = new THREE.Mesh(
                new THREE.CylinderGeometry(0.07, 0.07, 0.22, 10),
                chromeMat
            );
            exhaustPipe.rotation.x = Math.PI / 2;
            exhaustPipe.position.set(ex, 0.28, 2.22);
            root.add(exhaustPipe);
        });

        // ── 7. Aerodynamic Side Wing Mirrors ──
        [[-1.05], [1.05]].forEach(([mx]) => {
            const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, 0.16), paintMat);
            mirror.position.set(mx, 0.96, -0.48);
            root.add(mirror);
            const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.08), chromeMat);
            mirrorGlass.rotation.y = mx < 0 ? -Math.PI / 2 : Math.PI / 2;
            mirrorGlass.position.set(mx + (mx < 0 ? 0.091 : -0.091), 0.96, -0.48);
            root.add(mirrorGlass);
        });

        return { group: root, wheels, headlight: headSpot, tailBar };
    }

    // ── Traffic Simulation: Accurate Road Following, Turning, & Spacing ──
    function createTraffic() {
        // Authentic palette (including Alpine White from Screenshot 2)
        const carPalette = [
            0xf0f2f5, // Alpine White
            0xc91818, // Rosso Corsa Red
            0x141618, // Obsidian Black
            0x1b2c48, // Midnight Blue
            0xd0d5de, // Formula Silver
            0x4a525d, // Nardo Grey
            0x9c8872, // Champagne Gold
            0x2d3e30  // Forest Green
        ];

        // 14 strictly on-road routes respecting right-hand traffic rules:
        const carRoutes = [
            // 0: Main Ave Eastbound arterial
            {
                isLoop: false,
                startPos: { x: -60, z: 4.5 },
                waypoints: [{ x: -135, z: 4.5 }, { x: 135, z: 4.5 }]
            },
            // 1: Main Ave Westbound arterial
            {
                isLoop: false,
                startPos: { x: 50, z: -4.5 },
                waypoints: [{ x: 135, z: -4.5 }, { x: -135, z: -4.5 }]
            },
            // 2: Main Ave Eastbound (offset start)
            {
                isLoop: false,
                startPos: { x: 20, z: 4.5 },
                waypoints: [{ x: -135, z: 4.5 }, { x: 135, z: 4.5 }]
            },
            // 3: Main Ave Westbound (offset start)
            {
                isLoop: false,
                startPos: { x: -35, z: -4.5 },
                waypoints: [{ x: 135, z: -4.5 }, { x: -135, z: -4.5 }]
            },
            // 4: West Ave Southbound arterial (x = -75.5, +Z)
            {
                isLoop: false,
                startPos: { x: -75.5, z: -40 },
                waypoints: [{ x: -75.5, z: -135 }, { x: -75.5, z: 135 }]
            },
            // 5: West Ave Northbound arterial (x = -68.5, -Z)
            {
                isLoop: false,
                startPos: { x: -68.5, z: 30 },
                waypoints: [{ x: -68.5, z: 135 }, { x: -68.5, z: -135 }]
            },
            // 6: East Ave Southbound arterial (x = 68.5, +Z)
            {
                isLoop: false,
                startPos: { x: 68.5, z: -20 },
                waypoints: [{ x: 68.5, z: -135 }, { x: 68.5, z: 135 }]
            },
            // 7: East Ave Northbound arterial (x = 75.5, -Z)
            {
                isLoop: false,
                startPos: { x: 75.5, z: 50 },
                waypoints: [{ x: 75.5, z: 135 }, { x: 75.5, z: -135 }]
            },
            // 8: North Ave Eastbound arterial (z = -68.5, +X)
            {
                isLoop: false,
                startPos: { x: -40, z: -68.5 },
                waypoints: [{ x: -135, z: -68.5 }, { x: 135, z: -68.5 }]
            },
            // 9: North Ave Westbound arterial (z = -75.5, -X)
            {
                isLoop: false,
                startPos: { x: 40, z: -75.5 },
                waypoints: [{ x: 135, z: -75.5 }, { x: -135, z: -75.5 }]
            },
            // 10: South Ave Eastbound arterial (z = 75.5, +X)
            {
                isLoop: false,
                startPos: { x: -30, z: 75.5 },
                waypoints: [{ x: -135, z: 75.5 }, { x: 135, z: 75.5 }]
            },
            // 11: South Ave Westbound arterial (z = 68.5, -X)
            {
                isLoop: false,
                startPos: { x: 30, z: 68.5 },
                waypoints: [{ x: 135, z: 68.5 }, { x: -135, z: 68.5 }]
            },
            // 12: South-East City Block Loop (Clockwise, turning cleanly at intersections)
            {
                isLoop: true,
                startPos: { x: -50, z: 4.5 },
                waypoints: [
                    { x: 64, z: 4.5 },    // East on Main Ave
                    { x: 68.5, z: 12 },   // Turn South onto East Ave
                    { x: 68.5, z: 64 },   // South on East Ave
                    { x: 62, z: 68.5 },   // Turn West onto South Ave
                    { x: -64, z: 68.5 },  // West on South Ave
                    { x: -68.5, z: 62 },  // Turn North onto West Ave
                    { x: -68.5, z: 12 },  // North on West Ave
                    { x: -62, z: 4.5 }    // Turn East onto Main Ave
                ]
            },
            // 13: North-West City Block Loop (Counter-Clockwise)
            {
                isLoop: true,
                startPos: { x: 50, z: -4.5 },
                waypoints: [
                    { x: -64, z: -4.5 },  // West on Main Ave
                    { x: -68.5, z: -12 }, // Turn North onto West Ave
                    { x: -68.5, z: -64 }, // North on West Ave
                    { x: -62, z: -68.5 }, // Turn East onto North Ave
                    { x: 64, z: -68.5 },  // East on North Ave
                    { x: 68.5, z: -62 },  // Turn South onto East Ave
                    { x: 68.5, z: -12 },  // South on East Ave
                    { x: 62, z: -4.5 }    // Turn West onto Main Ave
                ]
            }
        ];

        for (let i = 0; i < carRoutes.length; i++) {
            const route = carRoutes[i];
            const colorHex = carPalette[i % carPalette.length];
            const carData = buildRealisticGtaCar('coupe', colorHex);
            const carMesh = carData.group;

            const initPos = route.startPos;
            carMesh.position.set(initPos.x, 0, initPos.z);

            // Compute initial heading toward first target waypoint
            const targetWp = route.waypoints[0];
            const dx = targetWp.x - initPos.x;
            const dz = targetWp.z - initPos.z;
            let initYaw = Math.atan2(-dx, -dz);
            if (Math.hypot(dx, dz) < 1.0 && route.waypoints.length > 1) {
                const nextWp = route.waypoints[1];
                initYaw = Math.atan2(-(nextWp.x - targetWp.x), -(nextWp.z - targetWp.z));
            }
            carMesh.rotation.y = initYaw;
            scene.add(carMesh);

            const baseSpeed = 7.5 + (i % 4) * 1.8;
            cars.push({
                mesh: carMesh,
                wheels: carData.wheels,
                headlight: carData.headlight,
                tailBar: carData.tailBar,
                waypoints: route.waypoints,
                wpIdx: 0,
                speed: baseSpeed,
                currentSpeed: baseSpeed,
                yaw: initYaw,
                turnSpeed: 3.2,
                isLoop: route.isLoop
            });
        }
    }

    function createCitizens() {
        const coats=[0x4b5866,0x755947,0x3b4d41,0x69505e,0x5c646d,0x6b4f38,0x445566];
        const skins=[0xd6b08c,0xc8936c,0xe8c9a0,0x8b6248,0xdba87a];
        for(let i=0;i<14;i++){
            const npc=buildNpc(coats[i%coats.length], skins[i%skins.length]);
            const angle=(i*1.72)%(Math.PI*2); const dist=18+(i%8)*12;
            npc.position.set(Math.cos(angle)*dist, 0, Math.sin(angle)*dist);
            npc.userData.walkAngle=angle+1.2; npc.userData.speed=1.1+(i%3)*0.4;
            scene.add(npc); npcs.push(npc);
        }
    }

    // ── Rain system ────────────────────────────────────────────────────────
    function createRain() {
        const count=500;
        const geo=new THREE.BufferGeometry();
        const pos=new Float32Array(count*3);
        for(let i=0;i<count;i++){
            pos[i*3  ]=(Math.random()-0.5)*140;
            pos[i*3+1]=Math.random()*40;
            pos[i*3+2]=(Math.random()-0.5)*140;
        }
        geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
        const mat2=new THREE.PointsMaterial({ color:0x8899aa, size:0.12, transparent:true, opacity:0.5 });
        rainSystem=new THREE.Points(geo,mat2);
        rainSystem.visible=false; scene.add(rainSystem);
    }

    // ── Post-processing Color & Contrast Pass Shader ───────────────────────
    const ContrastShader = {
        uniforms: {
            tDiffuse: { value: null },
            uContrast: { value: 1.16 },
            uSaturation: { value: 1.10 },
            uBrightness: { value: 0.01 },
            uVignette: { value: 0.16 }
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform float uContrast;
            uniform float uSaturation;
            uniform float uBrightness;
            uniform float uVignette;
            varying vec2 vUv;
            void main() {
                vec4 tex = texture2D(tDiffuse, vUv);
                // Filmic S-curve contrast centered at mid-gray 0.5
                vec3 c = (tex.rgb - 0.5) * uContrast + 0.5 + uBrightness;
                // Saturation adjustment
                float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
                c = mix(vec3(luma), c, uSaturation);
                // Subtle cinema vignette
                vec2 uv = (vUv - 0.5) * 2.0;
                float vig = 1.0 - dot(uv, uv) * uVignette;
                c *= clamp(vig, 0.0, 1.0);
                gl_FragColor = vec4(clamp(c, 0.0, 1.0), tex.a);
            }
        `
    };

    // ── Quality Settings & Post-processing bloom ──────────────────────────
    let qualityMode = 'balanced'; // 'smooth', 'balanced', 'high'
    let shadowFrameCount = 0;

    function setupComposer(scale = 0.5) {
        try {
            if(!THREE.EffectComposer || !THREE.RenderPass) return;
            composer = new THREE.EffectComposer(renderer);
            const renderPass = new THREE.RenderPass(scene, camera);
            composer.addPass(renderPass);

            if (THREE.UnrealBloomPass) {
                const bw = Math.max(256, Math.floor(window.innerWidth * scale));
                const bh = Math.max(256, Math.floor(window.innerHeight * scale));
                const bloom = new THREE.UnrealBloomPass(
                    new THREE.Vector2(bw, bh),
                    0.26, 0.38, 0.85 // strength, radius, threshold
                );
                composer.addPass(bloom);
            }

            if (THREE.ShaderPass) {
                const contrastPass = new THREE.ShaderPass(ContrastShader);
                composer.addPass(contrastPass);
            }
        } catch(e) {
            console.warn('Post-processing composer setup failed:', e.message);
            composer = null;
        }
    }

    function setQuality(mode) {
        if (!renderer) return;

        if (mode === 'low' || mode === 'smooth' || mode === 'performance') {
            qualityMode = 'smooth';
            renderer.setPixelRatio(1.0);
            renderer.shadowMap.enabled = false;
            if (sunLight) sunLight.castShadow = false;
            composer = null;
        } else if (mode === 'balanced') {
            qualityMode = 'balanced';
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFShadowMap;
            if (sunLight) {
                sunLight.castShadow = true;
                sunLight.shadow.mapSize.set(1024, 1024);
            }
            setupComposer(0.5);
        } else { // high
            qualityMode = 'high';
            const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
            renderer.setPixelRatio(dpr);
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFShadowMap;
            if (sunLight) {
                sunLight.castShadow = true;
                sunLight.shadow.mapSize.set(2048, 2048);
            }
            setupComposer(0.75);
        }

        if (camera) {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
        }
        renderer.setSize(window.innerWidth, window.innerHeight);
        if (composer) composer.setSize(window.innerWidth, window.innerHeight);
    }

    // ── Initialise scene ───────────────────────────────────────────────────
    function initScene(canvasEl) {
        scene=new THREE.Scene();

        // ── Sunset Golden Hour Sky Dome (Matching Screenshot 2!) ──
        const skyTex = makeSunsetSkyTexture();
        const skyGeo = new THREE.SphereGeometry(380, 24, 16);
        const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false });
        const skyDome = new THREE.Mesh(skyGeo, skyMat);
        scene.add(skyDome);
        worldRefs.skyDome = skyDome;

        const sunsetFogColor = new THREE.Color(0xd47f52);
        scene.background = sunsetFogColor;
        // Crisp high-contrast foreground (0-45m) with smooth distant horizon fade
        scene.fog = new THREE.Fog(0xd47f52, 45, 290);

        camera=new THREE.PerspectiveCamera(70, innerWidth/innerHeight, 0.1, 440);

        renderer=new THREE.WebGLRenderer({ canvas:canvasEl, antialias:true, powerPreference:'high-performance' });
        renderer.setPixelRatio(1.0);
        renderer.setSize(innerWidth, innerHeight);
        renderer.shadowMap.enabled=true;
        renderer.shadowMap.type=THREE.PCFShadowMap;
        renderer.shadowMap.autoUpdate=false;
        renderer.outputEncoding=THREE.sRGBEncoding;
        renderer.toneMapping=THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure=1.05;

        // Lighting: Warm golden sunlight + deep ambient contrast
        hemiLight=new THREE.HemisphereLight(0xffdfc4, 0x181412, 0.72);
        scene.add(hemiLight);

        // Low-angle Golden Hour Sun
        sunLight=new THREE.DirectionalLight(0xffbe78, 1.85);
        sunLight.position.set(75, 52, 60);
        sunLight.castShadow=true;
        sunLight.shadow.mapSize.set(1024,1024);
        sunLight.shadow.camera.near=1; sunLight.shadow.camera.far=350;
        sunLight.shadow.camera.left=-130; sunLight.shadow.camera.right=130;
        sunLight.shadow.camera.top=130; sunLight.shadow.camera.bottom=-130;
        sunLight.shadow.bias=-0.0003;
        scene.add(sunLight);

        fillLight=new THREE.DirectionalLight(0x527299, 0.35);
        fillLight.position.set(-65, 38, -52);
        scene.add(fillLight);

        // Ground (Rich grass/earth foundation beneath city & verges)
        const gnd=new THREE.Mesh(new THREE.PlaneGeometry(WORLD_SIZE,WORLD_SIZE),
            mat(0x283820));
        gnd.rotation.x=-Math.PI/2; scene.add(gnd);

        createRoads();
        createLandmarks();
        createFillerBlocks();
        createRealmPockets();
        createTraffic();
        createCitizens();
        buildScooter();
        createRain();
        setQuality('balanced');

        window.addEventListener('resize', () => {
            if(!camera||!renderer) return;
            camera.aspect=innerWidth/innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(innerWidth,innerHeight);
            if(composer) composer.setSize(innerWidth,innerHeight);
        });

        return { scene, camera, renderer, worldRefs };
    }

    // ── Collision ──────────────────────────────────────────────────────────
    function isPositionBlocked(x,z,pad=0.65) {
        if(Math.abs(x)>WORLD_SIZE/2-4||Math.abs(z)>WORLD_SIZE/2-4) return true;
        for(let i=0;i<worldColliders.length;i++){
            const c=worldColliders[i];
            if(x>c.minX-pad&&x<c.maxX+pad&&z>c.minZ-pad&&z<c.maxZ+pad) return true;
        }
        return false;
    }

    function checkTrafficCollision(px,pz){
        // SwiftDrop HQ scooter mount/dismount parking bay (5, -12) is permanently clear of roads
        for(let i=0;i<cars.length;i++){
            const c=cars[i];
            const dx = px - c.mesh.position.x;
            const dz = pz - c.mesh.position.z;
            if(dx * dx + dz * dz < 12) { // 3.4m radius quick cull
                const cos = Math.cos(-c.mesh.rotation.y);
                const sin = Math.sin(-c.mesh.rotation.y);
                const lx = Math.abs(dx * cos - dz * sin);
                const lz = Math.abs(dx * sin + dz * cos);
                if(lx < 1.3 && lz < 2.5) return true;
            }
        }
        return false;
    }

    // ── Update ─────────────────────────────────────────────────────────────
    function updateWorldEntities(dt, timeSec, gameState) {
        // Sky dome follows camera for infinite horizon
        if (camera && worldRefs.skyDome) {
            worldRefs.skyDome.position.copy(camera.position);
        }

        // ── Game clock ──
        gameTime += dt * 0.08; // ~1 real second = ~5 in-game minutes
        if(gameTime >= 24) gameTime -= 24;

        // ── Day/night cycle ──
        const hour = gameTime;
        const dayT  = Math.max(0, Math.min(1, (hour - 6) / 14));  // 0 at dawn, 1 at dusk
        const nightT = hour < 6 || hour > 20 ? 1 : 0;

        const daySky   = new THREE.Color(0xd47f52);
        const nightSky = new THREE.Color(0x0d1120);
        worldRefs.skyColorTarget.lerpColors(daySky, nightSky, nightT);
        worldRefs.fogColorCurrent.lerp(worldRefs.skyColorTarget, dt*0.4);
        scene.background.copy(worldRefs.fogColorCurrent);
        if (scene.fog && scene.fog.color) scene.fog.color.copy(worldRefs.fogColorCurrent);

        sunLight.intensity = THREE.MathUtils.lerp(1.85, 0.05, nightT);
        hemiLight.intensity = THREE.MathUtils.lerp(0.72, 0.12, nightT);

        // Shadow throttle: updates every 2 frames in balanced mode, every frame in high
        shadowFrameCount++;
        const shadowInterval = qualityMode === 'high' ? 1 : 2;
        if (renderer.shadowMap.enabled && shadowFrameCount % shadowInterval === 0) {
            renderer.shadowMap.needsUpdate = true;
        }
        if (shadowFrameCount % 15 === 0) {
            const sunAngle = ((hour - 6) / 14) * Math.PI;
            sunLight.position.set(Math.cos(sunAngle)*80, Math.abs(Math.sin(sunAngle))*65 + 4, 55);
        }

        // ── Lamp flicker & night-time glow (distance culled for performance) ──
        const lampOn = nightT > 0.3;
        const camPos = camera ? camera.position : null;
        lamps.forEach(({ bulb, light, basePulse }, idx) => {
            if(!lampOn) {
                if (light.visible) light.visible = false;
                bulb.material.emissiveIntensity = 0;
                return;
            }
            const corr = gameState ? gameState.story.corruptionLevel : 0;
            const flicker = corr > 40 ? 0.4 + 0.6*Math.abs(Math.sin(timeSec*18+basePulse+idx)) : 1.0;
            bulb.material.emissiveIntensity = flicker;

            // Only dynamic point light on nearby lamps to maintain high frame rate
            const dSq = camPos ? (camPos.x - light.position.x)**2 + (camPos.z - light.position.z)**2 : 10000;
            if (dSq < 45 * 45) {
                light.visible = true;
                light.intensity = 1.4 * flicker;
            } else {
                light.visible = false;
            }
        });

        // ── Rooftop Antenna Warning Beacons ──
        if (worldRefs.antennaBeacons && worldRefs.antennaBeacons.length > 0) {
            const beaconBlink = Math.sin(timeSec * 4.5) > 0.05 ? 1.0 : 0.05;
            for (let bi = 0; bi < worldRefs.antennaBeacons.length; bi++) {
                const b = worldRefs.antennaBeacons[bi];
                if (b.mesh) b.mesh.material.emissiveIntensity = beaconBlink * 1.8;
                if (b.light) b.light.visible = false;
            }
        }

        // ── Traffic Simulation: Accurate Road Following, Turning, & Spacing ──
        for (let i = 0; i < cars.length; i++) {
            const car = cars[i];
            const target = car.waypoints[car.wpIdx];
            const cx = car.mesh.position.x;
            const cz = car.mesh.position.z;
            const dx = target.x - cx;
            const dz = target.z - cz;
            const dist = Math.hypot(dx, dz);

            // Compute target heading (local -Z is vehicle forward)
            const targetYaw = Math.atan2(-dx, -dz);
            let yawDiff = targetYaw - car.yaw;
            while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
            while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

            // Smooth steering toward target waypoint
            const turnStep = car.turnSpeed * dt;
            if (Math.abs(yawDiff) < turnStep) {
                car.yaw = targetYaw;
            } else {
                car.yaw += Math.sign(yawDiff) * turnStep;
            }
            car.mesh.rotation.y = car.yaw;

            // Front wheels steer into the turn
            if (car.wheels && car.wheels.length >= 2) {
                const steerAngle = Math.max(-0.4, Math.min(0.4, yawDiff * 1.8));
                car.wheels[0].rotation.y = steerAngle;
                car.wheels[1].rotation.y = steerAngle;
            }

            // Vehicle ahead spacing check: slow down if following too closely
            let targetSpeed = car.speed;
            for (let j = 0; j < cars.length; j++) {
                if (i === j) continue;
                const other = cars[j];
                const odx = other.mesh.position.x - cx;
                const odz = other.mesh.position.z - cz;
                const oDist = Math.hypot(odx, odz);
                if (oDist < 9.5) {
                    const fwdX = -Math.sin(car.yaw);
                    const fwdZ = -Math.cos(car.yaw);
                    const dot = (odx * fwdX + odz * fwdZ) / oDist;
                    if (dot > 0.65) {
                        targetSpeed = Math.min(targetSpeed, other.currentSpeed * 0.7);
                    }
                }
            }

            // Ease current speed
            car.currentSpeed += (targetSpeed - car.currentSpeed) * Math.min(1.0, dt * 4.0);

            // Taillight glow intensifies when braking
            if (car.tailBar && car.tailBar.material) {
                car.tailBar.material.emissiveIntensity = (car.currentSpeed < car.speed * 0.85) ? 2.4 : 1.4;
            }

            // Forward step along vehicle heading
            const step = car.currentSpeed * dt;
            car.mesh.position.x -= Math.sin(car.yaw) * step;
            car.mesh.position.z -= Math.cos(car.yaw) * step;

            // Roll wheels along axle
            if (car.wheels) {
                const rollAngle = (car.currentSpeed / 0.36) * dt;
                for (let w = 0; w < car.wheels.length; w++) {
                    car.wheels[w].rotation.x -= rollAngle;
                }
            }

            // Waypoint transition
            if (dist < 3.2) {
                car.wpIdx = (car.wpIdx + 1) % car.waypoints.length;
                // If it's an arterial road end wrap-around
                if (!car.isLoop && car.wpIdx === 0) {
                    const startWp = car.waypoints[0];
                    car.mesh.position.x = startWp.x;
                    car.mesh.position.z = startWp.z;
                    const nextWp = car.waypoints[1];
                    car.yaw = Math.atan2(-(nextWp.x - startWp.x), -(nextWp.z - startWp.z));
                    car.mesh.rotation.y = car.yaw;
                }
            }
        }

        // ── Citizens + walk animation + T-pose (distance culled) ──
        npcs.forEach(npc => {
            if(npc.userData.tPose){
                npc.userData.armL.rotation.z= Math.PI/2.1;
                npc.userData.armR.rotation.z=-Math.PI/2.1;
                return;
            }
            if(npc.userData.frozen) return;

            // Distance culling: skip citizen physics for distant pedestrians
            if (camPos) {
                const dSq = (camPos.x - npc.position.x)**2 + (camPos.z - npc.position.z)**2;
                if (dSq > 85 * 85) return;
            }

            npc.userData.walkPhase += dt*4;
            const wp = npc.userData.walkPhase;
            npc.userData.armL.rotation.x = Math.sin(wp)*0.4;
            npc.userData.armR.rotation.x =-Math.sin(wp)*0.4;

            npc.userData.walkAngle += (Math.sin(timeSec+npc.position.x)*0.3)*dt;
            const nx=npc.position.x+Math.cos(npc.userData.walkAngle)*npc.userData.speed*dt;
            const nz=npc.position.z+Math.sin(npc.userData.walkAngle)*npc.userData.speed*dt;
            if(!isPositionBlocked(nx,nz,0.8)&&Math.abs(nx)<118&&Math.abs(nz)<118){
                npc.position.x=nx; npc.position.z=nz;
                npc.rotation.y=-npc.userData.walkAngle+Math.PI/2;
            } else { npc.userData.walkAngle+=Math.PI*0.7; }
        });

        // ── Crestwood gate ──
        if(worldRefs.crestwoodGateArm && gameState){
            const rating=gameState.player.ratingSum/Math.max(1,gameState.player.ratingCount);
            const targetRot = rating>=4.2 ? -Math.PI/2.1 : 0;
            worldRefs.crestwoodGateArm.rotation.x = THREE.MathUtils.lerp(worldRefs.crestwoodGateArm.rotation.x, targetRot, dt*4);
        }

        // ── Realm pockets ──
        const showRealms = gameState && gameState.story.systemUpdateApplied && gameState.story.corruptionLevel>=22;
        Object.values(worldRefs.realmPockets).forEach(pocket => {
            pocket.group.visible = !!showRealms;
            pocket.extras.forEach(e => { e.visible=!!showRealms; });
        });
        if(worldRefs.primeSuspectBeam && showRealms) worldRefs.primeSuspectBeam.rotation.y+=dt*1.4;
        if(worldRefs.nexusCrystal && worldRefs.nexusCrystal.visible){
            worldRefs.nexusCrystal.rotation.y+=dt*0.9;
            worldRefs.nexusCrystal.rotation.x+=dt*0.4;
        }

        // ── Scooter exhaust puff ──
        if(worldRefs.exhaustParticles && gameState && gameState.player.onScooter){
            const spd=Math.abs(gameState.scooter.speed||0);
            worldRefs.exhaustParticles.material.opacity = Math.min(0.5, spd*0.02);
            worldRefs.exhaustParticles.position.y = 0.4 + Math.sin(timeSec*12)*0.04;
        }

        // ── Rain ──
        if(rainSystem && gameState){
            const shouldRain = gameState.story.corruptionLevel > 50;
            rainSystem.visible = shouldRain;
            if(shouldRain && rainSystem.geometry.attributes.position){
                const pos=rainSystem.geometry.attributes.position.array;
                for(let i=1;i<pos.length;i+=3){
                    pos[i]-=16*dt;
                    if(pos[i]<0) pos[i]=40;
                }
                rainSystem.geometry.attributes.position.needsUpdate=true;
            }
        }

        // ── Duplicate NPC ──
        if(worldRefs.duplicateNpc) worldRefs.duplicateNpc.visible = showRealms || (gameState && gameState.story.ghostPingCompleted);

        window.GLITCHES && window.GLITCHES.updateGlitches(timeSec, gameState?gameState.story.corruptionLevel:0);
    }

    function render() {
        if (qualityMode !== 'low' && composer) {
            try {
                composer.render();
            } catch (e) {
                console.warn('EffectComposer render failed, falling back to WebGLRenderer:', e);
                composer = null;
                if (renderer && scene && camera) renderer.render(scene, camera);
            }
        } else if (renderer && scene && camera) {
            renderer.render(scene, camera);
        }
    }

    return {
        WORLD_SIZE, initScene, updateWorldEntities, isPositionBlocked, checkTrafficCollision,
        getScene:()=>scene, getCamera:()=>camera, getRenderer:()=>renderer,
        getInteractables:()=>interactables, getWorldRefs:()=>worldRefs,
        getColliders:()=>worldColliders,
        getGameTime:()=>gameTime, render,
        setQuality, getQuality: () => qualityMode
    };
})();
