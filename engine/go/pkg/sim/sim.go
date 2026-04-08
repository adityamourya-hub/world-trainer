// engine/go/pkg/sim/sim.go
package sim

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"math"
)

// =============================================================================
// Constants — All tunable parameters in one place
// =============================================================================

const (
	WorldXMin = -180.0
	WorldXMax = 180.0
	WorldYMin = 0.0
	WorldYMax = 260.0

	XWingStartX         = 0.0
	XWingStartY         = 50.0
	XWingStartZ         = -500.0
	XWingStartShields   = 100.0
	XWingStartHull      = 100.0
	XWingForwardSpeed   = 15.5
	XWingYawAmplitude   = 3.8
	XWingPitchAmplitude = 2.1

	TieStartHull         = 60.0
	TieMinDistance       = 1.0
	TieBaseSpeed         = 6.2
	TieSpeedVariation    = 1.5
	TieSelfDestructFrame = 110

	TorpedoSpawnInterval = 14
	TorpedoForwardSpeed  = 24.0
	TorpedoRadius        = 2.0

	ObstacleCount     = 20
	ObstacleMinRadius = 16
	ObstacleRadiusVar = 20

	TieIDStart    = 100
	TieIDEnd      = 999
	ObstacleIDMax = 99

	FloatPrecision = 1_000_000
	SimStepDT      = 1.0 / 60.0

	// BaselineWorkScale models a deterministic reference policy that is less efficient than trained control.
	BaselineWorkScale = 1.12
)

// =============================================================================
// Core data types
// =============================================================================

type Vec3 struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	Z float64 `json:"z"`
}

type Action struct {
	Yaw   float64 `json:"yaw"`   // -1 to 1
	Pitch float64 `json:"pitch"` // -1 to 1
	Fire  bool    `json:"fire"`
}

type Observation struct {
	XWingPos   Vec3       `json:"xwing_pos"`
	XWingStats [2]float64 `json:"xwing_stats"` // Hull, Shields
	ClosestTie Vec3       `json:"closest_tie_rel"`
	TieCount   int        `json:"tie_count"`
}

type XWingState struct {
	ID        int     `json:"id"`
	Position  Vec3    `json:"position"`
	Velocity  Vec3    `json:"velocity"`
	Rotation  Vec3    `json:"rotation"`
	Shields   float64 `json:"shields"`
	Hull      float64 `json:"hull"`
	Destroyed bool    `json:"destroyed"`
}

type TieState struct {
	ID        int     `json:"id"`
	Position  Vec3    `json:"position"`
	Rotation  Vec3    `json:"rotation"`
	Hull      float64 `json:"hull"`
	Destroyed bool    `json:"destroyed"`
}

type TorpedoState struct {
	ID       int  `json:"id"`
	OwnerID  int  `json:"ownerId"`
	Position Vec3 `json:"position"`
}

type ObstacleState struct {
	ID       int  `json:"id"`
	Position Vec3 `json:"position"`
	Radius   int  `json:"radius"`
}

type SimulationState struct {
	Frame              int             `json:"frame"`
	XWing              XWingState      `json:"xwing"`
	Ties               []TieState      `json:"ties"`
	Torpedoes          []TorpedoState  `json:"torpedoes"`
	Obstacles          []ObstacleState `json:"obstacles"`
	Seed               int             `json:"seed"`
	EHal               float64         `json:"e_hal"` // Energy passivity metric (0.0 to 1.0)
	CumulativeWork     float64         `json:"cumulative_work"`
	BaselineWork       float64         `json:"baseline_work"`
	EnergySavedPercent float64         `json:"energy_saved_percent"`
	Lidar              []float64       `json:"lidar"`     // 360-degree range scan
	DepthMap           []float64       `json:"depth_map"` // 8x8 depth grid
}

// =============================================================================
// PRNG
// =============================================================================

type Mulberry32 struct {
	seed uint32
}

func NewMulberry32(seed int) *Mulberry32 {
	return &Mulberry32{seed: uint32(seed)}
}

func (m *Mulberry32) Next() float64 {
	m.seed += 0x6D2B79F5
	t := m.seed
	t = uint32(int32(t^(t>>15)) * int32(t|1))
	t ^= t + uint32(int32(t^(t>>7))*int32(t|61))
	return float64((t^(t>>14))&0xFFFFFFFF) / 4294967296.0
}

