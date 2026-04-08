package audit

import (
	"encoding/binary"
	"fmt"
	"io"
	"math"
)

const (
	BridgeProtocolVersion byte = 1

	BridgeMessageInit        byte = 1
	BridgeMessageSetSnapshot byte = 2
	BridgeMessageGetSnapshot byte = 3
	BridgeMessageApplyInput  byte = 4
	BridgeMessageStep        byte = 5
	BridgeMessagePing        byte = 6
	BridgeMessageShutdown    byte = 7

	BridgeStatusOK    byte = 0
	BridgeStatusError byte = 1
)

const (
	bridgeHeaderSize       = 8
	bridgeBodyFlagsSize    = 1
	bridgeSnapshotBaseSize = 84
	bridgeBodyRecordSize   = 121
	bridgeInputRecordSize  = 57
	bridgeStepRecordSize   = 12
	maxBridgePayloadSize   = 16 * 1024 * 1024
)

// BridgeHeader describes a binary bridge request/response header.
type BridgeHeader struct {
	Version     byte
	MessageType byte
	Status      byte
	Reserved    byte
	RequestID   uint32
}

// BridgePhysicsSnapshot is a full deterministic simulation snapshot for TS<->Go parity.
type BridgePhysicsSnapshot struct {
	Frame     uint64
	StateHash uint64
	Config    SimulationConfig
	Bodies    []RigidBody
}

// BridgeInputCommand represents one frame-scoped player input event.
type BridgeInputCommand struct {
	Frame             uint64
	BodyID            int64
	Impulse           Vec3
	RebaseReferenceID int64
	RebaseThreshold   float64
	ApplyImpulse      bool
	ApplyRebase       bool
}

// BridgeStepRequest advances the simulation by StepCount fixed steps.
type BridgeStepRequest struct {
	StepCount uint32
	Dt        float64
}

// BridgeApplyResult acknowledges command application.
type BridgeApplyResult struct {
	AppliedImpulse bool
	AppliedRebase  bool
}

// EncodeBridgePayload serializes a message header and body.
func EncodeBridgePayload(header BridgeHeader, body []byte) []byte {
	payload := make([]byte, bridgeHeaderSize+len(body))
	payload[0] = header.Version
	payload[1] = header.MessageType
	payload[2] = header.Status
	payload[3] = header.Reserved
	binary.LittleEndian.PutUint32(payload[4:8], header.RequestID)
	copy(payload[8:], body)
	return payload
}

// DecodeBridgePayload parses a message header and returns its body.
func DecodeBridgePayload(payload []byte) (BridgeHeader, []byte, error) {
	if len(payload) < bridgeHeaderSize {
		return BridgeHeader{}, nil, fmt.Errorf("bridge payload too small: got %d", len(payload))
	}

	header := BridgeHeader{
		Version:     payload[0],
		MessageType: payload[1],
		Status:      payload[2],
		Reserved:    payload[3],
		RequestID:   binary.LittleEndian.Uint32(payload[4:8]),
	}

	if header.Version != BridgeProtocolVersion {
		return BridgeHeader{}, nil, fmt.Errorf("unsupported bridge version: %d", header.Version)
	}

	return header, payload[8:], nil
}

// ReadFramedPayload reads a uint32-length-prefixed payload from r.
func ReadFramedPayload(r io.Reader) ([]byte, error) {
	lenBuf := make([]byte, 4)
	if _, err := io.ReadFull(r, lenBuf); err != nil {
		return nil, err
	}
	length := binary.LittleEndian.Uint32(lenBuf)
	if length == 0 {
		return nil, fmt.Errorf("invalid zero-length bridge payload")
	}
	if length > maxBridgePayloadSize {
		return nil, fmt.Errorf("bridge payload too large: %d", length)
	}
	payload := make([]byte, length)
	if _, err := io.ReadFull(r, payload); err != nil {
		return nil, err
	}
	return payload, nil
}

// WriteFramedPayload writes a uint32-length-prefixed payload to w.
func WriteFramedPayload(w io.Writer, payload []byte) error {
	if len(payload) == 0 {
		return fmt.Errorf("cannot write empty bridge payload")
	}
	if len(payload) > maxBridgePayloadSize {
		return fmt.Errorf("payload too large: %d", len(payload))
	}
	lenBuf := make([]byte, 4)
	binary.LittleEndian.PutUint32(lenBuf, uint32(len(payload)))
	if _, err := w.Write(lenBuf); err != nil {
		return err
	}
	_, err := w.Write(payload)
	return err
}

