// renderer/app/shaders/SolidDarkShaders.js
// =============================================================================
// The Rend — SOLIDDARK GPU Visual Logic
// =============================================================================

export const WATERFALL_FRAGMENT_SHADER = `
    uniform float time;
    uniform sampler2D tData;
    varying vec2 vUv;

    void main() {
        // Viridis-inspired color mapping for spectral density
        float d = texture2D(tData, vUv).r;
        vec3 color = vec3(0.0);
        
        // SolidDark Shift: Deep blues -> Neon Greens -> White hot
        color = mix(vec3(0.01, 0.02, 0.05), vec3(0.0, 1.0, 0.53), smoothstep(0.1, 0.6, d));
        color = mix(color, vec3(0.8, 1.0, 0.9), smoothstep(0.8, 1.0, d));

        // Scanline glitch effect
        float scanline = sin(vUv.y * 800.0 + time * 10.0) * 0.04;
        color += scanline;

        gl_FragColor = vec4(color, 1.0);
    }
`;

export const SPECTRAL_VERTEX_SHADER = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

/**
 * Procedural Rayleigh Scattering for atmospheres (SovereignGlobe style)
 */
export const ATMOSPHERE_FRAGMENT_SHADER = `
    varying vec3 vNormal;
    varying vec3 vViewVec;
    
    void main() {
        float intensity = pow(0.65 - dot(vNormal, vViewVec), 4.0);
        vec3 atmosphereColor = vec3(0.0, 0.95, 0.62); // SolidDark Emerald
        gl_FragColor = vec4(atmosphereColor, 1.0) * intensity;
    }
`;
