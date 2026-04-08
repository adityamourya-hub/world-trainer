// src/hardware/controller.go
// =============================================================================
// The Rend — Hardware Control Layer (ACTUATOR BRIDGE)
// =============================================================================
// Maps TSGA Physics States to real-world actuator PWM signals.

package hardware

import (
	"fmt"
	"math"
)

type ThrusterCommand struct {
	ID    int     // Thruster ID (0-5)
	Power float64 // 0.0 to 1.0
}

/**
 * Controller manages the mapping between the Sovereign Physics Kernel
 * and the actual BCI / Robotic hardware.
 */
type Controller struct {
	ThrusterPins []int
	IsActive     bool
}

/**
 * SyncState translates a Vec3 force/acceleration from the sim into 
 * hardware-level thruster commands.
 */
func (c *Controller) SyncState(forceX, forceY, forceZ float64) []ThrusterCommand {
	if !c.IsActive {
		return nil
	}

	// Simplified mapping for a 6-thruster configuration
	cmds := make([]ThrusterCommand, 6)
	
	// Normalize forces to 0.0-1.0 range based on hardware max
	powerZ := math.Abs(forceZ) / 20.0 
	
	for i := 0; i < 6; i++ {
		cmds[i] = ThrusterCommand{
			ID:    i,
			Power: math.Min(1.0, powerZ + (float64(i)*0.01)), // Add subtle bias per thruster
		}
	}
	
	fmt.Printf("[HARDWARE] Syncing states: Z_Power=%.4f\n", powerZ)
	return cmds
}

func NewController() *Controller {
	return &Controller{
		ThrusterPins: []int{12, 13, 14, 15, 16, 17},
		IsActive:     true,
	}
}
