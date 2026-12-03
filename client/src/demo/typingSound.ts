// =============================================================================
// typingSound — an old-school console "typing" click (approved), played by
// useTypewriter (hooks.ts) for every character that is typed out on a page.
//
// The click is synthesised with the Web Audio API, so no sound file is needed:
// a very short burst of filtered noise (the key "tick") plus a tiny low thump
// (the body of an old terminal). Each click gets a slightly different pitch so
// a run of characters doesn't sound like one repeated sample.
//
// The clicks are muted while a face video is playing (approved), so they never
// play over the actor's voice: FaceMedia (VideoScreen.tsx) calls setVideoPlaying.
//
// Browsers only allow sound after the user has clicked or pressed a key on the
// page. Before that (e.g. the boot screen on first load) typing stays silent;
// the first click or key press unlocks it.
// =============================================================================

/** Overall loudness (0–1). Kept low so it sits under the voice clips. */
const VOLUME = 0.12;
/** Clicks closer together than this are skipped (fast typing stays a rattle, not a buzz). */
const MIN_GAP_S = 0.035;
/** Length of one click, in seconds. */
const CLICK_S = 0.028;

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let lastClick = 0;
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

/** Plays one typing click (silently skipped if sound isn't allowed yet). */
export function playTypeClick(): void {
    if (videoPlaying) return;
    const c = getContext();
    if (!c || c.state !== "running") return;

    const now = c.currentTime;
    if (now - lastClick < MIN_GAP_S) return;
    lastClick = now;

    if (!noise) {
        noise = c.createBuffer(1, Math.ceil(c.sampleRate * CLICK_S), c.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }

    // Key "tick": band-passed noise with a fast decay.
    const tick = c.createBufferSource();
    tick.buffer = noise;
    const band = c.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 2400 + Math.random() * 1400;
    band.Q.value = 1.4;
    const tickGain = c.createGain();
    tickGain.gain.setValueAtTime(VOLUME, now);
    tickGain.gain.exponentialRampToValueAtTime(0.0001, now + CLICK_S);
    tick.connect(band).connect(tickGain).connect(c.destination);
    tick.start(now);
    tick.stop(now + CLICK_S);

    // Terminal "thump": a short, low square blip under the tick.
    const thump = c.createOscillator();
    thump.type = "square";
    thump.frequency.value = 140 + Math.random() * 40;
    const thumpGain = c.createGain();
    thumpGain.gain.setValueAtTime(VOLUME * 0.25, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + CLICK_S * 0.8);
    thump.connect(thumpGain).connect(c.destination);
    thump.start(now);
    thump.stop(now + CLICK_S);
}
