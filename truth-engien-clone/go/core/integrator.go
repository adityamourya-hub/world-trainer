package audit

import "math"

// IntegratorType defines the symplectic algorithm.
type IntegratorType int

const (
	Verlet IntegratorType = iota
	SymplecticEuler
)

// Integrator preserves Hamiltonian invariants for physical honesty baselines.
type Integrator struct {
	Dt   float64
	Type IntegratorType
}

// SymplecticIntegrator is the elite-compatible alias used by higher-level kernels.
type SymplecticIntegrator = Integrator

// AntiCheatAuditor is the elite-compatible alias used by higher-level kernels.
type AntiCheatAuditor = Auditor

// GameDomain defines physics-capable plant domains.
type GameDomain string

const (
	DomainFusionSMC       GameDomain = "SPACESHIP_FUSION"
	DomainSemiEtch        GameDomain = "PLASMA_SHIELDS"
	DomainAeroHypersonic  GameDomain = "ATMOSPHERIC_REENTRY"
	DomainBiosphere       GameDomain = "LIFE_SUPPORT"
	DomainGeology         GameDomain = "ASTEROID_MINING"
	DomainLithiumRefinery GameDomain = "ORBITAL_REFINERY"
	DomainSolarHydrogen   GameDomain = "STAR_HARVESTING"
)

// ShipState represents a computed physical state for a domain.
type ShipState struct {
	Domain             GameDomain
	PrimaryValue       float64
	SecondaryValue     float64
	ThermalState       float64
	StabilityIndex     float64
	EnergeticIntensity float64
	TimestampUnix      int64
}

// ActuationCommand represents a machine command emitted from audited physics.
type ActuationCommand struct {
	Domain GameDomain
	Target string
	Value  float64
	Reason string
}

// SensorRaw is the normalized payload extracted from an edge device packet.
type SensorRaw struct {
	Input float64
	Temp  float64
}

// SensorPacket is a typed edge packet.
type SensorPacket struct {
	Raw      SensorRaw
	DeviceID string
}

// ActuationResult is the end-to-end output of sensor-driven actuation.
type ActuationResult struct {
	State      ShipState
	ChiCredits float64
	Command    *ActuationCommand
	Honesty    Result
}

// PythClient is a minimal live-price client abstraction.
// Replace with an on-chain client integration in production.
type PythClient struct{}

// LivePrices are market references for value mapping.
type LivePrices struct {
	ElectricityKWh float64
	H2Kg           float64
	LithiumTon     float64
}

func (p *PythClient) GetLivePrices() LivePrices {
	return LivePrices{
		ElectricityKWh: 0.085,
		H2Kg:           3.2,
		LithiumTon:     14200,
	}
}

// GameSimulationKernelElite orchestrates solver + symplectic honesty + command emission.
type GameSimulationKernelElite struct {
	rngState   uint32
	integrator *SymplecticIntegrator
	auditor    *AntiCheatAuditor
	pyth       *PythClient
}

// NewIntegrator creates a new high-precision symplectic solver.
func NewIntegrator(dt float64, iType IntegratorType) *Integrator {
	return &Integrator{
		Dt:   dt,
		Type: iType,
	}
}

// NewSymplecticIntegrator creates an elite-named integrator constructor.
func NewSymplecticIntegrator(dt float64, iType IntegratorType) *SymplecticIntegrator {
	return NewIntegrator(dt, iType)
}

// NewAntiCheatAuditor creates an elite-named physical auditor constructor.
func NewAntiCheatAuditor(threshold float64) *AntiCheatAuditor {
	return NewAuditor(threshold)
}

// NewGameSimulationKernelElite creates a deterministic elite kernel.
func NewGameSimulationKernelElite(seed uint32, dt, auditorThreshold float64) *GameSimulationKernelElite {
	if dt <= 0 {
		dt = 0.01
	}
	if auditorThreshold <= 0 {
		auditorThreshold = 0.05
	}
	return &GameSimulationKernelElite{
		rngState:   seed,
		integrator: NewSymplecticIntegrator(dt, Verlet),
		auditor:    NewAntiCheatAuditor(auditorThreshold),
		pyth:       &PythClient{},
	}
}

