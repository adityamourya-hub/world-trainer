// engine/go/pkg/sim/lib.go
package main

/*
#include <stdlib.h>
#include <stdbool.h>

typedef struct {
    double x;
    double y;
    double z;
} Vec3C;

typedef struct {
    Vec3C xwing_pos;
    double xwing_stats[2];
    int tie_count;
} ObservationC;
*/
import "C"

import (
    "unsafe"
    "the-rend/engine/go/pkg/sim"
)

// Exported for CGo

//export NewSimulationNative
func NewSimulationNative(seed int, tieCount int) unsafe.Pointer {
    s := sim.NewSimulation(seed, tieCount)
    return unsafe.Pointer(s)
}

//export StepWithActionNative
func StepWithActionNative(ptr unsafe.Pointer, yaw float64, pitch float64, fire bool) (float64, bool) {
    state := (*sim.SimulationState)(ptr)
    action := sim.Action{Yaw: yaw, Pitch: pitch, Fire: fire}
    return sim.StepWithAction(state, action)
}

//export GetObservationNative
func GetObservationNative(ptr unsafe.Pointer) C.ObservationC {
    state := (*sim.SimulationState)(ptr)
    obs := state.GetObservation()
    
    return C.ObservationC{
        xwing_pos: C.Vec3C{x: C.double(obs.XWingPos.X), y: C.double(obs.XWingPos.Y), z: C.double(obs.XWingPos.Z)},
        xwing_stats: [2]C.double{C.double(obs.XWingStats[0]), C.double(obs.XWingStats[1])},
        tie_count: C.int(obs.TieCount),
    }
}

func main() {} // Required for cgo
