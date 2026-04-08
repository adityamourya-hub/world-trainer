package audit

import "time"

// LoopContext contains frame-level data for custom loop logic.
type LoopContext struct {
	DeltaTime time.Duration
	RunTime   time.Duration
	Frame     uint64
}

// LoopLogic is implemented by custom logic components.
type LoopLogic interface {
	Update(*LoopContext)
}

// LoopLogicFunc adapts a function to LoopLogic.
type LoopLogicFunc func(*LoopContext)

// Update calls the wrapped function.
func (f LoopLogicFunc) Update(ctx *LoopContext) {
	f(ctx)
}

// LifecycleLoopLogic provides optional startup/shutdown callbacks.
type LifecycleLoopLogic interface {
	OnStart()
	OnStop()
}

// DeterministicLoopContext is wall-clock independent loop state.
type DeterministicLoopContext struct {
	DeltaTime time.Duration
	SimTime   time.Duration
	Frame     uint64
	StateHash uint64
}

// DeterministicLoopLogic handles deterministic frame callbacks.
type DeterministicLoopLogic interface {
	UpdateDeterministic(*DeterministicLoopContext)
}

// DeterministicLoopLogicFunc adapts a function to DeterministicLoopLogic.
type DeterministicLoopLogicFunc func(*DeterministicLoopContext)

// UpdateDeterministic calls the wrapped function.
func (f DeterministicLoopLogicFunc) UpdateDeterministic(ctx *DeterministicLoopContext) {
	f(ctx)
}

// RunFixedFrames executes custom logic for a fixed number of frames.
func RunFixedFrames(frameCount uint64, dt time.Duration, logics ...LoopLogic) {
	if frameCount == 0 {
		return
	}
	if dt <= 0 {
		dt = time.Millisecond * 16
	}

	for _, logic := range logics {
		if logic == nil {
			continue
		}
		if lifecycle, ok := logic.(LifecycleLoopLogic); ok {
			lifecycle.OnStart()
		}
	}

	start := time.Now()
	for frame := uint64(1); frame <= frameCount; frame++ {
		ctx := LoopContext{
			DeltaTime: dt,
			RunTime:   time.Since(start),
			Frame:     frame,
		}
		for _, logic := range logics {
			if logic == nil {
				continue
			}
			logic.Update(&ctx)
		}
	}

	for _, logic := range logics {
		if logic == nil {
			continue
		}
		if lifecycle, ok := logic.(LifecycleLoopLogic); ok {
			lifecycle.OnStop()
		}
	}
}

// RunDeterministicFramesWithHash executes a deterministic loop with no wall-clock dependency.
// step should advance one frame and return a deterministic state hash.
func RunDeterministicFramesWithHash(
	frameCount uint64,
	dt time.Duration,
	step func(frame uint64, dt time.Duration) uint64,
	logics ...DeterministicLoopLogic,
) uint64 {
	if frameCount == 0 {
		return 0
	}
	if dt <= 0 {
		dt = time.Second / 60
	}

	simTime := time.Duration(0)
	lastHash := uint64(0)

	for frame := uint64(1); frame <= frameCount; frame++ {
		lastHash = step(frame, dt)
		simTime += dt

		ctx := DeterministicLoopContext{
			DeltaTime: dt,
			SimTime:   simTime,
			Frame:     frame,
			StateHash: lastHash,
		}

		for _, logic := range logics {
			if logic == nil {
				continue
			}
			logic.UpdateDeterministic(&ctx)
		}
	}

	return lastHash
}
