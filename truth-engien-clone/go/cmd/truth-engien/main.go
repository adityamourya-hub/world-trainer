package main

import (
	"fmt"
	"os"
	"time"

	audit "truth-engien/go/core"
)

func main() {
	const tickHz = 60
	const durationMinutes = 10
	frameCount := uint64(durationMinutes * 60 * tickHz)
	dt := time.Second / tickHz

	fmt.Printf("Running deterministic solar-system simulation: %d frames @ %d Hz (%d minutes)\n", frameCount, tickHz, durationMinutes)

	start := time.Now()
	firstHash, firstCheckpoints, firstFractures := runTrial(frameCount, dt)
	firstElapsed := time.Since(start)

	start = time.Now()
	secondHash, secondCheckpoints, secondFractures := runTrial(frameCount, dt)
	secondElapsed := time.Since(start)

	fmt.Printf("run#1 final hash: %016x elapsed=%s fractures=%d\n", firstHash, firstElapsed.Truncate(time.Millisecond), firstFractures)
	fmt.Printf("run#2 final hash: %016x elapsed=%s fractures=%d\n", secondHash, secondElapsed.Truncate(time.Millisecond), secondFractures)

	if !hashSeriesEqual(firstCheckpoints, secondCheckpoints) || firstHash != secondHash {
		fmt.Println("DETERMINISM CHECK FAILED: frame hashes diverged")
		os.Exit(1)
	}

	fmt.Println("DETERMINISM CHECK PASSED: identical frame hashes across runs")
}

func runTrial(frameCount uint64, dt time.Duration) (uint64, []uint64, int) {
	sim := seedSolarSystem()
	checkpoints := make([]uint64, 0, frameCount/600+1)
	fractures := 0

	lastHash := audit.RunDeterministicFramesWithHash(
		frameCount,
		dt,
		func(frame uint64, step time.Duration) uint64 {
			events := sim.StepWithDelta(step.Seconds())
			fractures += len(events)

			// Precision protection for large-world coordinates.
			if frame%300 == 0 {
				_ = sim.RebaseOrigin(2, 5000)
			}

			h := sim.StateHash()
			if frame%600 == 0 || frame == frameCount {
				checkpoints = append(checkpoints, h)
			}
			return h
		},
		audit.DeterministicLoopLogicFunc(func(ctx *audit.DeterministicLoopContext) {
			if ctx.Frame%3600 == 0 {
				fmt.Printf("frame=%d simTime=%s hash=%016x\n", ctx.Frame, ctx.SimTime.Truncate(time.Second), ctx.StateHash)
			}
		}),
	)

	return lastHash, checkpoints, fractures
}

func seedSolarSystem() *audit.SpaceSimulation {
	config := audit.DefaultSimulationConfig()
	config.Dt = 1.0 / 60.0
	config.GravityConstant = 0.05
	config.Softening = 0.05
	config.Restitution = 0.04
	config.FractureEnergyThreshold = 8
	config.MinFractureMass = 0.2

	sim := audit.NewSpaceSimulation(config)

	const sunMass = 1_000_000.0
	sim.AddBody(audit.RigidBody{
		Mass:        sunMass,
		Radius:      40,
		Position:    audit.Vec3{X: 0, Y: 0, Z: 0},
		Velocity:    audit.Vec3{},
		Static:      true,
		Fracturable: false,
	})

	earthRadius := 1200.0
	earthSpeed := circularOrbitVelocity(config.GravityConstant, sunMass, earthRadius)
	sim.AddBody(audit.RigidBody{
		Mass:        15,
		Radius:      6,
		Position:    audit.Vec3{X: earthRadius, Y: 0, Z: 0},
		Velocity:    audit.Vec3{X: 0, Y: earthSpeed, Z: 0},
		Fracturable: true,
	})

	marsRadius := 1900.0
	marsSpeed := circularOrbitVelocity(config.GravityConstant, sunMass, marsRadius)
	sim.AddBody(audit.RigidBody{
		Mass:        8,
		Radius:      5,
		Position:    audit.Vec3{X: marsRadius, Y: 0, Z: 0},
		Velocity:    audit.Vec3{X: 0, Y: marsSpeed, Z: 0},
		Fracturable: true,
	})

	// Opposed asteroid pair to exercise impulse and fracture propagation.
	sim.AddBody(audit.RigidBody{
		Mass:        2.2,
		Radius:      2.5,
		Position:    audit.Vec3{X: 450, Y: -8, Z: 0},
		Velocity:    audit.Vec3{X: 0, Y: 2.2, Z: 0},
		Fracturable: true,
	})
	sim.AddBody(audit.RigidBody{
		Mass:        2.1,
		Radius:      2.5,
		Position:    audit.Vec3{X: 450, Y: 8, Z: 0},
		Velocity:    audit.Vec3{X: 0, Y: -2.2, Z: 0},
		Fracturable: true,
	})

	return sim
}

func circularOrbitVelocity(g, centralMass, orbitalRadius float64) float64 {
	if orbitalRadius <= 0 {
		return 0
	}
	return sqrt(g * centralMass / orbitalRadius)
}

func sqrt(v float64) float64 {
	if v <= 0 {
		return 0
	}
	// Newton-Raphson with deterministic fixed iterations.
	x := v
	for i := 0; i < 8; i++ {
		x = 0.5 * (x + v/x)
	}
	return x
}

func hashSeriesEqual(a, b []uint64) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