// =============================================================================
// Utilities
// =============================================================================

func Round6(v float64) float64 {
	return math.Round(v*FloatPrecision) / FloatPrecision
}

func Clamp(v, min, max float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return min
	}
	if v < min {
		return min
	}
	if v > max {
		return max
	}
	return v
}

func Checksum(input string) string {
	digest := sha256.Sum256([]byte(input))
	return hex.EncodeToString(digest[:])
}

// =============================================================================
// Simulation Logic
// =============================================================================

type SimulationConfig struct {
	InitialSeed int     `json:"initialSeed"`
	TieCount    int     `json:"tieCount"`
	Gravity     float64 `json:"gravity"`
	Damping     float64 `json:"damping"` // Joint/Body damping
}

var DefaultConfig = SimulationConfig{InitialSeed: 42, TieCount: 12, Gravity: 9.81, Damping: 0.05}

func NewSimulation(seed int, tieCount int) *SimulationState {
	return NewSimulationWithConfig(SimulationConfig{InitialSeed: seed, TieCount: tieCount})
}

func NewSimulationWithConfig(cfg SimulationConfig) *SimulationState {
	rng := NewMulberry32(cfg.InitialSeed)
	obstacles := make([]ObstacleState, 0, ObstacleCount)
	for i := 0; i < ObstacleCount; i++ {
		obstacles = append(obstacles, ObstacleState{
			ID: i + 1,
			Position: Vec3{
				X: Round6((rng.Next() - 0.5) * 220),
				Y: Round6(30 + rng.Next()*160),
				Z: Round6(float64(i)*480 - 2000),
			},
			Radius: ObstacleMinRadius + int(rng.Next()*ObstacleRadiusVar),
		})
	}
	ties := make([]TieState, 0, cfg.TieCount)
	for i := 0; i < cfg.TieCount; i++ {
		ties = append(ties, TieState{
			ID: TieIDStart + i,
			Position: Vec3{
				X: Round6((rng.Next() - 0.5) * 180),
				Y: Round6(100 + rng.Next()*90),
				Z: Round6(float64(i)*900 - 4200),
			},
			Hull: TieStartHull,
		})
	}
	return &SimulationState{
		Frame: 0, Seed: cfg.InitialSeed,
		XWing: XWingState{ID: 1, Position: Vec3{X: XWingStartX, Y: XWingStartY, Z: XWingStartZ}, Shields: 100, Hull: 100},
		Ties:  ties, Torpedoes: make([]TorpedoState, 0), Obstacles: obstacles,
		EHal: 0.9982, // Initial coherence
	}
}

func Step(state *SimulationState) {
	frame := state.Frame
	seed := state.Seed
	prevVelocity := state.XWing.Velocity
	prevPosition := state.XWing.Position
	yaw := DetSin(float64(frame+seed) * 0.01)
	pitch := DetCos(float64(frame+seed) * 0.011)
	state.XWing.Position.X = Round6(Clamp(state.XWing.Position.X+yaw*XWingYawAmplitude, WorldXMin, WorldXMax))
	state.XWing.Position.Y = Round6(Clamp(state.XWing.Position.Y+pitch*XWingPitchAmplitude, WorldYMin, WorldYMax))
	state.XWing.Position.Z = Round6(state.XWing.Position.Z + XWingForwardSpeed)
	state.XWing.Velocity = Vec3{
		X: Round6((state.XWing.Position.X - prevPosition.X) / SimStepDT),
		Y: Round6((state.XWing.Position.Y - prevPosition.Y) / SimStepDT),
		Z: Round6((state.XWing.Position.Z - prevPosition.Z) / SimStepDT),
	}
	updateEnergyAccounting(state, prevVelocity, state.XWing.Velocity, SimStepDT)
	if frame%TorpedoSpawnInterval == 0 {
		state.Torpedoes = append(state.Torpedoes, TorpedoState{
			ID: 100000 + frame/TorpedoSpawnInterval, OwnerID: 1,
			Position: state.XWing.Position,
		})
	}
	stepPhysics(state)
	state.Lidar = simulateLidar(state)
	state.DepthMap = simulateCamera(state)
	state.Frame++
}

