// =============================================================================
// LiveWaveform — the "VOLUME LEVELS" sound wave, driven live by the voice clip
// (approved). It draws a scrolling row of bars, in the style of the Figma
// sound-wave image: every ~60 ms the current loudness of the voice is added on
// the right and older bars move left. When the voice is silent or has ended,
// the bars fall back to small flat dashes.
//
// `analyser` comes from FaceMedia (VideoScreen.tsx), which routes the voice
// clip through the Web Audio API. With no analyser the wave stays flat.
// =============================================================================

import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";

/** One new bar every SAMPLE_MS. */
const SAMPLE_MS = 60;
/** Bar width and gap, in screen pixels. */
const BAR_W = 5;
const BAR_GAP = 4;
/** Height of a silent bar (a short dash), as a share of the full height. */
const MIN_LEVEL = 0.05;
/** Loudness that fills the full height (a shouting voice reaches about 0.4–0.5 RMS). */
const FULL_RMS = 0.5;

interface LiveWaveformProps {
    analyser: AnalyserNode | null;
    style?: CSSProperties;
}

export function LiveWaveform({ analyser, style }: LiveWaveformProps) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const analyserRef = useRef(analyser);
    useEffect(() => { analyserRef.current = analyser; }, [analyser]);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !ctx) return;

        let levels: number[] = [];
        let raf = 0;
        let lastSample = 0;
        let samples: Float32Array<ArrayBuffer> | null = null;

        const draw = (now: number) => {
            raf = requestAnimationFrame(draw);

            // Match the canvas to its on-screen size (the stage is CSS-scaled).
            const rect = canvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const w = Math.max(1, Math.round(rect.width * dpr));
            const h = Math.max(1, Math.round(rect.height * dpr));
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

            const step = (BAR_W + BAR_GAP) * dpr;
            const count = Math.max(1, Math.floor(w / step));

            if (now - lastSample >= SAMPLE_MS) {
                lastSample = now;
                let level = 0;
                const a = analyserRef.current;
                if (a) {
                    if (!samples || samples.length !== a.fftSize) samples = new Float32Array(a.fftSize);
                    a.getFloatTimeDomainData(samples);
                    let sum = 0;
                    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
                    level = Math.min(1, Math.sqrt(sum / samples.length) / FULL_RMS);
                }
                levels.push(Math.max(MIN_LEVEL, level));
            }
            if (levels.length > count) levels = levels.slice(levels.length - count);

            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = "rgba(238,238,204,0.8)";
            const mid = h / 2;
            const barW = BAR_W * dpr;
            // Newest bar on the right; empty slots on the left show as dashes.
            for (let i = 0; i < count; i++) {
                const level = levels[levels.length - count + i] ?? MIN_LEVEL;
                const barH = Math.max(2 * dpr, level * h * 0.9);
                const x = i * step + (w - count * step + BAR_GAP * dpr) / 2;
                ctx.fillRect(Math.round(x), Math.round(mid - barH / 2), Math.round(barW), Math.round(barH));
            }
        };
        raf = requestAnimationFrame(draw);
        return () => cancelAnimationFrame(raf);
    }, []);

    return <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", ...style }} />;
}