// Mulberry32 deterministic PRNG step.
func (u *GameSimulationKernelElite) random() float64 {
	u.rngState += 0x6D2B79F5
	t := u.rngState
	t = uint32(int32(t^t>>15) * int32(t|1))
	t ^= t + uint32(int32(t^t>>7)*int32(t|61))
	return float64((t^t>>14)>>0) / 4294967296.0
}

// Step performs a single integration step for a Hamiltonian system H = (p^2 + q^2) / 2.
// Returns (nextP, nextQ)
func (i *Integrator) Step(p, q, mass float64) (float64, float64) {
	if mass == 0 {
		mass = 1
	}
	switch i.Type {
	case Verlet:
		// Velocity Verlet: O(dt^2) stability
		halfP := p + 0.5*(-q)*i.Dt
		nextQ := q + (halfP/mass)*i.Dt
		nextP := halfP + 0.5*(-nextQ)*i.Dt
		return nextP, nextQ
	case SymplecticEuler:
		// Standard Symplectic Euler: O(dt)
		nextP := p - q*i.Dt
		nextQ := q + (nextP/mass)*i.Dt
		return nextP, nextQ
	default:
		return p, q
	}
}

// ActuateFromSensor runs solve -> symplectic honesty -> economic gating -> command generation.
func (u *GameSimulationKernelElite) ActuateFromSensor(domain GameDomain, sensorPacket SensorPacket) ActuationResult {
	state := u.Audit(domain, sensorPacket.Raw.Input, sensorPacket.Raw.Temp)
	trajectory := u.runSymplecticTrajectory(state)
	honesty := u.auditor.Audit(trajectory.predictedMovementVector, trajectory.actualMovement)

	if !honesty.IsHonest {
		return ActuationResult{State: state, ChiCredits: 0, Honesty: honesty, Command: nil}
	}

	chiCredits := u.solveValueMapping(domain, state.PrimaryValue)
	command := u.generateActuationCommand(state, honesty)

	return ActuationResult{State: state, ChiCredits: chiCredits, Honesty: honesty, Command: command}
}

func (u *GameSimulationKernelElite) runSymplecticTrajectory(state ShipState) (out struct {
	predictedMovementVector float64
	actualMovement          float64
}) {
	mass := 1.0
	p := state.EnergeticIntensity
	q := state.ThermalState
	for i := 0; i < 10; i++ {
		p, q = u.integrator.Step(p, q, mass)
	}
	out.predictedMovementVector = (p*p + q*q) / 2
	out.actualMovement = state.PrimaryValue * state.SecondaryValue
	return out
}

func (u *GameSimulationKernelElite) generateActuationCommand(state ShipState, honesty Result) *ActuationCommand {
	if state.StabilityIndex < 0.75 {
		target := "throughput"
		if state.Domain == DomainSolarHydrogen {
			target = "current_setpoint"
		}
		return &ActuationCommand{
			Domain: state.Domain,
			Target: target,
			Value:  state.PrimaryValue * 0.85,
			Reason: "E_hal safety reduction",
		}
	}
	return nil
}

func (u *GameSimulationKernelElite) solveValueMapping(domain GameDomain, output float64) float64 {
	prices := u.pyth.GetLivePrices()
	confidence := 0.85 + u.random()*0.05
	switch domain {
	case DomainSolarHydrogen:
		return output * prices.H2Kg * confidence
	case DomainLithiumRefinery:
		return output * (prices.LithiumTon / 1000.0) * confidence
	default:
		return output * prices.ElectricityKWh * confidence
	}
}

