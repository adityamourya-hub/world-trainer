// engine/go/cmd/wasm-main/main.go
package main

// THE REND — WEBASSEMBLY KERNEL (INSTANT BROWSER PLAY)
// Exposes the deterministic Go physics to JavaScript via syscall/js.

import (
	"encoding/json"
	"syscall/js"
	"the-rend/engine/go/pkg/sim"
)

var state *sim.SimulationState

func main() {
	js.Global().Set("Rend", map[string]interface{}{
		"NewSimulation": js.FuncOf(func(this js.Value, args []js.Value) interface{} {
			seed := args[0].Int()
			tieCount := args[1].Int()
			state = sim.NewSimulation(seed, tieCount)
			return js.ValueOf(true)
		}),
		"Step": js.FuncOf(func(this js.Value, args []js.Value) interface{} {
			if state == nil { return js.ValueOf(false) }
			
            // Apply Manual Action from JS
            action := sim.Action{
                Yaw:   args[0].Float(),
                Pitch: args[1].Float(),
                Fire:  args[2].Bool(),
            }
            sim.StepWithAction(state, action)
            
            // Return state as JSON string
            data, _ := json.Marshal(state)
			return js.ValueOf(string(data))
		}),
		"GetChecksum": js.FuncOf(func(this js.Value, args []js.Value) interface{} {
			if state == nil { return js.ValueOf("") }
			return js.ValueOf(state.FrameChecksum())
		}),
	})

	// Keep-alive channel
	<-make(chan bool)
}
