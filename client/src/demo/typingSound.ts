// =============================================================================
// typingSound — a soft digital "text printing on screen" sound (approved),
// played by useTypewriter (hooks.ts) for every character that is typed out on
// a page. Synthesised with the Web Audio API, so no sound file is needed.
//
// "Less click" version (user request): each character is a soft, rounded
// digital "bip" rather than a tick:
//   • it fades in over a few milliseconds instead of starting at full volume
//     (an instant start is what makes the "click");
//   • a triangle tone (rounder than a square wave) with a quiet sine an octave
//     below it for body, gently low-pass filtered;
//   • a small pitch drop as it fades, and a soft tail.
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
const VOLUME = 0.1;
/** Blips closer together than this are skipped: at most ~18 a second (approved pace). */
const MIN_GAP_S = 0.055;
/** Fade-in time, in seconds: long enough that there is no click at the start. */
const ATTACK_S = 0.008;
/** Total length of one blip, in seconds (fade-in + soft tail). */
const BLIP_S = 0.07;
/** Notes the blips pick from, in Hz (a pentatonic set around 520–880 Hz). */
const BLIP_NOTES = [523, 587, 659, 784, 880];
/** How far each blip's pitch drops while it fades (0.06 = 6 % lower at the end). */
const CHIRP_DROP = 0.06;
/** Loudness of the sine an octave below, relative to the main tone. */
const BODY_LEVEL = 0.5;
/** Low-pass cut-off that keeps the tone soft, in Hz. */
const SOFTEN_HZ = 1800;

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
    const note = BLIP_NOTES[Math.floor(Math.random() * BLIP_NOTES.length)];
    const end = t + BLIP_S;

    // Shared soft envelope: fade in (no click), then a smooth exponential tail.
    const envelope = c.createGain();
    envelope.gain.setValueAtTime(0, t);
    envelope.gain.linearRampToValueAtTime(VOLUME, t + ATTACK_S);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    const soften = c.createBiquadFilter();
    soften.type = "lowpass";
    soften.frequency.value = SOFTEN_HZ;
    soften.Q.value = 0.5;
    soften.connect(envelope).connect(dest);

    // Main tone: triangle, with a small pitch drop as it fades.
    const tone = c.createOscillator();
    tone.type = "triangle";
    tone.frequency.setValueAtTime(note, t);
    tone.frequency.exponentialRampToValueAtTime(note * (1 - CHIRP_DROP), end);
    tone.connect(soften);

    // Body: a quiet sine an octave below.
    const body = c.createOscillator();
    body.type = "sine";
    body.frequency.setValueAtTime(note / 2, t);
    body.frequency.exponentialRampToValueAtTime((note / 2) * (1 - CHIRP_DROP), end);
    const bodyGain = c.createGain();
    bodyGain.gain.value = BODY_LEVEL;
    body.connect(bodyGain).connect(soften);

    // Stop a moment after the tail has faded, so the end is silent too.
    for (const osc of [tone, body]) {
        osc.start(t);
        osc.stop(end + 0.01);
    }
}
