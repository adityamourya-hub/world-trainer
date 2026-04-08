// renderer/app/core/UniversalPhysicsKernel.js
// =============================================================================
// The Rend — Frontend Physics Parity Kernel (TRUTH LAYER)
// =============================================================================
// This mirrors sim.go logic exactly for trajectory prediction and verification.

export const WORLD_BOUNDS = { xMin: -180, xMax: 180, yMin: 0, yMax: 260 };
export const PRECISION = 1000000;

export const round6 = (v) => Math.round(v * PRECISION) / PRECISION;

export const clamp = (v, min, max) => {
    if (isNaN(v) || !isFinite(v)) return min;
    return Math.max(min, Math.min(max, v));
};

/**
 * Deterministic PRNG — Mulberry32
 * Matches the Go implementation perfectly.
 */
export class Mulberry32 {
    constructor(seed) {
        this.state = seed >>> 0;
    }
    next() {
        this.state = (this.state + 0x6D2B79F5) | 0;
        let t = Math.imul(this.state ^ (this.state >>> 15), this.state | 1);
        t = (t + Math.imul(t ^ (t >>> 7), t | 61)) | 0;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296.0;
    }
}

/**
 * Predicts the next cinematic step for "Imagination" loops.
 */
export function predictNextStep(state) {
    const frame = state.frame;
    const seed = state.seed;
    const yaw = Math.sin((frame + seed) * 0.01);
    const pitch = Math.cos((frame + seed) * 0.011);

    const nextPos = {
        x: round6(clamp(state.xwing.position.x + yaw * 3.8, WORLD_BOUNDS.xMin, WORLD_BOUNDS.xMax)),
        y: round6(clamp(state.xwing.position.y + pitch * 2.1, WORLD_BOUNDS.yMin, WORLD_BOUNDS.yMax)),
        z: round6(state.xwing.position.z + 15.5)
    };

    return { ...state, frame: frame + 1, xwing: { ...state.xwing, position: nextPos } };
}