// Audit maps domain inputs into a normalized state. This is the wrapped core solver.
func (u *GameSimulationKernelElite) Audit(domain GameDomain, input, temp float64) ShipState {
	state := ShipState{
		Domain:         domain,
		PrimaryValue:   input,
		SecondaryValue: input * 0.9,
		ThermalState:   temp,
		StabilityIndex: 0.9,
	}

	switch domain {
	case DomainSolarHydrogen:
		state.SecondaryValue = input * 0.2
		state.StabilityIndex = clamp01(1.0 - math.Abs(temp-338.0)/200.0)
	case DomainLithiumRefinery:
		state.SecondaryValue = input * 15
		state.StabilityIndex = clamp01(1.0 - math.Abs(temp-0.45))
	default:
		state.StabilityIndex = 0.85 + u.random()*0.1
	}

	state.EnergeticIntensity = math.Abs(state.PrimaryValue * state.SecondaryValue)
	return state
}

func clamp01(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 1 {
		return 1
	}
	return v
}

// Vec3 is a double-precision 3D vector used by the native physics core.
type Vec3 struct {
	X float64
	Y float64
	Z float64
}

func (v Vec3) Add(other Vec3) Vec3 {
	return Vec3{X: v.X + other.X, Y: v.Y + other.Y, Z: v.Z + other.Z}
}

func (v Vec3) Sub(other Vec3) Vec3 {
	return Vec3{X: v.X - other.X, Y: v.Y - other.Y, Z: v.Z - other.Z}
}

func (v Vec3) Scale(s float64) Vec3 {
	return Vec3{X: v.X * s, Y: v.Y * s, Z: v.Z * s}
}

func (v Vec3) Dot(other Vec3) float64 {
	return v.X*other.X + v.Y*other.Y + v.Z*other.Z
}

func (v Vec3) LengthSq() float64 {
	return v.Dot(v)
}

func (v Vec3) Length() float64 {
	return math.Sqrt(v.LengthSq())
}

func (v Vec3) Normalize() Vec3 {
	len := v.Length()
	if len == 0 {
		return Vec3{}
	}
	return v.Scale(1.0 / len)
}

func (v Vec3) Cross(other Vec3) Vec3 {
	return Vec3{
		X: v.Y*other.Z - v.Z*other.Y,
		Y: v.Z*other.X - v.X*other.Z,
		Z: v.X*other.Y - v.Y*other.X,
	}
}

// RigidBody stores the minimal deterministic state for space rigid bodies.
type RigidBody struct {
	ID                int64
	Mass              float64
	InvMass           float64
	Radius            float64
	Position          Vec3
	Velocity          Vec3
	AngularVelocity   Vec3
	InertiaTensorDiag Vec3
	Fracturable       bool
	Static            bool
}

// FractureEvent reports parent-to-child breakup generated during high-energy impacts.
type FractureEvent struct {
	Frame    uint64
	ParentID int64
	ChildAID int64
	ChildBID int64
	Energy   float64
}

// SimulationConfig controls deterministic physics behavior for each shard.
type SimulationConfig struct {
	Dt                       float64
	GravityConstant          float64
	Softening                float64
	Restitution              float64
	FractureEnergyThreshold  float64
	MinFractureMass          float64
	PositionCorrectionFactor float64
	PositionCorrectionSlop   float64
}

// DefaultSimulationConfig returns stable defaults for deterministic space simulation.
func DefaultSimulationConfig() SimulationConfig {
	return SimulationConfig{
		Dt:                       1.0 / 60.0,
		GravityConstant:          0.05,
		Softening:                0.01,
		Restitution:              0.12,
		FractureEnergyThreshold:  1500,
		MinFractureMass:          0.5,
		PositionCorrectionFactor: 0.8,
		PositionCorrectionSlop:   0.00001,
	}
}

type pooledBody struct {
	rigid RigidBody
	alive bool
}

type fractureCandidate struct {
	bodyID int64
	normal Vec3
	energy float64
}

// SpaceSimulation runs deterministic n-body gravity, orbital mechanics, and impulse collisions.
type SpaceSimulation struct {
	config SimulationConfig
	frame  uint64
	nextID int64

	bodies  []*pooledBody
	pool    []*pooledBody
	accWork []Vec3
}

