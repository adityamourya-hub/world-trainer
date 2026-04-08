# Engine Systems Checklist

## 1. Custom Memory Manager (Object Pooling)

- [x] Implemented generic object pooling with prewarm/acquire/release/stats.
- [x] Implemented pooled vector manager for high-frequency temporary math objects.
- [x] Wired pool into engine bootstrap.

Files:

- `src/engine/object-pool.ts`
- `src/engine/game-engine.ts`

## 2. Scene Graph and Spatial Partitioning

- [x] Implemented octree-based broadphase spatial index.
- [x] Switched collision detection from full O(n^2) scan to broadphase query + narrowphase AABB test.

Files:

- `src/engine/spatial-index.ts`
- `src/engine/collision-manager.ts`

## 3. Binary Serialization Subsystem

- [x] Implemented binary codecs for `ShipState`, network snapshots, and trace packets.
- [x] Integrated binary packing hooks into network manager events.

Files:

- `src/engine/binary-serializer.ts`
- `src/engine/network-manager.ts`

## 4. Job System (Multithreading Dispatcher Model)

- [x] Implemented concurrency-limited job dispatcher API (`dispatch`, `dispatchBatch`, `waitForIdle`).
- [x] Wired fixed-step engine intent processing to dispatch heavy tasks through the job system.

Files:

- `src/engine/job-system.ts`
- `src/engine/game-engine.ts`

## 5. Asset Pipeline Loader

- [x] Implemented asynchronous prioritized asset queue with bounded concurrent loading.
- [x] Added queue/loading/loaded/error events for visibility.
- [x] Wired pipeline into engine bootstrap while keeping `ResourceManager` as cache and lifecycle backend.

Files:

- `src/engine/asset-pipeline.ts`
- `src/engine/resource-manager.ts`
- `src/engine/game-engine.ts`

## Export Surface Updated

- [x] Exported new subsystems through the engine barrel.

File:

- `src/engine/index.ts`