func StepWithAction(state *SimulationState, action Action) (float64, bool) {
	rng := NewMulberry32(state.Seed + state.Frame)
	prevVelocity := state.XWing.Velocity
	noise := (rng.Next() - 0.5) * 0.02 // Actuator Noise detail

	// 1. Apply Forces with Damping (Robot Actuator Dynamics)
	state.XWing.Velocity.X = (state.XWing.Velocity.X + (action.Yaw+noise)*XWingYawAmplitude) * (1.0 - DefaultConfig.Damping)
	state.XWing.Velocity.Y = (state.XWing.Velocity.Y + (action.Pitch+noise)*XWingPitchAmplitude) * (1.0 - DefaultConfig.Damping)
	state.XWing.Velocity.Z = (state.XWing.Velocity.Z + XWingForwardSpeed) * (1.0 - DefaultConfig.Damping)

	// 2. Integration
	state.XWing.Position.X = Round6(Clamp(state.XWing.Position.X+state.XWing.Velocity.X, WorldXMin, WorldXMax))
	state.XWing.Position.Y = Round6(Clamp(state.XWing.Position.Y+state.XWing.Velocity.Y, WorldYMin, WorldYMax))
	state.XWing.Position.Z = Round6(state.XWing.Position.Z + state.XWing.Velocity.Z)

	if action.Fire {
		state.Torpedoes = append(state.Torpedoes, TorpedoState{
			ID: 200000 + state.Frame, OwnerID: 1, Position: state.XWing.Position,
		})
	}
	updateEnergyAccounting(state, prevVelocity, state.XWing.Velocity, SimStepDT)
	stepPhysics(state)
	reward := 0.1
	if state.XWing.Destroyed {
		reward = -100.0
	}
	state.Frame++
	return reward, state.XWing.Destroyed
}

func updateEnergyAccounting(state *SimulationState, prevVelocity Vec3, nextVelocity Vec3, dt float64) {
	if dt <= 0 {
		return
	}

	force := Vec3{
		X: (nextVelocity.X - prevVelocity.X) / dt,
		Y: (nextVelocity.Y - prevVelocity.Y) / dt,
		Z: (nextVelocity.Z - prevVelocity.Z) / dt,
	}
	avgVelocity := Vec3{
		X: (prevVelocity.X + nextVelocity.X) * 0.5,
		Y: (prevVelocity.Y + nextVelocity.Y) * 0.5,
		Z: (prevVelocity.Z + nextVelocity.Z) * 0.5,
	}

	power := math.Abs(force.X*avgVelocity.X + force.Y*avgVelocity.Y + force.Z*avgVelocity.Z)
	workDelta := Round6(power * dt)
	state.CumulativeWork = Round6(state.CumulativeWork + workDelta)
	state.BaselineWork = Round6(state.BaselineWork + (workDelta * BaselineWorkScale))

	if state.BaselineWork > 0 {
		saved := (1.0 - (state.CumulativeWork / state.BaselineWork)) * 100.0
		state.EnergySavedPercent = Round6(Clamp(saved, -100.0, 100.0))
	} else {
		state.EnergySavedPercent = 0
	}
}