// NewSpaceSimulation creates a deterministic physics simulation shard.
func NewSpaceSimulation(config SimulationConfig) *SpaceSimulation {
	defaults := DefaultSimulationConfig()
	if config.Dt <= 0 {
		config.Dt = defaults.Dt
	}
	if config.GravityConstant <= 0 {
		config.GravityConstant = defaults.GravityConstant
	}
	if config.Softening <= 0 {
		config.Softening = defaults.Softening
	}
	if config.Restitution < 0 {
		config.Restitution = defaults.Restitution
	}
	if config.FractureEnergyThreshold <= 0 {
		config.FractureEnergyThreshold = defaults.FractureEnergyThreshold
	}
	if config.MinFractureMass <= 0 {
		config.MinFractureMass = defaults.MinFractureMass
	}
	if config.PositionCorrectionFactor <= 0 {
		config.PositionCorrectionFactor = defaults.PositionCorrectionFactor
	}
	if config.PositionCorrectionSlop <= 0 {
		config.PositionCorrectionSlop = defaults.PositionCorrectionSlop
	}

	return &SpaceSimulation{
		config: config,
		nextID: 1,
		bodies: make([]*pooledBody, 0, 128),
		pool:   make([]*pooledBody, 0, 64),
	}
}

// Clone creates a deep copy for deterministic parity checks.
func (s *SpaceSimulation) Clone() *SpaceSimulation {
	clone := NewSpaceSimulation(s.config)
	clone.frame = s.frame
	clone.nextID = s.nextID
	for _, body := range s.bodies {
		if !body.alive {
			continue
		}
		cp := body.rigid
		clone.addBodyWithID(cp, cp.ID)
	}
	return clone
}

// Frame returns current deterministic frame index.
func (s *SpaceSimulation) Frame() uint64 {
	return s.frame
}

// AddBody inserts a rigid body into the simulation and returns its entity id.
func (s *SpaceSimulation) AddBody(body RigidBody) int64 {
	id := s.nextID
	s.nextID++
	s.addBodyWithID(body, id)
	return id
}

// BodiesSnapshot returns deterministic body state snapshots.
func (s *SpaceSimulation) BodiesSnapshot() []RigidBody {
	out := make([]RigidBody, 0, len(s.bodies))
	for _, body := range s.bodies {
		if !body.alive {
			continue
		}
		out = append(out, body.rigid)
	}
	return out
}

// ApplyImpulse applies an external impulse to a body, useful for collision-manifold event bridges.
func (s *SpaceSimulation) ApplyImpulse(bodyID int64, impulse Vec3) bool {
	for _, body := range s.bodies {
		if !body.alive || body.rigid.ID != bodyID {
			continue
		}
		if body.rigid.InvMass == 0 {
			return false
		}
		body.rigid.Velocity = body.rigid.Velocity.Add(impulse.Scale(body.rigid.InvMass))
		return true
	}
	return false
}

// RebaseOrigin shifts all bodies by the reference body's position to preserve precision at large scales.
func (s *SpaceSimulation) RebaseOrigin(referenceID int64, threshold float64) bool {
	if threshold <= 0 {
		return false
	}

	var shift Vec3
	found := false
	for _, body := range s.bodies {
		if body.alive && body.rigid.ID == referenceID {
			shift = body.rigid.Position
			found = true
			break
		}
	}
	if !found {
		return false
	}

	if shift.LengthSq() <= threshold*threshold {
		return false
	}

	for _, body := range s.bodies {
		if !body.alive {
			continue
		}
		body.rigid.Position = body.rigid.Position.Sub(shift)
	}

	return true
}

// Step advances one frame using the configured fixed timestep.
func (s *SpaceSimulation) Step() []FractureEvent {
	return s.StepWithDelta(s.config.Dt)
}

