package audit

import (
	"encoding/binary"
	"fmt"
	"hash/fnv"
	"math"
	"sort"
)

// Auditor audits a world model's physical trajectory.
type Auditor struct {
	Threshold float64
}

// Result of a physical honesty audit.
type Result struct {
	Residual float64
	IsHonest bool
	// Forecasted time to safety warning.
	T_warn float64
}

// NewAuditor creates a new Sovereign Physical Honesty Auditor.
func NewAuditor(threshold float64) *Auditor {
	return &Auditor{Threshold: threshold}
}

// Audit compares predicted energy changes vs actual work done.
// E_hal = | |Predicted_E| - |Actual_W| |
func (a *Auditor) Audit(predictedMovementVector, actualMovement float64) Result {
	residual := math.Abs(math.Abs(predictedMovementVector) - math.Abs(actualMovement))
	isHonest := residual < a.Threshold

	// Basic safety forecasting (linear approximation for now)
	// In the real Sovereign brain, this is a Separatrix-based ODE forecast.
	t_warn := 0.0
	if !isHonest {
		t_warn = a.Threshold / (residual + 1e-9) // Heuristic
	}

	return Result{
		Residual: residual,
		IsHonest: isHonest,
		T_warn:   t_warn,
	}
}

// FrameDigest stores deterministic state hash metadata for a simulation frame.
type FrameDigest struct {
	Frame uint64
	Hash  uint64
}

// HashHex returns hexadecimal hash representation.
func (d FrameDigest) HashHex() string {
	return fmt.Sprintf("%016x", d.Hash)
}

// HashRigidBodies computes a deterministic hash of the provided rigid body states.
// Bodies are sorted by ID before hashing to avoid ordering artifacts.
func HashRigidBodies(frame uint64, bodies []RigidBody) uint64 {
	h := fnv.New64a()

	cloned := make([]RigidBody, len(bodies))
	copy(cloned, bodies)
	sort.Slice(cloned, func(i, j int) bool {
		return cloned[i].ID < cloned[j].ID
	})

	writeUint64Hash(h, frame)
	writeUint64Hash(h, uint64(len(cloned)))

	for _, body := range cloned {
		writeInt64Hash(h, body.ID)
		writeInt64Hash(h, quantize(body.Mass))
		writeInt64Hash(h, quantize(body.Radius))
		writeInt64Hash(h, quantize(body.Position.X))
		writeInt64Hash(h, quantize(body.Position.Y))
		writeInt64Hash(h, quantize(body.Position.Z))
		writeInt64Hash(h, quantize(body.Velocity.X))
		writeInt64Hash(h, quantize(body.Velocity.Y))
		writeInt64Hash(h, quantize(body.Velocity.Z))
		writeInt64Hash(h, quantize(body.AngularVelocity.X))
		writeInt64Hash(h, quantize(body.AngularVelocity.Y))
		writeInt64Hash(h, quantize(body.AngularVelocity.Z))
	}

	return h.Sum64()
}

// BuildFrameDigest computes a deterministic digest object.
func BuildFrameDigest(frame uint64, bodies []RigidBody) FrameDigest {
	return FrameDigest{
		Frame: frame,
		Hash:  HashRigidBodies(frame, bodies),
	}
}

func quantize(value float64) int64 {
	const scale = 1e9
	return int64(math.Round(value * scale))
}

func writeUint64Hash(h interface{ Write([]byte) (int, error) }, value uint64) {
	var buf [8]byte
	binary.LittleEndian.PutUint64(buf[:], value)
	_, _ = h.Write(buf[:])
}

func writeInt64Hash(h interface{ Write([]byte) (int, error) }, value int64) {
	writeUint64Hash(h, uint64(value))
}
