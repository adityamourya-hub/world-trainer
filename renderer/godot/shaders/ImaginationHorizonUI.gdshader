// renderer/godot/shaders/ImaginationHorizonUI.gdshader
shader_type canvas_item;

// The Rend — Imagination Horizon UI Shader (CANVAS ITEM)
// Blends real vs predicted trajectories with chromatic aberration.

uniform float coherence : hint_range(0.0, 1.0) = 0.998;

void fragment() {
    vec4 base_color = texture(TEXTURE, UV);
    
    // Ghost effect (Offset for 'Imagination' visual)
    vec4 ghost_color = texture(TEXTURE, UV + vec2(0.005, 0.0) * (1.0 - coherence));
    
    // Plasma Cyan tint
    ghost_color.rgb *= vec3(0.0, 1.0, 1.0);
    ghost_color.a *= 0.45 * (1.0 + sin(TIME * 8.0) * 0.1);
    
    // Deviation highlight
    float deviation = 1.0 - coherence;
    COLOR = mix(base_color, ghost_color, deviation * 0.7);
    
    // Pulsing edge when coherence is high (The Sovereign Glow)
    if (coherence > 0.99) {
        COLOR.rgb += vec3(0.0, 0.8, 1.0) * sin(TIME * 15.0) * 0.15;
    }
}
