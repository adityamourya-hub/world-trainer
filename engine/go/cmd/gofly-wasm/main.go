package main

import (
	"math"
	"syscall/js"
)

type droneState struct {
	Seed    int
	X       float64
	Y       float64
	Z       float64
	VX      float64
	VY      float64
	VZ      float64
	TargetX float64
	TargetY float64
	TargetZ float64
	Armed   bool
}

var state droneState

func clamp(v, minV, maxV float64) float64 {
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}

func reset(seed int) {
	state = droneState{
		Seed:    seed,
		X:       0,
		Y:       0,
		Z:       0,
		VX:      0,
		VY:      0,
		VZ:      0,
		TargetX: 0,
		TargetY: 0,
		TargetZ: 0,
		Armed:   true,
	}
}

func stateObject() js.Value {
	obj := js.Global().Get("Object").New()
	obj.Set("seed", state.Seed)
	obj.Set("x", state.X)
	obj.Set("y", state.Y)
	obj.Set("z", state.Z)
	obj.Set("vx", state.VX)
	obj.Set("vy", state.VY)
	obj.Set("vz", state.VZ)
	obj.Set("targetX", state.TargetX)
	obj.Set("targetY", state.TargetY)
	obj.Set("targetZ", state.TargetZ)
	obj.Set("armed", state.Armed)
	return obj
}

func apiNew(this js.Value, args []js.Value) any {
	seed := 42
	if len(args) > 0 {
		seed = args[0].Int()
	}
	if seed <= 0 {
		seed = 1
	}
	reset(seed)
	return stateObject()
}

func apiTakeoff(this js.Value, args []js.Value) any {
	target := 20.0
	if len(args) > 0 {
		target = args[0].Float()
	}
	state.TargetZ = clamp(target, 1, 300)
	state.Armed = true
	return stateObject()
}

func apiLand(this js.Value, args []js.Value) any {
	state.TargetZ = 0
	return stateObject()
}

func apiSetTarget(this js.Value, args []js.Value) any {
	if len(args) >= 3 {
		state.TargetX = clamp(args[0].Float(), -500, 500)
		state.TargetY = clamp(args[1].Float(), -500, 500)
		state.TargetZ = clamp(args[2].Float(), 0, 300)
	}
	return stateObject()
}

func apiStep(this js.Value, args []js.Value) any {
	dt := 1.0 / 60.0
	if len(args) > 0 {
		dtMs := args[0].Float()
		if dtMs > 0 {
			dt = clamp(dtMs/1000.0, 1.0/240.0, 0.1)
		}
	}

	kx := state.TargetX - state.X
	ky := state.TargetY - state.Y
	kz := state.TargetZ - state.Z

	ax := kx*1.8 - state.VX*0.8
	ay := ky*1.8 - state.VY*0.8
	az := kz*2.2 - state.VZ*0.9

	state.VX += ax * dt
	state.VY += ay * dt
	state.VZ += az * dt

	speedMax := 45.0
	state.VX = clamp(state.VX, -speedMax, speedMax)
	state.VY = clamp(state.VY, -speedMax, speedMax)
	state.VZ = clamp(state.VZ, -speedMax, speedMax)

	state.X += state.VX * dt
	state.Y += state.VY * dt
	state.Z = clamp(state.Z+state.VZ*dt, 0, 300)

	if math.Abs(state.TargetZ-state.Z) < 0.05 && state.TargetZ == 0 {
		state.VZ = 0
	}

	return stateObject()
}

func apiState(this js.Value, args []js.Value) any {
	return stateObject()
}

func main() {
	reset(42)
	global := js.Global()
	global.Set("goflyNew", js.FuncOf(apiNew))
	global.Set("goflyTakeoff", js.FuncOf(apiTakeoff))
	global.Set("goflyLand", js.FuncOf(apiLand))
	global.Set("goflySetTarget", js.FuncOf(apiSetTarget))
	global.Set("goflyStep", js.FuncOf(apiStep))
	global.Set("goflyState", js.FuncOf(apiState))

	select {}
}
