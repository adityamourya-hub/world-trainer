// renderer/godot/shaders/ImaginationGhost.gdshader
shader_type spatial;

// The Rend — Imagination Horizon Ghost Shader (SOVEREIGN STANDARD)
// Renders the predicted vs real trajectory parity.

uniform vec3 ghost_color : source_color = vec3(0.0, 0.94, 1.0); // Plasma Cyan
uniform float opacity : hint_range(0.0, 1.0) = 0.4;
uniform float rim_power : hint_range(0.1, 5.0) = 2.5;
uniform float pulse_speed : hint_range(0.1, 10.0) = 1.2;

void fragment() {
    // 1. Calculate Fresnel Rim effect
    float fresnel = pow(1.0 - dot(NORMAL, VIEW), rim_power);
    
    // 2. Add temporal pulsing (Living Imagination)
    float pulse = (sin(TIME * pulse_speed) * 0.5 + 0.5) * 0.2;
    
    // 3. Output - Plasma Glow
    ALBEDO = ghost_color;
    EMISSION = ghost_color * (fresnel + pulse) * 2.0;
    ALPHA = opacity * (fresnel + 0.1);
}

void vertex() {
    // Subtle vertex displacement (Mathematical Jitter)
    VERTEX += NORMAL * sin(TIME * 5.0 + VERTEX.y * 10.0) * 0.005;
}
