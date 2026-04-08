shader_type canvas_item;

// Energy Saved graph shader.
// value: normalized -100..100 mapped to 0..1
uniform float value : hint_range(0.0, 1.0) = 0.5;
uniform float trained_ratio : hint_range(0.0, 2.0) = 1.0;
uniform float baseline_ratio : hint_range(0.0, 2.0) = 1.0;

void fragment() {
vec3 bg = vec3(0.03, 0.04, 0.05);
float baseline_bar = step(UV.x, clamp(baseline_ratio * 0.5, 0.0, 1.0));
float trained_bar = step(UV.x, clamp(trained_ratio * 0.5, 0.0, 1.0));
vec3 baseline_color = vec3(0.45, 0.45, 0.5) * baseline_bar;
vec3 trained_color = vec3(0.0, 0.95, 0.75) * trained_bar;

float center_line = smoothstep(0.48, 0.5, UV.y) - smoothstep(0.5, 0.52, UV.y);
float wave = 0.5 + sin((UV.x * 36.0) + (TIME * 4.5)) * 0.1;
float sparkline = smoothstep(wave - 0.015, wave, UV.y) * (1.0 - smoothstep(wave, wave + 0.015, UV.y));

vec3 saved_color = mix(vec3(0.9, 0.25, 0.2), vec3(0.0, 1.0, 0.6), value);
vec3 color = bg;
color += baseline_color * 0.35;
color += trained_color * 0.65;
color += saved_color * sparkline * 0.9;
color += vec3(0.12, 0.14, 0.18) * center_line;

COLOR = vec4(color, 0.95);
}