// StepWithDelta advances one frame using velocity Verlet and impulse collision response.
func (s *SpaceSimulation) StepWithDelta(dt float64) []FractureEvent {
	if dt <= 0 {
		dt = s.config.Dt
	}

	aliveCount := s.countAlive()
	if aliveCount == 0 {
		s.frame++
		return nil
	}

	acc0 := s.computeAccelerations()

	for i, body := range s.bodies {
		if !body.alive || body.rigid.InvMass == 0 {
			continue
		}
		body.rigid.Velocity = body.rigid.Velocity.Add(acc0[i].Scale(0.5 * dt))
		body.rigid.Position = body.rigid.Position.Add(body.rigid.Velocity.Scale(dt))
	}

	acc1 := s.computeAccelerations()

	for i, body := range s.bodies {
		if !body.alive || body.rigid.InvMass == 0 {
			continue
		}
		body.rigid.Velocity = body.rigid.Velocity.Add(acc1[i].Scale(0.5 * dt))
	}

	fractureCandidates, fractureOrder := s.resolveCollisions()
	events := s.applyFractures(fractureCandidates, fractureOrder)

	s.frame++
	return events
}

// StateHash returns a deterministic hash of all active rigid bodies for replay/parity checks.
func (s *SpaceSimulation) StateHash() uint64 {
	return HashRigidBodies(s.frame, s.BodiesSnapshot())
}

// ReplaceState replaces the active simulation state with the provided frame and bodies.
// Body IDs are preserved to keep deterministic hash parity across runtimes.
func (s *SpaceSimulation) ReplaceState(frame uint64, bodies []RigidBody) {
	for _, body := range s.bodies {
		if body.alive {
			body.alive = false
			s.releaseBody(body)
		}
	}

	s.bodies = s.bodies[:0]
	s.frame = frame
	s.nextID = 1

	for _, body := range bodies {
		id := body.ID
		if id <= 0 {
			id = s.nextID
		}
		s.addBodyWithID(body, id)
	}
}

func (s *SpaceSimulation) addBodyWithID(body RigidBody, id int64) {
	b := s.allocBody()
	b.rigid = sanitizeRigidBody(body)
	b.rigid.ID = id
	b.alive = true

	if id >= s.nextID {
		s.nextID = id + 1
	}

	s.bodies = append(s.bodies, b)
}

func sanitizeRigidBody(body RigidBody) RigidBody {
	if body.Radius <= 0 {
		body.Radius = 1
	}

	if body.Static || body.Mass <= 0 {
		body.Static = true
		body.Mass = 0
		body.InvMass = 0
	} else {
		body.InvMass = 1.0 / body.Mass
	}

	if body.InertiaTensorDiag == (Vec3{}) {
		if body.Static || body.Mass == 0 {
			body.InertiaTensorDiag = Vec3{}
		} else {
			inertia := 0.4 * body.Mass * body.Radius * body.Radius
			body.InertiaTensorDiag = Vec3{X: inertia, Y: inertia, Z: inertia}
		}
	}

	return body
}

func (s *SpaceSimulation) allocBody() *pooledBody {
	if len(s.pool) > 0 {
		idx := len(s.pool) - 1
		b := s.pool[idx]
		s.pool = s.pool[:idx]
		*b = pooledBody{}
		return b
	}
	return &pooledBody{}
}

func (s *SpaceSimulation) releaseBody(body *pooledBody) {
	*body = pooledBody{}
	s.pool = append(s.pool, body)
}

func (s *SpaceSimulation) countAlive() int {
	count := 0
	for _, body := range s.bodies {
		if body.alive {
			count++
		}
	}
	return count
}