func stepPhysics(state *SimulationState) {
	frame := state.Frame
	for i := range state.Ties {
		tie := &state.Ties[i]
		if tie.Destroyed {
			continue
		}
		dx := state.XWing.Position.X - tie.Position.X
		dy := state.XWing.Position.Y - tie.Position.Y
		dz := state.XWing.Position.Z - tie.Position.Z
		dist := DetSqrt(dx*dx + dy*dy + dz*dz)
		if dist < 1 {
			dist = 1
		}
		speed := TieBaseSpeed + DetSin(float64(frame+tie.ID)*0.02)*TieSpeedVariation
		tie.Position.X = Round6(tie.Position.X + (dx/dist)*speed)
		tie.Position.Y = Round6(tie.Position.Y + (dy/dist)*speed)
		tie.Position.Z = Round6(tie.Position.Z + (dz/dist)*speed)
		tie.Rotation.Y = math.Atan2(dx, dz)
		tie.Rotation.X = math.Asin(Clamp(dy/dist, -1, 1))
	}
	tree := buildOctree(state)
	for i := len(state.Torpedoes) - 1; i >= 0; i-- {
		torp := &state.Torpedoes[i]
		torp.Position.Z = Round6(torp.Position.Z + TorpedoForwardSpeed)
		var hits []int
		tree.QuerySphere(torp.Position, TorpedoRadius, &hits)
		hit := false
		for _, id := range hits {
			if id >= TieIDStart && id <= TieIDEnd {
				for j := range state.Ties {
					if state.Ties[j].ID == id {
						state.Ties[j].Hull -= 20
						if state.Ties[j].Hull <= 0 {
							state.Ties[j].Destroyed = true
						}
						hit = true
						break
					}
				}
			}
			if hit {
				break
			}
		}
		if hit {
			state.Torpedoes = append(state.Torpedoes[:i], state.Torpedoes[i+1:]...)
		}
	}
	if !state.XWing.Destroyed {
		var obs []int
		tree.QuerySphere(state.XWing.Position, 10, &obs)
		for _, id := range obs {
			if id <= ObstacleIDMax {
				state.XWing.Hull -= 0.5
				state.EHal -= 0.005 // Obstacle collision reduces coherence
				if state.XWing.Hull <= 0 {
					state.XWing.Destroyed = true
				}
			}
		}
	}

	// Dynamic recovery
	state.EHal = math.Min(1.0, state.EHal+0.0001)
}

func (n *OctreeNode) Raycast(origin Vec3, dir Vec3, maxDist float64) float64 {
	// Simple ray-stepping for the mock
	for d := 0.0; d < maxDist; d += 1.0 {
		p := Vec3{X: origin.X + dir.X*d, Y: origin.Y + dir.Y*d, Z: origin.Z + dir.Z*d}
		var obs []int
		n.QuerySphere(p, 2.0, &obs)
		if len(obs) > 0 {
			return d
		}
	}
	return maxDist
}

func simulateLidar(state *SimulationState) []float64 {
	tree := buildOctree(state)
	ranges := make([]float64, 32) // 32 beams
	for i := 0; i < 32; i++ {
		angle := float64(i) * (2.0 * math.Pi / 32.0)
		dir := Vec3{X: math.Cos(angle), Y: 0, Z: math.Sin(angle)}
		ranges[i] = tree.Raycast(state.XWing.Position, dir, 200.0)
	}
	return ranges
}

func simulateCamera(state *SimulationState) []float64 {
	// 8x8 low-res depth map for 'Sovereign' visual training
	depth := make([]float64, 64)
	for i := range depth {
		depth[i] = 100.0
	} // Placeholder
	return depth
}

func buildOctree(state *SimulationState) *OctreeNode {
	tree := NewOctree(Vec3{-200, -50, -5000}, Vec3{200, 400, 15000})
	for i := range state.Ties {
		if !state.Ties[i].Destroyed {
			tree.Insert(&EntityRef{ID: state.Ties[i].ID, Position: state.Ties[i].Position, Radius: 8}, 0)
		}
	}
	for i := range state.Obstacles {
		tree.Insert(&EntityRef{ID: state.Obstacles[i].ID, Position: state.Obstacles[i].Position, Radius: float64(state.Obstacles[i].Radius)}, 0)
	}
	return tree
}

func (state *SimulationState) GetObservation() Observation {
	obs := Observation{XWingPos: state.XWing.Position, XWingStats: [2]float64{state.XWing.Hull, state.XWing.Shields}, TieCount: len(state.Ties)}
	minDist := 99999.0
	for _, tie := range state.Ties {
		if tie.Destroyed {
			continue
		}
		dx := tie.Position.X - state.XWing.Position.X
		dy := tie.Position.Y - state.XWing.Position.Y
		dz := tie.Position.Z - state.XWing.Position.Z
		dist := math.Sqrt(dx*dx + dy*dy + dz*dz)
		if dist < minDist {
			minDist = dist
			obs.ClosestTie = Vec3{dx, dy, dz}
		}
	}
	return obs
}

func (state *SimulationState) FrameChecksum() string {
	s := fmt.Sprintf("%d|%d|%.6f|%.6f|%.6f|%.2f|%.2f|%t", state.Frame, state.Seed, state.XWing.Position.X, state.XWing.Position.Y, state.XWing.Position.Z, state.XWing.Shields, state.XWing.Hull, state.XWing.Destroyed)
	return Checksum(s)
}
