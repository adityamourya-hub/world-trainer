package audit

import (
	"bytes"
	"testing"
)

func TestBridgeSnapshotRoundTrip(t *testing.T) {
	config := DefaultSimulationConfig()
	snapshot := BridgePhysicsSnapshot{
		Frame:     42,
		StateHash: 0x1234abcd,
		Config:    config,
		Bodies: []RigidBody{
			{
				ID:                1,
				Mass:              10,
				Radius:            2,
				Position:          Vec3{X: 1, Y: 2, Z: 3},
				Velocity:          Vec3{X: 4, Y: 5, Z: 6},
				AngularVelocity:   Vec3{X: 0.1, Y: 0.2, Z: 0.3},
				InertiaTensorDiag: Vec3{X: 16, Y: 16, Z: 16},
				Fracturable:       true,
			},
			{
				ID:       2,
				Mass:     0,
				Radius:   3,
				Position: Vec3{X: -1, Y: -2, Z: -3},
				Static:   true,
			},
		},
	}

	encoded := EncodeBridgeSnapshot(snapshot)
	decoded, err := DecodeBridgeSnapshot(encoded)
	if err != nil {
		t.Fatalf("DecodeBridgeSnapshot failed: %v", err)
	}

	if decoded.Frame != snapshot.Frame {
		t.Fatalf("frame mismatch: got %d want %d", decoded.Frame, snapshot.Frame)
	}
	if decoded.StateHash != snapshot.StateHash {
		t.Fatalf("state hash mismatch: got %d want %d", decoded.StateHash, snapshot.StateHash)
	}
	if len(decoded.Bodies) != len(snapshot.Bodies) {
		t.Fatalf("body count mismatch: got %d want %d", len(decoded.Bodies), len(snapshot.Bodies))
	}

	for i := range snapshot.Bodies {
		if decoded.Bodies[i].ID != snapshot.Bodies[i].ID {
			t.Fatalf("body id mismatch at %d: got %d want %d", i, decoded.Bodies[i].ID, snapshot.Bodies[i].ID)
		}
		if decoded.Bodies[i].Static != snapshot.Bodies[i].Static {
			t.Fatalf("body static mismatch at %d", i)
		}
		if decoded.Bodies[i].Fracturable != snapshot.Bodies[i].Fracturable {
			t.Fatalf("body fracturable mismatch at %d", i)
		}
	}
}

func TestBridgeInputRoundTrip(t *testing.T) {
	input := BridgeInputCommand{
		Frame:             77,
		BodyID:            12,
		Impulse:           Vec3{X: 0.5, Y: -1.25, Z: 2.75},
		RebaseReferenceID: 2,
		RebaseThreshold:   999.5,
		ApplyImpulse:      true,
		ApplyRebase:       true,
	}

	encoded := EncodeBridgeInputCommand(input)
	decoded, err := DecodeBridgeInputCommand(encoded)
	if err != nil {
		t.Fatalf("DecodeBridgeInputCommand failed: %v", err)
	}

	if decoded.Frame != input.Frame || decoded.BodyID != input.BodyID {
		t.Fatalf("decoded identity mismatch: got frame=%d body=%d", decoded.Frame, decoded.BodyID)
	}
	if decoded.Impulse != input.Impulse {
		t.Fatalf("impulse mismatch: got %+v want %+v", decoded.Impulse, input.Impulse)
	}
	if !decoded.ApplyImpulse || !decoded.ApplyRebase {
		t.Fatalf("flags mismatch: %+v", decoded)
	}
}

func TestBridgePayloadFramingRoundTrip(t *testing.T) {
	header := BridgeHeader{
		Version:     BridgeProtocolVersion,
		MessageType: BridgeMessagePing,
		Status:      BridgeStatusOK,
		RequestID:   999,
	}
	body := []byte("payload")
	payload := EncodeBridgePayload(header, body)

	var wire bytes.Buffer
	if err := WriteFramedPayload(&wire, payload); err != nil {
		t.Fatalf("WriteFramedPayload failed: %v", err)
	}

	decodedFrame, err := ReadFramedPayload(&wire)
	if err != nil {
		t.Fatalf("ReadFramedPayload failed: %v", err)
	}

	decodedHeader, decodedBody, err := DecodeBridgePayload(decodedFrame)
	if err != nil {
		t.Fatalf("DecodeBridgePayload failed: %v", err)
	}

	if decodedHeader.RequestID != header.RequestID || decodedHeader.MessageType != header.MessageType {
		t.Fatalf("decoded header mismatch: %+v", decodedHeader)
	}
	if string(decodedBody) != string(body) {
		t.Fatalf("decoded body mismatch: got %q want %q", string(decodedBody), string(body))
	}
}
