/**
 * Procedural Web Audio soundscape for ADAM'S DELIVERY.
 * Produces warm grounded UI/scooter feedback in Act I and unsettling glitches later.
 */

window.AUDIO = (function () {
    let ctx = null;
    let engineOsc = null;
    let engineGain = null;
    let muted = false;

    function ensureCtx() {
        if (muted) return null;
        if (!ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            ctx = new AudioCtx();
        }
        if (ctx.state === "suspended") {
            ctx.resume().catch(() => {});
        }
        return ctx;
    }

    function tone(freq, duration, type = "sine", volume = 0.08, delay = 0) {
        const c = ensureCtx();
        if (!c) return;
        const now = c.currentTime + delay;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(now);
        osc.stop(now + duration + 0.02);
    }

    function playPing() {
        tone(660, 0.14, "sine", 0.07, 0);
        tone(880, 0.18, "sine", 0.06, 0.11);
    }

    function playGhostPing() {
        // Eerily identical double chime slightly detuned on repeat
        tone(740, 0.15, "triangle", 0.09, 0);
        tone(740, 0.15, "triangle", 0.09, 0.22);
        tone(370, 0.45, "sine", 0.05, 0.35);
    }

    function playShutter() {
        tone(1200, 0.04, "square", 0.05, 0);
        tone(420, 0.06, "triangle", 0.04, 0.04);
    }

    function playCrash() {
        tone(110, 0.22, "sawtooth", 0.12, 0);
        tone(75, 0.3, "square", 0.09, 0.05);
    }

    function playGlitch() {
        tone(190, 0.07, "sawtooth", 0.07, 0);
        tone(930, 0.05, "square", 0.05, 0.06);
        tone(140, 0.12, "sawtooth", 0.06, 0.12);
    }

    function playPower() {
        tone(440, 0.12, "triangle", 0.08, 0);
        tone(660, 0.18, "sine", 0.08, 0.08);
    }

    function updateScooterEngine(active, speedAbs) {
        const c = ensureCtx();
        if (!c) return;
        if (!engineOsc) {
            engineOsc = c.createOscillator();
            engineGain = c.createGain();
            engineOsc.type = "sawtooth";
            engineOsc.frequency.value = 52;
            engineGain.gain.value = 0.0001;
            engineOsc.connect(engineGain);
            engineGain.connect(c.destination);
            engineOsc.start();
        }
        const now = c.currentTime;
        if (active && !muted) {
            const targetFreq = 48 + Math.min(speedAbs, 26) * 3.8;
            const targetVol = 0.015 + Math.min(speedAbs, 26) * 0.0012;
            engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);
            engineGain.gain.setTargetAtTime(targetVol, now, 0.08);
        } else {
            engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
        }
    }

    function toggleMute() {
        muted = !muted;
        if (muted && engineGain && ctx) {
            engineGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        }
        return muted;
    }

    return {
        playPing,
        playGhostPing,
        playShutter,
        playCrash,
        playGlitch,
        playPower,
        updateScooterEngine,
        toggleMute
    };
})();
