// renderer/godot/shaders/EHalGraphUI.gdshader
shader_type canvas_item;

// The Rend — E_hal Graph UI Shader
// Visualizes physical honesty as a reactive energy bar.

uniform float value : hint_range(0.0, 1.0) = 0.9245;

void fragment() {
    float bar = smoothstep(0.0, 1.0, UV.y);
    
    // Dynamic color: Red (Unstable) to Emerald (Stable)
    vec3 color = mix(vec3(1.0, 0.3, 0.3), vec3(0.0, 1.0, 0.6), value);
    
    // Scanline/Holographic effect
    float scanline = sin(UV.y * 100.0 + TIME * 10.0) * 0.1;
    
    COLOR = vec4(color + scanline, step(UV.x, value) * 0.9);
    
    // Pulse on stability (Physical Honesty Glow)
    if (value > 0.9) {
        COLOR.rgb += vec3(0.0, 0.8, 0.4) * sin(TIME * 12.0) * 0.2;
    }
}