// EncodeBridgeSnapshot serializes a full simulation snapshot.
func EncodeBridgeSnapshot(snapshot BridgePhysicsSnapshot) []byte {
	count := len(snapshot.Bodies)
	buf := make([]byte, 0, bridgeSnapshotBaseSize+count*bridgeBodyRecordSize)

	buf = appendUint64(buf, snapshot.Frame)
	buf = appendUint64(buf, snapshot.StateHash)
	buf = appendFloat64(buf, snapshot.Config.Dt)
	buf = appendFloat64(buf, snapshot.Config.GravityConstant)
	buf = appendFloat64(buf, snapshot.Config.Softening)
	buf = appendFloat64(buf, snapshot.Config.Restitution)
	buf = appendFloat64(buf, snapshot.Config.FractureEnergyThreshold)
	buf = appendFloat64(buf, snapshot.Config.MinFractureMass)
	buf = appendFloat64(buf, snapshot.Config.PositionCorrectionFactor)
	buf = appendFloat64(buf, snapshot.Config.PositionCorrectionSlop)
	buf = appendUint32(buf, uint32(count))

	for _, body := range snapshot.Bodies {
		buf = appendRigidBody(buf, body)
	}

	return buf
}

// DecodeBridgeSnapshot parses a full simulation snapshot.
func DecodeBridgeSnapshot(data []byte) (BridgePhysicsSnapshot, error) {
	if len(data) < bridgeSnapshotBaseSize {
		return BridgePhysicsSnapshot{}, fmt.Errorf("snapshot too small: got %d", len(data))
	}

	offset := 0
	snapshot := BridgePhysicsSnapshot{}
	snapshot.Frame, offset = readUint64(data, offset)
	snapshot.StateHash, offset = readUint64(data, offset)
	snapshot.Config.Dt, offset = readFloat64(data, offset)
	snapshot.Config.GravityConstant, offset = readFloat64(data, offset)
	snapshot.Config.Softening, offset = readFloat64(data, offset)
	snapshot.Config.Restitution, offset = readFloat64(data, offset)
	snapshot.Config.FractureEnergyThreshold, offset = readFloat64(data, offset)
	snapshot.Config.MinFractureMass, offset = readFloat64(data, offset)
	snapshot.Config.PositionCorrectionFactor, offset = readFloat64(data, offset)
	snapshot.Config.PositionCorrectionSlop, offset = readFloat64(data, offset)

	var bodyCount uint32
	bodyCount, offset = readUint32(data, offset)

	expectedSize := bridgeSnapshotBaseSize + int(bodyCount)*bridgeBodyRecordSize
	if len(data) != expectedSize {
		return BridgePhysicsSnapshot{}, fmt.Errorf("invalid snapshot size: expected %d got %d", expectedSize, len(data))
	}

	snapshot.Bodies = make([]RigidBody, 0, bodyCount)
	for i := uint32(0); i < bodyCount; i++ {
		body, nextOffset, err := parseRigidBody(data, offset)
		if err != nil {
			return BridgePhysicsSnapshot{}, err
		}
		offset = nextOffset
		snapshot.Bodies = append(snapshot.Bodies, body)
	}

	return snapshot, nil
}

// EncodeBridgeInputCommand serializes one input command.
func EncodeBridgeInputCommand(cmd BridgeInputCommand) []byte {
	buf := make([]byte, 0, bridgeInputRecordSize)
	buf = appendUint64(buf, cmd.Frame)
	buf = appendInt64(buf, cmd.BodyID)
	buf = appendFloat64(buf, cmd.Impulse.X)
	buf = appendFloat64(buf, cmd.Impulse.Y)
	buf = appendFloat64(buf, cmd.Impulse.Z)
	buf = appendInt64(buf, cmd.RebaseReferenceID)
	buf = appendFloat64(buf, cmd.RebaseThreshold)

	flags := byte(0)
	if cmd.ApplyImpulse {
		flags |= 1
	}
	if cmd.ApplyRebase {
		flags |= 2
	}
	buf = append(buf, flags)

	return buf
}

// DecodeBridgeInputCommand parses one input command.
func DecodeBridgeInputCommand(data []byte) (BridgeInputCommand, error) {
	if len(data) != bridgeInputRecordSize {
		return BridgeInputCommand{}, fmt.Errorf("invalid input command size: expected %d got %d", bridgeInputRecordSize, len(data))
	}

	offset := 0
	cmd := BridgeInputCommand{}
	cmd.Frame, offset = readUint64(data, offset)
	cmd.BodyID, offset = readInt64(data, offset)
	cmd.Impulse.X, offset = readFloat64(data, offset)
	cmd.Impulse.Y, offset = readFloat64(data, offset)
	cmd.Impulse.Z, offset = readFloat64(data, offset)
	cmd.RebaseReferenceID, offset = readInt64(data, offset)
	cmd.RebaseThreshold, offset = readFloat64(data, offset)
	flags := data[offset]
	cmd.ApplyImpulse = (flags & 1) != 0
	cmd.ApplyRebase = (flags & 2) != 0

	return cmd, nil
}

// EncodeBridgeStepRequest serializes a step request.
func EncodeBridgeStepRequest(req BridgeStepRequest) []byte {
	buf := make([]byte, 0, bridgeStepRecordSize)
	buf = appendUint32(buf, req.StepCount)
	buf = appendFloat64(buf, req.Dt)
	return buf
}

