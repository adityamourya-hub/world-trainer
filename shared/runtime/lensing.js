function phase(id, frame, seed) {
  return ((id * 131 + frame * 17 + seed * 7) % 360) * (Math.PI / 180);
}

export function lensingStrength(id, frame, seed = 0) {
  const value = Math.sin(phase(id, frame, seed)) * 0.5 + 0.5;
  return 0.25 + value * 0.75;
}

export function lensingRings(id, frame, seed = 0) {
  const strength = lensingStrength(id, frame, seed);
  const rings = [];
  const base = 4 + strength * 5;

  for (let i = 0; i < 3; i += 1) {
    const wobble = Math.sin(phase(id + i * 11, frame, seed)) * 0.8;
    rings.push({
      radius: base + i * 4 + wobble,
      alpha: Math.max(0.08, 0.35 - i * 0.08) * strength,
      lineWidth: Math.max(0.8, 1.8 - i * 0.3),
    });
  }

  return rings;
}

export function lensingDistortion(id, frame, distance, seed = 0) {
  const strength = lensingStrength(id, frame, seed);
  const attenuation = 1 / (1 + distance * 0.03);
  return strength * attenuation;
}
