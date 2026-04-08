// renderer/godot/shaders/SafetyEnvelope.gdshader
shader_type spatial;

// The Rend — Safety Envelope Shader (SDF WIREFRAME)
// Visualizes the SeparatrixSafety boundaries and E_hal passivity.

uniform vec3 line_color : source_color = vec3(1.0, 0.3, 0.0); // Molten Orange
uniform float pulse_speed : hint_range(0.1, 10.0) = 2.0;
uniform float line_thickness : hint_range(0.01, 0.1) = 0.02;

void fragment() {
    // 1. Calculate pulsing wireframe based on UV or generated Grid
    vec2 grid = abs(fract(UV * 20.0 - 0.5) - 0.5) / line_thickness;
    float edge = min(grid.x, grid.y);
    float mask = step(edge, 1.0);
    
    // 2. React to E_hal (Pulsing Intensity)
    float pulse = sin(TIME * pulse_speed) * 0.5 + 0.5;
    
    // 3. Output
    ALBEDO = line_color;
    EMISSION = line_color * mask * pulse * 3.0;
    ALPHA = mask * 0.3;
}