// DecodeBridgeStepRequest parses a step request.
func DecodeBridgeStepRequest(data []byte) (BridgeStepRequest, error) {
	if len(data) != bridgeStepRecordSize {
		return BridgeStepRequest{}, fmt.Errorf("invalid step request size: expected %d got %d", bridgeStepRecordSize, len(data))
	}
	req := BridgeStepRequest{
		StepCount: binary.LittleEndian.Uint32(data[0:4]),
		Dt:        math.Float64frombits(binary.LittleEndian.Uint64(data[4:12])),
	}
	if req.StepCount == 0 {
		req.StepCount = 1
	}
	return req, nil
}

// EncodeBridgeApplyResult serializes command application status.
func EncodeBridgeApplyResult(result BridgeApplyResult) []byte {
	out := make([]byte, bridgeBodyFlagsSize)
	if result.AppliedImpulse {
		out[0] |= 1
	}
	if result.AppliedRebase {
		out[0] |= 2
	}
	return out
}

// DecodeBridgeApplyResult parses command application status.
func DecodeBridgeApplyResult(data []byte) (BridgeApplyResult, error) {
	if len(data) != bridgeBodyFlagsSize {
		return BridgeApplyResult{}, fmt.Errorf("invalid apply result size: expected %d got %d", bridgeBodyFlagsSize, len(data))
	}
	return BridgeApplyResult{
		AppliedImpulse: (data[0] & 1) != 0,
		AppliedRebase:  (data[0] & 2) != 0,
	}, nil
}

func appendRigidBody(buf []byte, body RigidBody) []byte {
	buf = appendInt64(buf, body.ID)
	buf = appendFloat64(buf, body.Mass)
	buf = appendFloat64(buf, body.Radius)

	buf = appendFloat64(buf, body.Position.X)
	buf = appendFloat64(buf, body.Position.Y)
	buf = appendFloat64(buf, body.Position.Z)

	buf = appendFloat64(buf, body.Velocity.X)
	buf = appendFloat64(buf, body.Velocity.Y)
	buf = appendFloat64(buf, body.Velocity.Z)

	buf = appendFloat64(buf, body.AngularVelocity.X)
	buf = appendFloat64(buf, body.AngularVelocity.Y)
	buf = appendFloat64(buf, body.AngularVelocity.Z)

	buf = appendFloat64(buf, body.InertiaTensorDiag.X)
	buf = appendFloat64(buf, body.InertiaTensorDiag.Y)
	buf = appendFloat64(buf, body.InertiaTensorDiag.Z)

	flags := byte(0)
	if body.Fracturable {
		flags |= 1
	}
	if body.Static {
		flags |= 2
	}
	buf = append(buf, flags)

	return buf
}

func parseRigidBody(data []byte, offset int) (RigidBody, int, error) {
	if len(data)-offset < bridgeBodyRecordSize {
		return RigidBody{}, offset, fmt.Errorf("truncated rigid body record")
	}

	body := RigidBody{}
	body.ID, offset = readInt64(data, offset)
	body.Mass, offset = readFloat64(data, offset)
	body.Radius, offset = readFloat64(data, offset)

	body.Position.X, offset = readFloat64(data, offset)
	body.Position.Y, offset = readFloat64(data, offset)
	body.Position.Z, offset = readFloat64(data, offset)

	body.Velocity.X, offset = readFloat64(data, offset)
	body.Velocity.Y, offset = readFloat64(data, offset)
	body.Velocity.Z, offset = readFloat64(data, offset)

	body.AngularVelocity.X, offset = readFloat64(data, offset)
	body.AngularVelocity.Y, offset = readFloat64(data, offset)
	body.AngularVelocity.Z, offset = readFloat64(data, offset)

	body.InertiaTensorDiag.X, offset = readFloat64(data, offset)
	body.InertiaTensorDiag.Y, offset = readFloat64(data, offset)
	body.InertiaTensorDiag.Z, offset = readFloat64(data, offset)

	flags := data[offset]
	offset++
	body.Fracturable = (flags & 1) != 0
	body.Static = (flags & 2) != 0

	return body, offset, nil
}

func appendUint32(buf []byte, value uint32) []byte {
	var tmp [4]byte
	binary.LittleEndian.PutUint32(tmp[:], value)
	return append(buf, tmp[:]...)
}

func appendUint64(buf []byte, value uint64) []byte {
	var tmp [8]byte
	binary.LittleEndian.PutUint64(tmp[:], value)
	return append(buf, tmp[:]...)
}

func appendInt64(buf []byte, value int64) []byte {
	return appendUint64(buf, uint64(value))
}

func appendFloat64(buf []byte, value float64) []byte {
	return appendUint64(buf, math.Float64bits(value))
}

func readUint32(data []byte, offset int) (uint32, int) {
	return binary.LittleEndian.Uint32(data[offset : offset+4]), offset + 4
}

func readUint64(data []byte, offset int) (uint64, int) {
	return binary.LittleEndian.Uint64(data[offset : offset+8]), offset + 8
}

func readInt64(data []byte, offset int) (int64, int) {
	value, next := readUint64(data, offset)
	return int64(value), next
}

func readFloat64(data []byte, offset int) (float64, int) {
	value, next := readUint64(data, offset)
	return math.Float64frombits(value), next
}
