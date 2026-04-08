package main

import (
	"fmt"
	"io"
	"os"

	audit "truth-engien/go/core"
)

type bridgeServer struct {
	sim    *audit.SpaceSimulation
	config audit.SimulationConfig
}

func newBridgeServer() *bridgeServer {
	cfg := normalizeConfig(audit.DefaultSimulationConfig())
	return &bridgeServer{
		sim:    audit.NewSpaceSimulation(cfg),
		config: cfg,
	}
}

func (s *bridgeServer) snapshot() audit.BridgePhysicsSnapshot {
	bodies := s.sim.BodiesSnapshot()
	frame := s.sim.Frame()
	return audit.BridgePhysicsSnapshot{
		Frame:     frame,
		StateHash: audit.HashRigidBodies(frame, bodies),
		Config:    s.config,
		Bodies:    bodies,
	}
}

func (s *bridgeServer) resetWithSnapshot(snapshot audit.BridgePhysicsSnapshot) {
	s.config = normalizeConfig(snapshot.Config)
	s.sim = audit.NewSpaceSimulation(s.config)
	s.sim.ReplaceState(snapshot.Frame, snapshot.Bodies)
}

func (s *bridgeServer) handle(messageType byte, body []byte) ([]byte, bool, error) {
	switch messageType {
	case audit.BridgeMessageInit:
		if len(body) > 0 {
			snapshot, err := audit.DecodeBridgeSnapshot(body)
			if err != nil {
				return nil, false, err
			}
			s.resetWithSnapshot(snapshot)
		} else {
			s.resetWithSnapshot(audit.BridgePhysicsSnapshot{Config: audit.DefaultSimulationConfig()})
		}
		return audit.EncodeBridgeSnapshot(s.snapshot()), false, nil

	case audit.BridgeMessageSetSnapshot:
		snapshot, err := audit.DecodeBridgeSnapshot(body)
		if err != nil {
			return nil, false, err
		}
		s.resetWithSnapshot(snapshot)
		return audit.EncodeBridgeSnapshot(s.snapshot()), false, nil

	case audit.BridgeMessageGetSnapshot:
		return audit.EncodeBridgeSnapshot(s.snapshot()), false, nil

	case audit.BridgeMessageApplyInput:
		cmd, err := audit.DecodeBridgeInputCommand(body)
		if err != nil {
			return nil, false, err
		}

		result := audit.BridgeApplyResult{}
		if cmd.ApplyImpulse {
			result.AppliedImpulse = s.sim.ApplyImpulse(cmd.BodyID, cmd.Impulse)
		}
		if cmd.ApplyRebase {
			result.AppliedRebase = s.sim.RebaseOrigin(cmd.RebaseReferenceID, cmd.RebaseThreshold)
		}
		return audit.EncodeBridgeApplyResult(result), false, nil

	case audit.BridgeMessageStep:
		req, err := audit.DecodeBridgeStepRequest(body)
		if err != nil {
			return nil, false, err
		}

		dt := req.Dt
		if dt <= 0 {
			dt = s.config.Dt
		}
		for i := uint32(0); i < req.StepCount; i++ {
			s.sim.StepWithDelta(dt)
		}
		return audit.EncodeBridgeSnapshot(s.snapshot()), false, nil

	case audit.BridgeMessagePing:
		return audit.EncodeBridgeSnapshot(s.snapshot()), false, nil

	case audit.BridgeMessageShutdown:
		return audit.EncodeBridgeSnapshot(s.snapshot()), true, nil
	}

	return nil, false, fmt.Errorf("unknown bridge message type: %d", messageType)
}

func writeResponse(header audit.BridgeHeader, body []byte) error {
	payload := audit.EncodeBridgePayload(header, body)
	return audit.WriteFramedPayload(os.Stdout, payload)
}

func normalizeConfig(cfg audit.SimulationConfig) audit.SimulationConfig {
	defaults := audit.DefaultSimulationConfig()
	if cfg.Dt <= 0 {
		cfg.Dt = defaults.Dt
	}
	if cfg.GravityConstant <= 0 {
		cfg.GravityConstant = defaults.GravityConstant
	}
	if cfg.Softening <= 0 {
		cfg.Softening = defaults.Softening
	}
	if cfg.Restitution < 0 {
		cfg.Restitution = defaults.Restitution
	}
	if cfg.FractureEnergyThreshold <= 0 {
		cfg.FractureEnergyThreshold = defaults.FractureEnergyThreshold
	}
	if cfg.MinFractureMass <= 0 {
		cfg.MinFractureMass = defaults.MinFractureMass
	}
	if cfg.PositionCorrectionFactor <= 0 {
		cfg.PositionCorrectionFactor = defaults.PositionCorrectionFactor
	}
	if cfg.PositionCorrectionSlop <= 0 {
		cfg.PositionCorrectionSlop = defaults.PositionCorrectionSlop
	}
	return cfg
}

func main() {
	server := newBridgeServer()

	for {
		payload, err := audit.ReadFramedPayload(os.Stdin)
		if err != nil {
			if err == io.EOF || err == io.ErrUnexpectedEOF {
				return
			}
			_, _ = os.Stderr.WriteString("bridge read error: " + err.Error() + "\n")
			return
		}

		reqHeader, reqBody, err := audit.DecodeBridgePayload(payload)
		if err != nil {
			respHeader := audit.BridgeHeader{
				Version:     audit.BridgeProtocolVersion,
				MessageType: 0,
				Status:      audit.BridgeStatusError,
			}
			_ = writeResponse(respHeader, []byte(err.Error()))
			continue
		}

		respHeader := audit.BridgeHeader{
			Version:     audit.BridgeProtocolVersion,
			MessageType: reqHeader.MessageType,
			Status:      audit.BridgeStatusOK,
			RequestID:   reqHeader.RequestID,
		}

		respBody, shouldStop, handleErr := server.handle(reqHeader.MessageType, reqBody)
		if handleErr != nil {
			respHeader.Status = audit.BridgeStatusError
			respBody = []byte(handleErr.Error())
		}

		if err := writeResponse(respHeader, respBody); err != nil {
			_, _ = os.Stderr.WriteString("bridge write error: " + err.Error() + "\n")
			return
		}

		if shouldStop {
			return
		}
	}
}
