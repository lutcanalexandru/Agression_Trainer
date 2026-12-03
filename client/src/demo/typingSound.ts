// =============================================================================
// typingSound — a digital, futuristic "text printing on screen" sound
// (approved), played by useTypewriter (hooks.ts) for every character that is
// typed out on a page. Modelled on the style of the "computer text typing on
// screen" effect the user picked (Uppbeat); synthesised here with the Web
// Audio API, so no sound file is needed:
//
//   • a short, soft digital "blip": a square-wave tone, rounded off by a
//     low-pass filter, that drops a little in pitch as it fades (a chirp);
//   • a faint high "data" sparkle on top of it.
//
// Each character picks one note from a small set (BLIP_NOTES), so a run of
// characters sounds like a computer printing data, not one repeated beep.
//
// The sound is muted while a face video is playing (approved), so it never
// plays over the actor's voice: FaceMedia (VideoScreen.tsx) calls
// setVideoPlaying.
//
// Browsers only allow sound after the user has clicked or pressed a key on the
// page. Before that (e.g. the boot screen on first load) typing stays silent;
// the first click or key press unlocks it.
// =============================================================================

/** Overall loudness (0–1). Kept low so it sits under the rest of the app. */
const VOLUME = 0.07;
/** Blips closer together than this are skipped: at most ~18 a second (approved pace). */
const MIN_GAP_S = 0.055;
/** Length of one blip, in seconds. */
const BLIP_S = 0.045;
/** Notes the blips pick from, in Hz (a pentatonic set around 600–1000 Hz). */
const BLIP_NOTES = [587, 659, 784, 880, 988];
/** How far each blip's pitch drops while it fades (0.12 = 12 % lower at the end). */
const CHIRP_DROP = 0.12;
/** Low-pass cut-off that softens the square wave, in Hz. */
const SOFTEN_HZ = 2600;
/** The high "data" sparkle: pitch in Hz, length in seconds, loudness relative to VOLUME. */
const SPARKLE_HZ = 3800;
const SPARKLE_S = 0.012;
const SPARKLE_LEVEL = 0.35;

let ctx: AudioContext | null = null;
let lastBlip = 0;
let videoPlaying = false;

/** Called by the face player: true while the face video / voice clip is playing. */
export function setVideoPlaying(playing: boolean): void {
    videoPlaying = playing;
}

function getContext(): AudioContext | null {
    if (!ctx) {
        try {
            ctx = new AudioContext();
        } catch {
            return null;
        }
        // Unlock on the first user gesture (browser autoplay rule).
        const unlock = () => { ctx?.resume().catch(() => undefined); };
        window.addEventListener("pointerdown", unlock);
        window.addEventListener("keydown", unlock);
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => undefined);
    return ctx;
}

/** Plays one typing blip (silently skipped if sound isn't allowed yet). */
export function playTypeClick(): void {
    if (videoPlaying) return;
    const c = getContext();
    if (!c || c.state !== "running") return;

    const now = c.currentTime;
    if (now - lastBlip < MIN_GAP_S) return;
    lastBlip = now;

    scheduleBlip(c, c.destination, now);
}

/**
 * Schedules one blip on any audio context at time `t`, into `dest`. Used by
 * playTypeClick, and lets the sound be rendered offline (e.g. to preview it).
 */
export function scheduleBlip(c: BaseAudioContext, dest: AudioNode, t: number): void {
    // Digital blip: square tone → low-pass → fast fade, pitch dropping slightly.
    const note = BLIP_NOTES[Math.floor(Math.random() * BLIP_NOTES.length)];
    const blip = c.createOscillator();
    blip.type = "square";
    blip.frequency.setValueAtTime(note, t);
    blip.frequency.exponentialRampToValueAtTime(note * (1 - CHIRP_DROP), t + BLIP_S);
    const soften = c.createBiquadFilter();
    soften.type = "lowpass";
    soften.frequency.value = SOFTEN_HZ;
    const blipGain = c.createGain();
    blipGain.gain.setValueAtTime(0.0001, t);
    blipGain.gain.exponentialRampToValueAtTime(VOLUME, t + 0.003);
    blipGain.gain.exponentialRampToValueAtTime(0.0001, t + BLIP_S);
    blip.connect(soften).connect(blipGain).connect(dest);
    blip.start(t);
    blip.stop(t + BLIP_S);

    // High "data" sparkle: a tiny sine ping on top.
    const sparkle = c.createOscillator();
    sparkle.type = "sine";
    sparkle.frequency.value = SPARKLE_HZ + Math.random() * 600;
    const sparkleGain = c.createGain();
    sparkleGain.gain.setValueAtTime(VOLUME * SPARKLE_LEVEL, t);
    sparkleGain.gain.exponentialRampToValueAtTime(0.0001, t + SPARKLE_S);
    sparkle.connect(sparkleGain).connect(dest);
    sparkle.start(t);
    sparkle.stop(t + SPARKLE_S);
}