func (s *SpaceSimulation) computeAccelerations() []Vec3 {
	if cap(s.accWork) < len(s.bodies) {
		s.accWork = make([]Vec3, len(s.bodies))
	}
	acc := s.accWork[:len(s.bodies)]
	for i := range acc {
		acc[i] = Vec3{}
	}

	softeningSq := s.config.Softening * s.config.Softening

	for i := 0; i < len(s.bodies); i++ {
		bi := s.bodies[i]
		if !bi.alive {
			continue
		}

		for j := i + 1; j < len(s.bodies); j++ {
			bj := s.bodies[j]
			if !bj.alive {
				continue
			}

			delta := bj.rigid.Position.Sub(bi.rigid.Position)
			distSq := delta.LengthSq() + softeningSq
			invDist := 1.0 / math.Sqrt(distSq)
			invDist3 := invDist * invDist * invDist

			if !bi.rigid.Static && bj.rigid.Mass > 0 {
				ai := delta.Scale(s.config.GravityConstant * bj.rigid.Mass * invDist3)
				acc[i] = acc[i].Add(ai)
			}

			if !bj.rigid.Static && bi.rigid.Mass > 0 {
				aj := delta.Scale(-s.config.GravityConstant * bi.rigid.Mass * invDist3)
				acc[j] = acc[j].Add(aj)
			}
		}
	}

	return acc
}

func (s *SpaceSimulation) resolveCollisions() (map[int64]fractureCandidate, []int64) {
	fractureCandidates := make(map[int64]fractureCandidate)
	fractureOrder := make([]int64, 0)

	for i := 0; i < len(s.bodies); i++ {
		a := s.bodies[i]
		if !a.alive {
			continue
		}

		for j := i + 1; j < len(s.bodies); j++ {
			b := s.bodies[j]
			if !b.alive {
				continue
			}

			delta := b.rigid.Position.Sub(a.rigid.Position)
			distSq := delta.LengthSq()
			radiusSum := a.rigid.Radius + b.rigid.Radius
			if distSq > radiusSum*radiusSum {
				continue
			}

			dist := math.Sqrt(distSq)
			normal := Vec3{X: 1}
			if dist > 0 {
				normal = delta.Scale(1.0 / dist)
			}

			relVel := b.rigid.Velocity.Sub(a.rigid.Velocity)
			velAlongNormal := relVel.Dot(normal)

			invMassSum := a.rigid.InvMass + b.rigid.InvMass
			if invMassSum == 0 {
				continue
			}

			if velAlongNormal < 0 {
				impulseMag := -(1 + s.config.Restitution) * velAlongNormal / invMassSum
				impulse := normal.Scale(impulseMag)

				if a.rigid.InvMass > 0 {
					a.rigid.Velocity = a.rigid.Velocity.Sub(impulse.Scale(a.rigid.InvMass))
				}
				if b.rigid.InvMass > 0 {
					b.rigid.Velocity = b.rigid.Velocity.Add(impulse.Scale(b.rigid.InvMass))
				}

				reducedMass := 1.0 / invMassSum
				impactEnergy := 0.5 * reducedMass * velAlongNormal * velAlongNormal
				s.considerFracture(fractureCandidates, &fractureOrder, a.rigid, normal, impactEnergy)
				s.considerFracture(fractureCandidates, &fractureOrder, b.rigid, normal.Scale(-1), impactEnergy)
			}

			penetration := radiusSum - dist
			if penetration > 0 {
				correctionMag := math.Max(penetration-s.config.PositionCorrectionSlop, 0) / invMassSum * s.config.PositionCorrectionFactor
				correction := normal.Scale(correctionMag)
				if a.rigid.InvMass > 0 {
					a.rigid.Position = a.rigid.Position.Sub(correction.Scale(a.rigid.InvMass))
				}
				if b.rigid.InvMass > 0 {
					b.rigid.Position = b.rigid.Position.Add(correction.Scale(b.rigid.InvMass))
				}
			}
		}
	}

	return fractureCandidates, fractureOrder
}

