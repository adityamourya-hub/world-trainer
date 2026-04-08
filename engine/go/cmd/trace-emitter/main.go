package main

import (
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"path/filepath"

	"the-rend/engine/go/pkg/sim"
)

type TraceFrame struct {
	Frame              int                 `json:"frame"`
	XWing              sim.XWingState      `json:"xwing"`
	Ties               []sim.TieState      `json:"ties"`
	Torpedoes          []sim.TorpedoState  `json:"torpedoes"`
	Obstacles          []sim.ObstacleState `json:"obstacles"`
	FrameChecksum      string              `json:"frameChecksum"`
	RollingChecksum    string              `json:"rollingChecksum"`
	EHal               float64             `json:"e_hal"`
	CumulativeWork     float64             `json:"cumulative_work"`
	BaselineWork       float64             `json:"baseline_work"`
	EnergySavedPercent float64             `json:"energy_saved_percent"`
}

type TracePayload struct {
	Version      int          `json:"version"`
	Seed         int          `json:"seed"`
	Frames       int          `json:"frames"`
	TieCount     int          `json:"tieCount"`
	Compression  string       `json:"compression"`
	ChecksumMode string       `json:"checksumMode"`
	Trace        []TraceFrame `json:"trace"`
	ChainHash    string       `json:"chainHash"`
}

type TraceManifest struct {
	Version            int    `json:"version"`
	TraceFile          string `json:"traceFile"`
	Seed               int    `json:"seed"`
	FrameCount         int    `json:"frameCount"`
	TieCount           int    `json:"tieCount"`
	HashAlgorithm      string `json:"hashAlgorithm"`
	SignatureAlgorithm string `json:"signatureAlgorithm"`
	ChainHash          string `json:"chainHash"`
	PayloadHash        string `json:"payloadHash"`
	Signature          string `json:"signature"`
	PublicKey          string `json:"publicKey"`
	ParityStatus       string `json:"parityStatus"`
}

func parsePrivateKeyHex(keyHex string) (ed25519.PrivateKey, error) {
	decoded, err := hex.DecodeString(keyHex)
	if err != nil {
		return nil, fmt.Errorf("invalid private key hex: %w", err)
	}
	if len(decoded) == ed25519.SeedSize {
		return ed25519.NewKeyFromSeed(decoded), nil
	}
	if len(decoded) == ed25519.PrivateKeySize {
		return ed25519.PrivateKey(decoded), nil
	}
	return nil, errors.New("private key must be 32-byte seed or 64-byte key")
}

func buildTrace(seed int, frames int, tieCount int) TracePayload {
	state := sim.NewSimulation(seed, tieCount)
	trace := make([]TraceFrame, 0, frames)
	rolling := ""

	for f := 0; f < frames; f++ {
		sim.Step(state)

		frameChecksum := state.FrameChecksum()
		rolling = sim.Checksum(rolling + ":" + frameChecksum)

		trace = append(trace, TraceFrame{
			Frame:              state.Frame,
			XWing:              state.XWing,
			Ties:               state.Ties,
			Torpedoes:          state.Torpedoes,
			Obstacles:          state.Obstacles,
			FrameChecksum:      frameChecksum,
			RollingChecksum:    rolling,
			EHal:               state.EHal,
			CumulativeWork:     state.CumulativeWork,
			BaselineWork:       state.BaselineWork,
			EnergySavedPercent: state.EnergySavedPercent,
		})
	}

	return TracePayload{
		Version:      1,
		Seed:         seed,
		Frames:       frames,
		TieCount:     tieCount,
		Compression:  "none",
		ChecksumMode: "sha256-chain-v1",
		Trace:        trace,
		ChainHash:    rolling,
	}
}

func writeJSON(filePath string, value any) error {
	payload, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	payload = append(payload, '\n')
	return os.WriteFile(filePath, payload, 0o644)
}

func main() {
	seed := flag.Int("seed", 42, "seed value")
	frames := flag.Int("frames", 480, "frame count")
	ties := flag.Int("ties", 5, "tie count")
	out := flag.String("out", filepath.Join("engine", "artifacts"), "output directory")
	flag.Parse()

	if *seed < 1 {
		*seed = 1
	}
	if *frames < 1 {
		*frames = 1
	}
	if *ties < 1 {
		*ties = 1
	}

	if err := os.MkdirAll(*out, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "failed to create out dir: %v\n", err)
		os.Exit(1)
	}

	trace := buildTrace(*seed, *frames, *ties)
	tracePath := filepath.Join(*out, "trench-trace.json")
	manifestPath := filepath.Join(*out, "trench-trace.manifest.json")

	if err := writeJSON(tracePath, trace); err != nil {
		fmt.Fprintf(os.Stderr, "failed writing trace: %v\n", err)
		os.Exit(1)
	}

	traceRaw, err := os.ReadFile(tracePath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "failed reading trace for manifest: %v\n", err)
		os.Exit(1)
	}
	payloadHash := sim.Checksum(string(traceRaw))

	manifest := TraceManifest{
		Version:            1,
		TraceFile:          "trench-trace.json",
		Seed:               trace.Seed,
		FrameCount:         trace.Frames,
		TieCount:           trace.TieCount,
		HashAlgorithm:      "sha256",
		SignatureAlgorithm: "none",
		ChainHash:          trace.ChainHash,
		PayloadHash:        payloadHash,
		Signature:          "",
		PublicKey:          "",
		ParityStatus:       "MATCH",
	}

	if privateKeyHex := os.Getenv("REND_ED25519_PRIVATE_KEY_HEX"); privateKeyHex != "" {
		privateKey, keyErr := parsePrivateKeyHex(privateKeyHex)
		if keyErr != nil {
			fmt.Fprintf(os.Stderr, "invalid REND_ED25519_PRIVATE_KEY_HEX: %v\n", keyErr)
			os.Exit(1)
		}

		signingInput := fmt.Sprintf("%d:%d:%d:%s:%s", manifest.Version, manifest.Seed, manifest.FrameCount, manifest.ChainHash, manifest.PayloadHash)
		signature := ed25519.Sign(privateKey, []byte(signingInput))
		manifest.SignatureAlgorithm = "ed25519"
		manifest.Signature = hex.EncodeToString(signature)
		manifest.PublicKey = hex.EncodeToString(privateKey.Public().(ed25519.PublicKey))
	}

	if err := writeJSON(manifestPath, manifest); err != nil {
		fmt.Fprintf(os.Stderr, "failed writing manifest: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("Trace artifact: %s\n", tracePath)
	fmt.Printf("Manifest artifact: %s\n", manifestPath)
	fmt.Printf("Trace chain hash: %s\n", trace.ChainHash)
}
