// =============================================================================
// LiveWaveform — the "VOLUME LEVELS" sound wave, driven live by the voice clip
// (approved). A fixed row of dashes across the section, in the style of the
// Figma sound-wave image. Nothing moves sideways: each dash only grows and
// shrinks in height.
//
//   • How high the dashes go = the current loudness (RMS volume) of the clip
//     that is playing. A shouting voice fills the section; a calm one stays low.
//   • The shape across the row comes from the voice's frequency content (each
//     dash relative to the strongest band at that moment): the
//     centre dashes follow the low (strongest) voice frequencies, the outer ones
//     the higher frequencies, so the wave is tallest in the middle while speaking.
//   • The outer ends of the row (STATIC_EDGE on each side) always stay flat
//     dashes; only the middle part reacts. The same frequency range is packed
//     into fewer dashes, so neighbouring dashes differ more (sharper contrast).
//   • Silence (or no clip) = a flat, static dotted line.
//
// `analyser` comes from FaceMedia (VideoScreen.tsx), which routes the voice
// clip through the Web Audio API. With no analyser the line stays flat.
// =============================================================================

import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";

/** Dash width and gap, in screen pixels. */
const BAR_W = 5;
const BAR_GAP = 4;
/** Height of a silent dash, as a share of the full height. */
const MIN_LEVEL = 0.05;
/** Loudness that fills the full height (a shouting voice reaches about 0.4–0.5 RMS). */
const FULL_RMS = 0.5;
/** Every dash keeps at least this share of the volume height, so quiet bands still move. */
const SHAPE_FLOOR = 0.12;
/** >1 deepens the dips between strong and weak frequency bands, so it reads as a wave. */
const SHAPE_CONTRAST = 1.6;
/** Frequency bins used, centre → edge (bin 2 ≈ 90 Hz … bin 100 ≈ 4.7 kHz at 48 kHz / fftSize 1024). */
const FIRST_BIN = 2;
const BIN_SPAN = 98;
/** Share of the dashes at EACH end that never move (a flat lead-in / lead-out). */
const STATIC_EDGE = 0.15;
/** Smoothing per frame: dashes rise quickly and fall back more slowly. */
const RISE = 0.55;
const FALL = 0.18;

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

        let heights: number[] = [];
        let raf = 0;
        let wave: Float32Array<ArrayBuffer> | null = null;
        let spectrum: Uint8Array<ArrayBuffer> | null = null;

        const draw = () => {
            raf = requestAnimationFrame(draw);

            // Match the canvas to its on-screen size (the stage is CSS-scaled).
            const rect = canvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const w = Math.max(1, Math.round(rect.width * dpr));
            const h = Math.max(1, Math.round(rect.height * dpr));
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

            const step = (BAR_W + BAR_GAP) * dpr;
            const count = Math.max(1, Math.floor(w / step));
            if (heights.length !== count) heights = new Array<number>(count).fill(MIN_LEVEL);

            // 1. Volume of the playing clip (0 … 1).
            // 2. Shape: frequency energy per dash, relative to the strongest band (0 … 1).
            let volume = 0;
            const shape = new Array<number>(count).fill(0);
            // Only dashes first … last - 1 react; the ends stay flat.
            const first = Math.round(count * STATIC_EDGE);
            const last = Math.max(first + 1, count - first);
            const a = analyserRef.current;
            if (a) {
                if (!wave || wave.length !== a.fftSize) wave = new Float32Array(a.fftSize);
                if (!spectrum || spectrum.length !== a.frequencyBinCount) spectrum = new Uint8Array(a.frequencyBinCount);
                a.getFloatTimeDomainData(wave);
                a.getByteFrequencyData(spectrum);

                let sum = 0;
                for (let i = 0; i < wave.length; i++) sum += wave[i] * wave[i];
                volume = Math.min(1, Math.sqrt(sum / wave.length) / FULL_RMS);

                const half = (last - first) / 2;
                const centre = first + half;
                let peak = 0;
                let floor = 255;
                for (let i = first; i < last; i++) {
                    // Distance from the centre of the active part, 0 … 1; the two halves
                    // read neighbouring bins so the wave is not a mirror image.
                    const fromCentre = Math.abs(i + 0.5 - centre) / half;
                    const side = i < centre ? 0 : 1;
                    const bin = Math.min(spectrum.length - 1, FIRST_BIN + 2 * Math.floor(fromCentre * BIN_SPAN / 2) + side);
                    shape[i] = spectrum[bin];
                    if (shape[i] > peak) peak = shape[i];
                    if (shape[i] < floor) floor = shape[i];
                }
                // Spread the bands between the weakest (0) and strongest (1) of this moment.
                const range = Math.max(1, peak - floor);
                for (let i = first; i < last; i++) shape[i] = Math.pow((shape[i] - floor) / range, SHAPE_CONTRAST);
            }

            // Target height per dash = volume × its share; eased so dashes rise and drop smoothly.
            for (let i = 0; i < count; i++) {
                const active = i >= first && i < last;
                const target = active ? Math.max(MIN_LEVEL, volume * (SHAPE_FLOOR + (1 - SHAPE_FLOOR) * shape[i])) : MIN_LEVEL;
                const k = target > heights[i] ? RISE : FALL;
                heights[i] += (target - heights[i]) * k;
            }

            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = "rgba(238,238,204,0.8)";
            const mid = h / 2;
            const barW = BAR_W * dpr;
            const offset = (w - count * step + BAR_GAP * dpr) / 2;
            for (let i = 0; i < count; i++) {
                const barH = Math.max(2 * dpr, heights[i] * h * 0.9);
                const x = offset + i * step;
                ctx.fillRect(Math.round(x), Math.round(mid - barH / 2), Math.round(barW), Math.round(barH));
            }
        };
        raf = requestAnimationFrame(draw);
        return () => cancelAnimationFrame(raf);
    }, []);

    return <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", ...style }} />;
}
