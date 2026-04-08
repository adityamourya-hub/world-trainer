package main

import (
	"encoding/json"
	"fmt"
	"math"
	"os"

	audit "truth-engien/go/core"
)

type vec3 struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	Z float64 `json:"z"`
}

type sensorEntity struct {
	EntityID      int64            `json:"entityId"`
	Domain        audit.GameDomain `json:"domain"`
	Position      vec3             `json:"position"`
	Velocity      vec3             `json:"velocity"`
	ExternalForce vec3             `json:"externalForce"`
}

type actuationCommand struct {
	Target  string  `json:"target"`
	Value   float64 `json:"value"`
	Reason  string  `json:"reason"`
	Enabled bool    `json:"enabled"`
}

type entityTickResult struct {
	EntityID       int64            `json:"entityId"`
	Domain         audit.GameDomain `json:"domain"`
	SensorInput    float64          `json:"sensorInput"`
	Temperature    float64          `json:"temperature"`
	StabilityIndex float64          `json:"stabilityIndex"`
	Command        actuationCommand `json:"command"`
	NextPosition   vec3             `json:"nextPosition"`
	NextVelocity   vec3             `json:"nextVelocity"`
}

type loopResult struct {
	Mode     string             `json:"mode"`
	Tick     int                `json:"tick"`
	Entities []entityTickResult `json:"entities"`
}

const tickDt = 0.25

func main() {
	result := loopResult{
		Mode:     "go-native",
		Tick:     1,
		Entities: runLoop(),
	}

	encoder := json.NewEncoder(os.Stdout)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(result); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func runLoop() []entityTickResult {
	entities := buildScenario()
	results := make([]entityTickResult, 0, len(entities))
	for _, entity := range entities {
		results = append(results, runTick(entity))
	}
	return results
}

func buildScenario() []sensorEntity {
	domains := []audit.GameDomain{
		audit.DomainFusionSMC,
		audit.DomainSemiEtch,
		audit.DomainAeroHypersonic,
		audit.DomainBiosphere,
		audit.DomainGeology,
		audit.DomainLithiumRefinery,
		audit.DomainSolarHydrogen,
		audit.DomainFusionSMC,
		audit.DomainSemiEtch,
		audit.DomainSolarHydrogen,
	}

	entities := make([]sensorEntity, 0, len(domains))
	for index, domain := range domains {
		entityID := int64(index + 1)
		direction := 1.0
		if index%2 != 0 {
			direction = -1.0
		}

		entities = append(entities, sensorEntity{
			EntityID: entityID,
			Domain:   domain,
			Position: vec3{
				X: 10 + float64(index)*1.75,
				Y: direction * (float64(index)*0.4 + 0.15),
				Z: 0.2 * float64(index),
			},
			Velocity: vec3{
				X: 0.3 * float64(index+1),
				Y: -0.12 * float64(index),
				Z: 0.05 * float64((index%3)-1),
			},
			ExternalForce: vec3{
				X: 0.02 * float64(index),
				Y: 0.01 * float64(index%4),
				Z: -0.015 * float64(index%2),
			},
		})
	}

	return entities
}

func runTick(entity sensorEntity) entityTickResult {
	speed := magnitude(entity.Velocity)
	forceMagnitude := magnitude(entity.ExternalForce)

	sensorInput := round6(
		entity.Position.X*0.12 +
			entity.Position.Y*0.4 +
			speed*1.75 +
			forceMagnitude*8 +
			float64(entity.EntityID)*0.1,
	)

	temperature := round6(290 + entity.Position.Z*2 + speed*6 + forceMagnitude*25)
	stabilityIndex := round6(clamp01(1 - math.Abs(temperature-targetTemperature(entity.Domain))/250 - forceMagnitude*0.05))

	target := "motor_rpm"
	if entity.Domain == audit.DomainSolarHydrogen {
		target = "current_setpoint"
	}

	value := round6(sensorInput*domainGain(entity.Domain) + (1-stabilityIndex)*12 - speed*0.25)
	reason := fmt.Sprintf("stabilized throttle for %s", entity.Domain)
	if stabilityIndex < 0.75 {
		reason = fmt.Sprintf("reduced power for %s", entity.Domain)
	}

	nextVelocity := vec3{
		X: round6(entity.Velocity.X + entity.ExternalForce.X*tickDt + value*0.01),
		Y: round6(entity.Velocity.Y + entity.ExternalForce.Y*tickDt),
		Z: round6(entity.Velocity.Z + entity.ExternalForce.Z*tickDt),
	}

	nextPosition := vec3{
		X: round6(entity.Position.X + nextVelocity.X*tickDt),
		Y: round6(entity.Position.Y + nextVelocity.Y*tickDt),
		Z: round6(entity.Position.Z + nextVelocity.Z*tickDt),
	}

	return entityTickResult{
		EntityID:       entity.EntityID,
		Domain:         entity.Domain,
		SensorInput:    sensorInput,
		Temperature:    temperature,
		StabilityIndex: stabilityIndex,
		Command: actuationCommand{
			Target:  target,
			Value:   value,
			Reason:  reason,
			Enabled: true,
		},
		NextPosition: nextPosition,
		NextVelocity: nextVelocity,
	}
}

func domainGain(domain audit.GameDomain) float64 {
	switch domain {
	case audit.DomainFusionSMC:
		return 1.12
	case audit.DomainSemiEtch:
		return 1.08
	case audit.DomainAeroHypersonic:
		return 1.14
	case audit.DomainBiosphere:
		return 0.96
	case audit.DomainGeology:
		return 1.02
	case audit.DomainLithiumRefinery:
		return 1.18
	case audit.DomainSolarHydrogen:
		return 1.24
	default:
		return 1.0
	}
}

func targetTemperature(domain audit.GameDomain) float64 {
	switch domain {
	case audit.DomainSolarHydrogen:
		return 338
	case audit.DomainLithiumRefinery:
		return 345
	case audit.DomainAeroHypersonic:
		return 410
	case audit.DomainSemiEtch:
		return 360
	case audit.DomainBiosphere:
		return 298
	case audit.DomainGeology:
		return 305
	case audit.DomainFusionSMC:
		return 390
	default:
		return 320
	}
}

func magnitude(value vec3) float64 {
	return math.Sqrt(value.X*value.X + value.Y*value.Y + value.Z*value.Z)
}

func clamp01(value float64) float64 {
	if value < 0 {
		return 0
	}
	if value > 1 {
		return 1
	}
	return value
}

func round6(value float64) float64 {
	return math.Round(value*1e6) / 1e6
}
