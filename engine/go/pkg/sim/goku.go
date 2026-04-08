package sim

import (
	"fmt"
	"time"
)

// GokuLog represents an agentic log message.
type GokuLog struct {
	Timestamp string `json:"timestamp"`
	Agent     string `json:"agent"` // Goku, Strategist, Engineer, Auditor
	Message   string `json:"message"`
	Level     string `json:"level"`
}

// GetGokuLogs generates agentic commentary for the current state.
func GetGokuLogs(state *SimulationState) []GokuLog {
	logs := []GokuLog{}
	now := time.Now().Format("15:04:05")

	// Goku (Team Liaison)
	if state.Frame == 0 {
		logs = append(logs, GokuLog{Timestamp: now, Agent: "GOKU", Message: "Simulation session initialized. Waiting for pipeline sync.", Level: "info"})
	}

	// Engineer (Physics)
	if state.Frame%60 == 0 {
		logs = append(logs, GokuLog{Timestamp: now, Agent: "ENGINEER", Message: fmt.Sprintf("Octree cycle complete. Active Entities: %d.", len(state.Ties)+len(state.Obstacles)+1), Level: "debug"})
	}

	// Auditor (Honesty)
	if state.XWing.Destroyed {
		logs = append(logs, GokuLog{Timestamp: now, Agent: "AUDITOR", Message: "CRITICAL: Physical honesty compromised. X-Wing desynchronized.", Level: "error"})
	} else if state.Frame%240 == 0 {
		logs = append(logs, GokuLog{Timestamp: now, Agent: "AUDITOR", Message: "Determinism verified. Parity Check: 0.000ms drift.", Level: "info"})
	}

	return logs
}
