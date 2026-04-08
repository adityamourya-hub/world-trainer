// engine/go/pkg/sim/math.go
package sim

import "math"

// =============================================================================
// DETERMINISTIC FIXED-POINT MATH (SOVEREIGN STANDARD)
// =============================================================================
// Replaces math.Sin/Cos to prevent architecture-dependent drift.

const (
    FixedPrecision = 1000000
    SinSteps      = 3600
)

var sinLUT [SinSteps]float64

func init() {
    for i := 0; i < SinSteps; i++ {
        angle := float64(i) * 2.0 * math.Pi / float64(SinSteps)
        sinLUT[i] = math.Round(math.Sin(angle) * FixedPrecision) / FixedPrecision
    }
}

// DetSin - Deterministic Sine using LUT
func DetSin(v float64) float64 {
    angle := math.Mod(v, 2.0 * math.Pi)
    if angle < 0 { angle += 2.0 * math.Pi }
    idx := int(angle / (2.0 * math.Pi) * float64(SinSteps)) % SinSteps
    return sinLUT[idx]
}

// DetCos - Deterministic Cosine using LUT
func DetCos(v float64) float64 {
    return DetSin(v + (math.Pi / 2.0))
}

// DetSqrt - Deterministic Sqrt using fixed precision
func DetSqrt(v float64) float64 {
    return math.Round(math.Sqrt(v) * FixedPrecision) / FixedPrecision
}