func (s *SpaceSimulation) considerFracture(candidates map[int64]fractureCandidate, order *[]int64, body RigidBody, normal Vec3, energy float64) {
	if !body.Fracturable || body.Static || body.Mass <= s.config.MinFractureMass {
		return
	}
	if energy < s.config.FractureEnergyThreshold {
		return
	}

	candidate, exists := candidates[body.ID]
	if !exists {
		*order = append(*order, body.ID)
		candidates[body.ID] = fractureCandidate{bodyID: body.ID, normal: normal.Normalize(), energy: energy}
		return
	}

	if energy > candidate.energy {
		candidate.energy = energy
		candidate.normal = normal.Normalize()
		candidates[body.ID] = candidate
	}
}

func (s *SpaceSimulation) applyFractures(candidates map[int64]fractureCandidate, order []int64) []FractureEvent {
	events := make([]FractureEvent, 0)

	for _, id := range order {
		candidate, ok := candidates[id]
		if !ok {
			continue
		}

		parent := s.findAliveBody(id)
		if parent == nil {
			continue
		}

		mass := parent.rigid.Mass
		if !parent.rigid.Fracturable || parent.rigid.Static || mass <= s.config.MinFractureMass {
			continue
		}

		childMass := mass * 0.5
		if childMass <= s.config.MinFractureMass*0.5 {
			continue
		}

		childRadius := parent.rigid.Radius * math.Cbrt(0.5)
		normal := candidate.normal.Normalize()
		if normal == (Vec3{}) {
			normal = Vec3{X: 1}
		}
		perp := choosePerpendicular(normal)

		energySpeed := math.Sqrt(math.Max(candidate.energy, 0) / (mass + 1e-9))
		kick := math.Min(energySpeed, 20)

		childA := s.allocBody()
		childB := s.allocBody()

		childA.rigid = sanitizeRigidBody(RigidBody{
			Mass:            childMass,
			Radius:          childRadius,
			Position:        parent.rigid.Position.Add(normal.Scale(childRadius * 1.15)),
			Velocity:        parent.rigid.Velocity.Add(normal.Scale(kick)).Add(perp.Scale(0.25 * kick)),
			AngularVelocity: parent.rigid.AngularVelocity.Add(normal.Scale(0.2 * kick)),
			Fracturable:     childMass > s.config.MinFractureMass*1.5,
		})
		childA.rigid.ID = s.nextID
		s.nextID++
		childA.alive = true

		childB.rigid = sanitizeRigidBody(RigidBody{
			Mass:            childMass,
			Radius:          childRadius,
			Position:        parent.rigid.Position.Sub(normal.Scale(childRadius * 1.15)),
			Velocity:        parent.rigid.Velocity.Sub(normal.Scale(kick)).Sub(perp.Scale(0.25 * kick)),
			AngularVelocity: parent.rigid.AngularVelocity.Sub(normal.Scale(0.2 * kick)),
			Fracturable:     childMass > s.config.MinFractureMass*1.5,
		})
		childB.rigid.ID = s.nextID
		s.nextID++
		childB.alive = true

		parent.alive = false
		s.releaseBody(parent)

		s.bodies = append(s.bodies, childA, childB)

		events = append(events, FractureEvent{
			Frame:    s.frame,
			ParentID: id,
			ChildAID: childA.rigid.ID,
			ChildBID: childB.rigid.ID,
			Energy:   candidate.energy,
		})
	}

	s.compactBodies()
	return events
}

func choosePerpendicular(normal Vec3) Vec3 {
	axis := Vec3{X: 0, Y: 1, Z: 0}
	if math.Abs(normal.Y) > 0.8 {
		axis = Vec3{X: 1, Y: 0, Z: 0}
	}
	perp := normal.Cross(axis).Normalize()
	if perp == (Vec3{}) {
		return Vec3{X: 0, Y: 0, Z: 1}
	}
	return perp
}

func (s *SpaceSimulation) findAliveBody(id int64) *pooledBody {
	for _, body := range s.bodies {
		if body.alive && body.rigid.ID == id {
			return body
		}
	}
	return nil
}

func (s *SpaceSimulation) compactBodies() {
	next := s.bodies[:0]
	for _, body := range s.bodies {
		if body.alive {
			next = append(next, body)
		}
	}
	s.bodies = next
}
